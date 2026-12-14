import { describe, expect, it } from "vitest";
import {
  eligibleGames,
  gameLifecycle,
  isActiveGameRecord,
  isAnalyticsEligible,
  isPublicGameShareable,
  normalizeGameType,
} from "./gameLifecycle";
import type { Game } from "./types";

const game = (overrides: Partial<Game> = {}): Game => ({
  id: "game",
  team_id: "team",
  opponent: "Opponent",
  game_date: "2026-12-01",
  periods: 4,
  period_minutes: 8,
  status: "final",
  team_score: 0,
  opp_score: 0,
  quarter: 4,
  clock_seconds: 0,
  starting_five: [],
  ...overrides,
});

describe("game analytics eligibility", () => {
  it.each([
    [{ status: "final", game_type: "official" }, true],
    [{ status: "live", game_type: "official" }, false],
    [{ status: "final", game_type: "scrimmage" }, false],
    [{ status: "live", game_type: "scrimmage" }, false],
    [{ status: "final", game_type: "test" }, false],
    [{ status: "live", game_type: "test" }, false],
    [{ status: "final", game_type: "official", trashed_at: "2026-12-14" }, false],
  ] as const)("treats %o as countable=%s", (input, expected) => {
    expect(isAnalyticsEligible(game(input))).toBe(expected);
  });

  it("treats legacy null type as official without finalizing unfinished games", () => {
    expect(normalizeGameType(null)).toBe("official");
    expect(isAnalyticsEligible(game({ game_type: null }))).toBe(true);
    expect(isAnalyticsEligible(game({ game_type: null, status: "live" }))).toBe(false);
  });

  it("includes only finalized scrimmages when explicitly requested", () => {
    expect(isAnalyticsEligible(game({ game_type: "scrimmage" }), { includeScrimmages: true })).toBe(true);
    expect(isAnalyticsEligible(game({ game_type: "scrimmage", status: "live" }), { includeScrimmages: true })).toBe(false);
    expect(isAnalyticsEligible(game({ game_type: "test" }), { includeScrimmages: true })).toBe(false);
  });

  it("recomputes aggregates after reclassification, trash and restore", () => {
    const saved = game();
    expect(eligibleGames([saved])).toHaveLength(1);
    saved.game_type = "scrimmage";
    expect(eligibleGames([saved])).toHaveLength(0);
    expect(eligibleGames([saved], { includeScrimmages: true })).toHaveLength(1);
    saved.trashed_at = "2026-12-14T00:00:00Z";
    expect(eligibleGames([saved], { includeScrimmages: true })).toHaveLength(0);
    saved.trashed_at = null;
    saved.game_type = "official";
    expect(eligibleGames([saved])).toHaveLength(1);
  });

  it("restores the exact pre-trash live/final state", () => {
    const live = game({ status: "live", trashed_at: "2026-12-14" });
    expect(gameLifecycle(live)).toBe("trashed");
    live.trashed_at = null;
    expect(gameLifecycle(live)).toBe("live");
  });

  it("keeps live scrimmages visible while hiding test and Trash records", () => {
    expect(isActiveGameRecord(game({ status: "live" }))).toBe(true);
    expect(isActiveGameRecord(game({ status: "live", game_type: "scrimmage" }))).toBe(true);
    expect(isActiveGameRecord(game({ status: "live", game_type: "test" }))).toBe(false);
    expect(isActiveGameRecord(game({ status: "live", trashed_at: "2026-12-14" }))).toBe(false);
  });

  it("never publicly shares test or trashed games", () => {
    expect(isPublicGameShareable(game())).toBe(true);
    expect(isPublicGameShareable(game({ game_type: "scrimmage" }))).toBe(true);
    expect(isPublicGameShareable(game({ game_type: "test" }))).toBe(false);
    expect(isPublicGameShareable(game({ trashed_at: "2026-12-14" }))).toBe(false);
    expect(isPublicGameShareable(game({ status: "live" }))).toBe(false);
  });
});
