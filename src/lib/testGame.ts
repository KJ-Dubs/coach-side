import type { Game, GameEvent, Player, Substitution } from "./types";

export const TEST_GAME_STORAGE_KEY = "coachside-local-test-game-v1";
export const TEST_GAME_ID = "local-test-game";
export const TEST_TEAM_ID = "local-test-team";

export const TEST_PLAYERS: Player[] = Array.from({ length: 10 }, (_, index) => ({
  id: `local-player-${index + 1}`,
  team_id: TEST_TEAM_ID,
  jersey: String(index + 1),
  name: `Player ${index + 1}`,
  position: null,
  active: true,
}));

export type TestGameSession = {
  game: Game;
  events: GameEvent[];
  subs: Substitution[];
  lineup: string[];
};

export function createTestGameSession(now = new Date()): TestGameSession {
  return {
    game: {
      id: TEST_GAME_ID,
      team_id: TEST_TEAM_ID,
      opponent: "Generic Opponent",
      game_date: now.toISOString().slice(0, 10),
      periods: 4,
      period_minutes: 8,
      status: "live",
      team_score: 0,
      opp_score: 0,
      quarter: 1,
      clock_seconds: 480,
      starting_five: TEST_PLAYERS.slice(0, 5).map((player) => player.id),
      game_type: "test",
      trashed_at: null,
      stat_tracking_config: null,
      rules_config: null,
    },
    events: [],
    subs: [],
    lineup: TEST_PLAYERS.slice(0, 5).map((player) => player.id),
  };
}

export function parseTestGameSession(raw: string | null): TestGameSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TestGameSession>;
    if (value.game?.id !== TEST_GAME_ID || value.game.game_type !== "test" || value.game.team_id !== TEST_TEAM_ID) return null;
    if (!Array.isArray(value.events) || !Array.isArray(value.subs) || !Array.isArray(value.lineup)) return null;
    if (value.events.some((event) => event.game_id !== TEST_GAME_ID) || value.subs.some((sub) => sub.game_id !== TEST_GAME_ID)) return null;
    return value as TestGameSession;
  } catch {
    return null;
  }
}
