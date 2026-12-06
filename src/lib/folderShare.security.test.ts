import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

// Opt-in real database tests, using a disposable authenticated test account.
// Run with FOLDER_SHARE_TEST_SESSION pointing at its locally stored session.
const sessionPath = process.env["FOLDER_SHARE_TEST_SESSION"];
const suite = sessionPath ? describe : describe.skip;
const prefix = randomUUID().slice(0, 24);
const id = (n: number) => `${prefix}${String(n).padStart(12, "0")}`;
const sql = (query: string) => execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: query, stdio: ["pipe", "pipe", "pipe"] }).toString();
let coach: SupabaseClient;
let anon: SupabaseClient;
let userId: string;
const manage = async (folder: number, action: string, confirm = false) => coach.rpc("manage_playbook_folder_share", { _folder: id(folder), _action: action, _confirm_coaches: confirm });
const read = async (token: unknown, item?: number) => anon.rpc("public_playbook_folder", { _token: token, ...(item ? { _item: id(item) } : {}) });

suite("External folder links — real authorization and live membership", () => {
  beforeAll(async () => {
    if (!sessionPath) throw new Error("Test session required");
    const session = JSON.parse(readFileSync(sessionPath, "utf8")) as { access_token: string; user_id: string };
    userId = session.user_id;
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key || !/^[a-f0-9-]{36}$/.test(session.user_id)) throw new Error("Test backend configuration required");
    const client = (token?: string) => createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("apikey", key);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        else headers.delete("Authorization");
        return fetch(input, { ...init, headers });
      } },
    });
    coach = client(session.access_token);
    anon = client();
    expect((await coach.from("coach_onboarding").upsert({ user_id: userId, status: "completed", step: 6 })).error).toBeNull();
    mkdirSync("/tmp/browser/folder-sharing", { recursive: true });
    writeFileSync("/tmp/browser/folder-sharing/fixture.json", JSON.stringify({ teamA: id(1), teamB: id(2), folder: id(21), playA: id(31), playB: id(32), memberA: id(41), memberB: id(42) }));
    sql(`
      BEGIN;
      INSERT INTO public.teams(id,name,is_training_team) VALUES ('${id(1)}','Folder Sharing Test A',true),('${id(2)}','Folder Sharing Test B',true);
      INSERT INTO public.team_members(team_id,user_id,role) VALUES ('${id(1)}','${session.user_id}','head_coach'),('${id(2)}','${session.user_id}','player');
      INSERT INTO public.team_playbook_folders(id,team_id,name,description,visibility,created_by) VALUES
        ('${id(21)}','${id(1)}','East High Shared Sets','PRIVATE_DESCRIPTION','team','${session.user_id}'),
        ('${id(22)}','${id(2)}','Other Team Folder',NULL,'team','${session.user_id}'),
        ('${id(23)}','${id(1)}','Staff Sets',NULL,'coaches_only','${session.user_id}');
      INSERT INTO public.plays(id,team_id,name,category,attack_basket,created_by,is_shared,share_token) VALUES
        ('${id(31)}','${id(1)}','Wing Cut','Offense','right','${session.user_id}',false,NULL),
        ('${id(32)}','${id(2)}','Box Options','BLOB','right','${session.user_id}',false,NULL);
      INSERT INTO public.play_team_assignments(play_id,team_id,assigned_by) VALUES ('${id(31)}','${id(1)}','${session.user_id}'),('${id(32)}','${id(1)}','${session.user_id}');
      INSERT INTO public.play_folder_memberships(id,folder_id,play_id,team_id,created_by) VALUES
        ('${id(41)}','${id(21)}','${id(31)}','${id(1)}','${session.user_id}'),
        ('${id(42)}','${id(21)}','${id(32)}','${id(1)}','${session.user_id}'),
        ('${id(43)}','${id(22)}','${id(32)}','${id(2)}','${session.user_id}');
      INSERT INTO public.play_frames(play_id,idx,tokens,actions,note) SELECT p.id,0,
        '[{"id":"o1","label":"1","x":0.7,"y":0.5,"ball":true,"private":"SECRET_TOKEN_META"},{"id":"o2","label":"2","x":0.8,"y":0.7,"ball":false}]'::jsonb,
        '[{"id":"cut","type":"cut","seq":1,"actor":"o2","points":[{"x":0.8,"y":0.7},{"x":0.9,"y":0.5}],"private":"SECRET_ACTION_META"},{"id":"pass-a","type":"pass","seq":2,"actor":"o1","target":"o2","points":[{"x":0.7,"y":0.5},{"x":0.9,"y":0.5}],"option":{"group":"choice","key":"a","label":"Rim","condition":"Open lane","branchSeq":1}},{"id":"pass-b","type":"pass","seq":2,"actor":"o1","target":"o2","points":[{"x":0.7,"y":0.5},{"x":0.8,"y":0.7}],"option":{"group":"choice","key":"b","label":"Corner","branchSeq":1}}]'::jsonb,
        'PRIVATE_FRAME_NOTE' FROM public.plays p WHERE p.id IN ('${id(31)}','${id(32)}');
      COMMIT;
    `);
  });
  afterAll(async () => {
    if (coach && process.env["FOLDER_SHARE_KEEP_FIXTURE"] !== "true") {
      for (const table of ["plays", "teams"]) {
        const result = await coach.from(table).delete().in("id", table === "plays" ? [id(31), id(32)] : [id(1), id(2)]);
        expect(result.error).toBeNull();
      }
    }
  });

  it("existing folders have no external link until a coach explicitly creates one", async () => {
    expect((await manage(21, "get")).data).toBeNull();
    expect((await read("a".repeat(64))).data).toBeNull();
  });
  it("a player on another team cannot create or inspect that team's link", async () => {
    expect((await manage(22, "create")).error).not.toBeNull();
    expect((await manage(22, "get")).error).not.toBeNull();
    expect((await anon.rpc("manage_playbook_folder_share", { _folder: id(21), _action: "create" })).error).not.toBeNull();
  });
  it("coaches-only sharing requires explicit confirmation", async () => {
    expect((await manage(23, "create")).error).not.toBeNull();
    expect((await coach.rpc("manage_playbook_folder_share", { _folder: id(23), _action: "create", _confirm_coaches: null })).error).not.toBeNull();
    const created = await manage(23, "create", true);
    expect(created.error).toBeNull();
    expect((await read(created.data)).data?.count).toBe(0);
    await manage(23, "revoke");
  });
  it("invalid or missing actions cannot implicitly create a folder link", async () => {
    expect((await coach.rpc("manage_playbook_folder_share", { _folder: id(21), _action: null })).error).not.toBeNull();
    expect((await manage(21, "not-an-action")).error).not.toBeNull();
    expect((await manage(21, "get")).data).toBeNull();
  });
  it("anonymous readers receive only current folder items with all animation options and no private IDs/metadata", async () => {
    const created = await manage(21, "create");
    expect(created.error).toBeNull();
    expect(typeof created.data === "string" && /^[a-f0-9]{64}$/.test(created.data)).toBe(true);
    const result = await read(created.data);
    expect(result.error).toBeNull();
    expect(result.data.count).toBe(2);
    expect(result.data.items.map((i: { key: string }) => i.key).sort()).toEqual([id(41), id(42)]);
    const detail = (await read(created.data, 42)).data;
    expect(detail.items[0].frames[0].actions.filter((a: { option?: unknown }) => a.option).length).toBe(2);
    const output = JSON.stringify(detail);
    for (const forbidden of [id(1), id(2), id(31), id(32), "PRIVATE_DESCRIPTION", "PRIVATE_FRAME_NOTE", "SECRET_TOKEN_META", "SECRET_ACTION_META", "created_by", "share_token"]) expect(output.includes(forbidden)).toBe(false);
    expect((await read(created.data, 43)).data).toBeNull();
    expect((await anon.from("playbook_folder_share_links").select("token")).error).not.toBeNull();
    expect(sql(`SELECT count(*) FROM public.plays WHERE id IN ('${id(31)}','${id(32)}') AND (is_shared OR share_token IS NOT NULL);`).trim()).toBe("0");
  });
  it("saved edits appear without rotating the folder link", async () => {
    const token = (await manage(21, "get")).data;
    expect((await coach.from("plays").update({ name: "Wing Cut Updated" }).eq("id", id(31))).error).toBeNull();
    expect((await read(token, 41)).data.items[0].play.name).toBe("Wing Cut Updated");
    expect((await coach.from("plays").update({ name: "Wing Cut" }).eq("id", id(31))).error).toBeNull();
  });
  it("removing a folder membership immediately prevents its detail playback", async () => {
    const token = (await manage(21, "get")).data;
    expect((await coach.from("play_folder_memberships").delete().eq("id", id(41))).error).toBeNull();
    expect((await read(token, 41)).data).toBeNull();
    expect((await read(token)).data.count).toBe(1);
    expect((await coach.from("play_folder_memberships").insert({ id: id(41), folder_id: id(21), play_id: id(31), team_id: id(1), created_by: userId })).error).toBeNull();
    expect((await read(token)).data.count).toBe(2);
  });
  it("a stale membership cannot expose a play no longer assigned to the folder team", async () => {
    const token = (await manage(21, "get")).data;
    expect((await coach.from("play_team_assignments").delete().eq("play_id", id(32)).eq("team_id", id(1))).error).toBeNull();
    expect((await read(token, 42)).data).toBeNull();
    expect((await read(token)).data.count).toBe(1);
    expect((await coach.from("play_team_assignments").insert({ play_id: id(32), team_id: id(1), assigned_by: userId })).error).toBeNull();
  });
  it("revocation is immediate and a fresh link never revives the old token", async () => {
    const old = (await manage(21, "get")).data;
    await manage(21, "revoke");
    expect((await read(old)).data).toBeNull();
    const fresh = (await manage(21, "create")).data;
    expect(fresh === old).toBe(false);
    expect((await read(fresh)).data.count).toBe(2);
    const rotated = (await manage(21, "rotate")).data;
    expect(rotated === fresh).toBe(false);
    expect((await read(fresh)).data).toBeNull();
    expect((await read(rotated)).data.count).toBe(2);
  });
  it("switching to coaches-only revokes the link and requires fresh confirmation", async () => {
    const old = (await manage(21, "get")).data;
    expect((await coach.from("team_playbook_folders").update({ visibility: "coaches_only" }).eq("id", id(21))).error).toBeNull();
    expect((await read(old)).data).toBeNull();
    expect((await manage(21, "create")).error).not.toBeNull();
    expect((await manage(21, "create", true)).error).toBeNull();
    await manage(21, "revoke");
    expect((await coach.from("team_playbook_folders").update({ visibility: "team" }).eq("id", id(21))).error).toBeNull();
  });
  it("folder deletion fails closed while preserving the underlying plays", async () => {
    const token = (await manage(23, "create", true)).data;
    expect((await coach.from("team_playbook_folders").delete().eq("id", id(23))).error).toBeNull();
    expect((await read(token)).data).toBeNull();
    expect(sql(`SELECT count(*) FROM public.plays WHERE id IN ('${id(31)}','${id(32)}');`).trim()).toBe("2");
  });
});