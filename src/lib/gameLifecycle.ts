import type { Game } from "./types";

export type GameType = "official" | "scrimmage" | "test";
export type GameLifecycle = "live" | "final" | "trashed";

export interface GameEligibilityOptions {
  includeScrimmages?: boolean;
}

export function normalizeGameType(value: string | null | undefined): GameType {
  return value === "scrimmage" || value === "test" ? value : "official";
}

export function gameType(game: Pick<Game, "game_type">): GameType {
  return normalizeGameType(game.game_type);
}

export function gameLifecycle(game: Pick<Game, "status" | "trashed_at">): GameLifecycle {
  if (game.trashed_at) return "trashed";
  return game.status === "final" ? "final" : "live";
}

export function isFinalized(game: Pick<Game, "status" | "trashed_at">): boolean {
  return gameLifecycle(game) === "final";
}

/** One canonical policy for every season aggregate and deterministic AI read. */
export function isAnalyticsEligible(
  game: Pick<Game, "status" | "game_type" | "trashed_at">,
  options: GameEligibilityOptions = {},
): boolean {
  if (!isFinalized(game)) return false;
  const type = gameType(game);
  return type === "official" || (type === "scrimmage" && options.includeScrimmages === true);
}

export function isPublicGameShareable(
  game: Pick<Game, "status" | "game_type" | "trashed_at">,
): boolean {
  return isFinalized(game) && gameType(game) !== "test";
}

/** Live/resume/attendance surfaces keep real scrimmages but never test or Trash records. */
export function isActiveGameRecord(game: Pick<Game, "game_type" | "trashed_at">): boolean {
  return !game.trashed_at && gameType(game) !== "test";
}

export function eligibleGames<T extends Pick<Game, "status" | "game_type" | "trashed_at">>(
  games: T[],
  options: GameEligibilityOptions = {},
): T[] {
  return games.filter((game) => isAnalyticsEligible(game, options));
}

export function gameTypeLabel(game: Pick<Game, "game_type">): string {
  const type = gameType(game);
  return type === "official" ? "Official" : type === "scrimmage" ? "Scrimmage" : "Test";
}
