import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/coachside/service";
import {
  contextChipLabel,
  contextPromptLines,
  currentContext,
  pageContextSchema,
  pageForPath,
  summarizePlaySteps,
  type AiPageContext,
} from "./pageContext";
import { resolvePageContext } from "./pageContext.server";
import { buildSystemPrompt } from "./prompt";

const TEAM_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TEAM_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P1 = "11111111-1111-4111-8111-111111111111";
const P9 = "99999999-9999-4999-8999-999999999999";
const GAME = "22222222-2222-4222-8222-222222222222";
const PLAY = "33333333-3333-4333-8333-333333333333";
const coachTeams = [{ id: TEAM_A, name: "East High", season: "2026-2027" }];

describe("page context rules", () => {
  it("names the page for each route", () => {
    expect(pageForPath("/stats")).toBe("stats_overview");
    expect(pageForPath("/stats/team")).toBe("stats_team");
    expect(pageForPath("/stats/players/")).toBe("stats_players");
    expect(pageForPath("/plays/new")).toBe("play_create");
    expect(pageForPath("/plays/abc")).toBe("playmaker");
    expect(pageForPath("/plays/abc/view")).toBe("play_view");
    expect(pageForPath("/plays")).toBe("playbook");
    expect(pageForPath("/review/xyz")).toBe("game_review");
    expect(pageForPath("/something-else")).toBe("other");
  });
  it("drops a context from another route, team page or closed play", () => {
    const provided: AiPageContext = { page: "playmaker", path: "/plays/abc", playId: PLAY, teamId: TEAM_A };
    expect(currentContext(provided, "/plays/abc")).toBe(provided);
    expect(currentContext(provided, "/stats")).toEqual({ page: "stats_overview", path: "/stats" });
    expect(currentContext(null, "/roster")).toEqual({ page: "roster", path: "/roster" });
  });
  it("labels the chip from the page and names only", () => {
    expect(contextChipLabel({ page: "stats_team", path: "/stats/team", teamId: TEAM_A }, { team: "East High" })).toBe("Viewing: Team Stats · East High");
    expect(contextChipLabel({ page: "playmaker", path: "/plays/x", playId: PLAY }, { team: "East High", play: "Horns" })).toBe("Viewing: Playmaker · Horns");
    expect(contextChipLabel({ page: "roster", path: "/roster" })).toBe("Viewing: Roster");
  });
  it("accepts only the bounded structured fields", () => {
    const ok = { page: "stats_players", path: "/stats/players", teamId: TEAM_A, playerIds: [P1] };
    expect(pageContextSchema.safeParse(ok).success).toBe(true);
    expect(pageContextSchema.safeParse({ ...ok, html: "<div>" }).success).toBe(false);
    expect(pageContextSchema.safeParse({ ...ok, teamId: "not-an-id" }).success).toBe(false);
    expect(pageContextSchema.safeParse({ ...ok, page: "admin" }).success).toBe(false);
    expect(pageContextSchema.safeParse({ ...ok, playerIds: Array(13).fill(P1) }).success).toBe(false);
    expect(pageContextSchema.safeParse({ ...ok, path: "x".repeat(201) }).success).toBe(false);
  });
  it("summarizes saved steps without geometry and skips option branches", () => {
    const steps = summarizePlaySteps([
      {
        tokens: [{ id: "a", label: "1" }, { id: "b", label: "4" }, { id: "x", label: "2", team: "defense" }],
        actions: [
          { type: "screen", seq: 1, actor: "b", target: "a" },
          { type: "dribble", seq: 2, actor: "a" },
          { type: "cut", seq: 2, actor: "x" },
          { type: "pass", seq: 2, actor: "a", target: "b", option: { key: "b" } },
        ],
      },
    ]);
    expect(steps).toEqual(["1: 4 screen to 1", "2: 1 dribble, X2 cut"]);
    expect(JSON.stringify(steps)).not.toMatch(/0\.\d/);
  });
});

/** A fake of the coach's own row-secured session. */
function fakeDb(rows: { games?: unknown; plays?: unknown; play_frames?: unknown[]; roster?: unknown[] }) {
  const asked: string[] = [];
  const from = vi.fn((table: string) => {
    asked.push(table);
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "in"]) chain[m] = () => chain;
    chain["maybeSingle"] = async () => ({ data: (rows as Record<string, unknown>)[table] ?? null, error: null });
    chain["then"] = (res: (v: unknown) => unknown) =>
      res({ data: table === "players" ? (rows.roster ?? []) : ((rows as Record<string, unknown>)[table] ?? []), error: null });
    return chain;
  });
  const rpc = vi.fn(async (fn: string) =>
    fn === "my_access"
      ? { data: { team_memberships: [{ team_id: TEAM_A, role: "head_coach" }], org_memberships: [] }, error: null }
      : { data: null, error: null },
  );
  return { db: { from, rpc } as unknown as Db, asked };
}

