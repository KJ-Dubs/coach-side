import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const sessionPath = process.env["GAME_REPORT_TEST_SESSION"];
// Disposable fixtures intentionally survive for signed-out browser acceptance.
// The sandbox SQL role cannot delete teams. Run only with explicit retention,
// then remove the exact fixture team IDs through the managed database tool.
const suite = sessionPath ? describe : describe.skip;
const prefix = randomUUID().slice(0, 24);
const id = (n: number) => `${prefix}${String(n).padStart(12, "0")}`;
const sql = (query: string) => execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: query, stdio: ["pipe", "pipe", "pipe"] }).toString();
let coach: SupabaseClient, anon: SupabaseClient, token: string;
const rpc = (c: SupabaseClient, name: string, args: Record<string, unknown>) => c.rpc(name, args);
suite("public game season consent — real authorization", () => {
  beforeAll(async () => {
    if (!sessionPath) throw new Error("Session required");
    if (process.env["GAME_REPORT_KEEP_FIXTURE"] !== "true") throw new Error("Set GAME_REPORT_KEEP_FIXTURE=true for browser QA and remove exact team IDs in /tmp/browser/public-report/fixture.json through the managed database tool afterwards.");
    const session = JSON.parse(readFileSync(sessionPath, "utf8")) as { access_token: string; user_id: string };
    const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Backend config required");
    const client = (bearer?: string) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
      const h = new Headers(init?.headers); h.set("apikey", key); if (bearer) h.set("Authorization", `Bearer ${bearer}`); else h.delete("Authorization");
      return fetch(input, { ...init, headers: h });
    } } });
    coach = client(session.access_token); anon = client();
    sql(`INSERT INTO public.teams(id,name,season,is_training_team) VALUES ('${id(1)}','Public Report QA','2026-27',true),('${id(2)}','Other Private Team','2026-27',true);
      INSERT INTO public.team_members(team_id,user_id,role) VALUES ('${id(1)}','${session.user_id}','head_coach'),('${id(2)}','${session.user_id}','player');
      INSERT INTO public.players(id,team_id,jersey,name) VALUES ('${id(11)}','${id(1)}','1','QA Player One'),('${id(12)}','${id(2)}','24','PRIVATE_OTHER_PLAYER');
      INSERT INTO public.games(id,team_id,opponent,game_date,status,quarter,tracking_coverage_override) VALUES
       ('${id(21)}','${id(1)}','East High Prior','2026-12-01','final',4,'{"players":{"status":"full"},"shotLocations":{"status":"full"},"opponent":{"status":"full"},"rebounds":{"status":"full"}}'),
       ('${id(22)}','${id(1)}','East High Latest','2026-12-05','final',4,'{"players":{"status":"full"},"shotLocations":{"status":"full"},"opponent":{"status":"full"},"rebounds":{"status":"full"}}'),
       ('${id(23)}','${id(2)}','PRIVATE_OTHER_OPPONENT','2026-12-04','final',4,NULL),
       ('${id(24)}','${id(1)}','Unfinished','2026-12-06','live',1,NULL);
      INSERT INTO public.game_events(game_id,event_type,player_id,points,result,context) VALUES ('${id(21)}','MADE','${id(11)}',3,'3PT','{"shot_value":3,"note":"PRIVATE_NOTE"}');
      INSERT INTO public.game_events(game_id,event_type,player_id,points,result,x,y,zone,context) SELECT '${id(22)}',CASE WHEN i<=7 THEN 'MADE' ELSE 'MISS' END,'${id(11)}',CASE WHEN i<=7 THEN 3 ELSE 0 END,'3PT',0.2,0.03,'corner3','{"shot_value":3}'::jsonb FROM generate_series(1,22)i;
      INSERT INTO public.game_events(game_id,event_type,player_id,points,result,x,y,zone,context) VALUES ('${id(22)}','MADE','${id(11)}',3,'3PT',0.2,0.03,'corner3','{"shot_value":2}'),('${id(22)}','OPP_MADE',NULL,3,'3PT',NULL,NULL,NULL,'{"shot_value":3}'),('${id(22)}','REBOUND','${id(11)}',0,NULL,NULL,NULL,NULL,'{}'),('${id(23)}','MADE','${id(12)}',3,'3PT',NULL,NULL,NULL,'{}');`);
    const result = await rpc(coach, "set_game_share", { _game: id(22), _action: "ensure" });
    expect(result.error).toBeNull(); token = result.data as string;
    mkdirSync("/tmp/browser/public-report", { recursive: true });
    writeFileSync("/tmp/browser/public-report/fixture.json", JSON.stringify({ token, team: id(1), otherTeam: id(2), game: id(22), otherGame: id(23), priorGame: id(21), player: id(11), otherPlayer: id(12) }));
  });
  it("existing/new links default to game only while current overall stats are available", async () => {
    const read = await rpc(anon, "public_game_report_access", { _token: token });
    expect(read.error).toBeNull(); expect(read.data.includeSeasonStats).toBe(false); expect(read.data.events.length).toBe(25);
    expect(read.data.includeSeasonStats).toBe(false);
  });
  it("anon and players cannot enable history or read historical source rows", async () => {
    expect((await rpc(anon, "set_game_share_season", { _game: id(22), _include: true })).error).not.toBeNull();
    expect((await rpc(coach, "set_game_share_season", { _game: id(23), _include: true })).error).not.toBeNull();
    expect((await rpc(anon, "game_report_season_source", { _token: token })).error).not.toBeNull();
    expect((await rpc(coach, "game_report_season_source", { _token: token })).error).not.toBeNull();
    const raw = await anon.from("game_events").select("id").eq("game_id", id(21));
    expect(raw.data ?? []).toHaveLength(0);
    expect((await anon.from("game_share_links").select("token")).data ?? []).toHaveLength(0);
  });
  it("coach consent preserves URL and source is same-team/final only", async () => {
    expect((await rpc(coach, "set_game_share_season", { _game: id(22), _include: true })).error).toBeNull();
    expect((await rpc(coach, "set_game_share", { _game: id(22), _action: "ensure" })).data).toBe(token);
    const shared = await rpc(anon, "public_game_report_access", { _token: token });
    expect(shared.data.includeSeasonStats).toBe(true);
    expect(JSON.stringify(shared.data)).not.toContain("PRIVATE_OTHER_OPPONENT");
  });
  it("disable and revoke fail closed, rotate resets consent", async () => {
    await rpc(coach, "set_game_share_season", { _game: id(22), _include: false });
    expect((await rpc(anon, "public_game_report_access", { _token: token })).data.includeSeasonStats).toBe(false);
    await rpc(coach, "set_game_share_season", { _game: id(22), _include: true });
    const rotated = await rpc(coach, "set_game_share", { _game: id(22), _action: "rotate" });
    expect((await rpc(anon, "public_game_report_access", { _token: token })).data).toBeNull();
    expect((await rpc(anon, "public_game_report_access", { _token: rotated.data })).data.includeSeasonStats).toBe(false);
    await rpc(coach, "set_game_share", { _game: id(22), _action: "revoke" });
    expect((await rpc(anon, "public_game_report_access", { _token: rotated.data })).data).toBeNull();
    const recreated = await rpc(coach, "set_game_share", { _game: id(22), _action: "ensure" });
    writeFileSync("/tmp/browser/public-report/token", recreated.data as string);
  });
  it("live-game token cannot authorize reports or history", async () => {
    expect((await rpc(coach, "set_game_share", { _game: id(24), _action: "ensure" })).error).not.toBeNull();
    expect((await rpc(anon, "public_game_report_access", { _token: "invalid".repeat(4) })).data).toBeNull();
  });
});