describe("server re-checks every id the browser sends", () => {
  it("ignores a team the coach is not staff on, and its players", async () => {
    const { db, asked } = fakeDb({});
    const r = await resolvePageContext(db, "me", { page: "stats_players", path: "/stats/players", teamId: TEAM_B, playerIds: [P1] }, coachTeams);
    expect(r).toMatchObject({ page: "stats_players", team: null, players: [] });
    expect(asked).not.toContain("players");
  });
  it("rejects anything that is not the bounded structure", async () => {
    const { db } = fakeDb({});
    expect(await resolvePageContext(db, "me", { page: "stats_team", path: "/stats/team", sql: "drop" }, coachTeams)).toBeNull();
    expect(await resolvePageContext(db, "me", "screenshot", coachTeams)).toBeNull();
  });
  it("keeps a game only when it belongs to a coached team", async () => {
    const mine = fakeDb({ games: { team_id: TEAM_A, opponent: "West", game_date: "2026-12-01", status: "final" } });
    const a = await resolvePageContext(mine.db, "me", { page: "game_review", path: "/review/x", gameId: GAME }, coachTeams);
    expect(a?.game).toEqual({ date: "2026-12-01", opponent: "West", status: "final" });
    expect(a?.team?.id).toBe(TEAM_A);
    const other = fakeDb({ games: { team_id: TEAM_B, opponent: "West", game_date: "2026-12-01", status: "final" } });
    const b = await resolvePageContext(other.db, "me", { page: "game_review", path: "/review/x", gameId: GAME }, coachTeams);
    expect(b?.game).toBeNull();
    expect(b?.team).toBeNull();
  });
  it("describes a play only when the coach's own session can read it", async () => {
    const hidden = fakeDb({ plays: null });
    const none = await resolvePageContext(hidden.db, "me", { page: "playmaker", path: "/plays/x", playId: PLAY, sequence: 2 }, coachTeams);
    expect(none).toMatchObject({ play: null, sequence: null });
    expect(hidden.asked).not.toContain("play_frames");
    const visible = fakeDb({
      plays: { id: PLAY, name: "Horns Flare", category: "Offense", created_by: "me" },
      play_frames: [{ tokens: [{ id: "a", label: "1" }], actions: [{ type: "dribble", seq: 1, actor: "a" }], note: "Read the hedge" }],
    });
    const got = await resolvePageContext(visible.db, "me", { page: "playmaker", path: "/plays/x", playId: PLAY, sequence: 2 }, coachTeams);
    expect(got?.play).toEqual({ name: "Horns Flare", category: "Offense", yours: true, steps: ["1: 1 dribble"], note: "Read the hedge" });
    expect(got?.sequence).toBe(2);
  });
});

describe("what the model is told", () => {
  const base = { now: new Date("2026-12-15T20:00:00Z"), timezone: "America/Los_Angeles", teams: [], currentTeamId: null };
  it("says it cannot see the screen when no context is shared", () => {
    const text = buildSystemPrompt(base);
    expect(text).toMatch(/No page context was shared/);
    expect(text).toMatch(/Never pretend to see their screen/);
  });
  it("passes the verified team, players, game and play, and no raw ids beyond the team", () => {
    const lines = contextPromptLines({
      page: "stats_players",
      team: { id: TEAM_A, name: "East High", season: "2026-2027" },
      scope: "player",
      players: [{ jersey: "24", name: "Sam Lee" }],
      game: null,
      play: null,
      sequence: null,
    }).join("\n");
    expect(lines).toMatch(/Page: Player Stats/);
    expect(lines).toContain(`team_id ${TEAM_A}`);
    expect(lines).toMatch(/#24 Sam Lee/);
    expect(lines).not.toContain(P9);
    expect(lines).toMatch(/you cannot see the screen itself/);
  });
  it("only offers play creation when AI Playmaker is on", () => {
    expect(buildSystemPrompt({ ...base, playmakerEnabled: true })).toMatch(/call create_play_draft/);
    const off = buildSystemPrompt(base);
    expect(off).not.toMatch(/call create_play_draft/);
    expect(off).toMatch(/AI Playmaker is not switched on/);
  });
});
