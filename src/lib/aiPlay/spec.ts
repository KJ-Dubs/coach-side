/**
 * The semantic play description AI Playmaker asks the model for. It names
 * players, landmarks and basketball actions only; the deterministic compiler
 * (compile.ts) turns it into real Playmaker tokens and actions, so the model
 * never writes coordinates. Browser-safe.
 */
import { z } from "zod";
import { PLAY_CATEGORIES } from "@/lib/types";
import { LANDMARK_IDS } from "./landmarks";

export const AI_PLAY_LIMITS = {
  maxRequestChars: 600,
  maxPhases: 8,
  maxActionsPerPhase: 5,
  maxCueChars: 140,
  /** Model attempts per draft: the first try plus corrections fed the validator's messages. */
  maxAttempts: 3,
  maxOutputTokens: 6000,
} as const;

export const PLAYER_IDS = ["1", "2", "3", "4", "5"] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

export const SPEC_ACTION_TYPES = ["pass", "cut", "move", "curl", "dribble", "screen", "handoff", "shot"] as const;
/**
 * What a screen is for. The compiler places it from this, never from where the screener came from.
 * on_ball: the ball handler dribbles off it. reject: the handler dribbles away from it.
 * slip / ghost: the screener only shows it, then dives to the rim / sprints out behind the arc.
 * off_ball: frees a cutter or shooter. back: basket-side screen so the target cuts to the rim
 * (also the Spain "screen the roller's defender").
 */
export const SCREEN_KINDS = ["on_ball", "off_ball", "back", "slip", "ghost", "reject"] as const;
export type ScreenKind = (typeof SCREEN_KINDS)[number];
export const SPEC_DEFENSES = ["none", "man", "2-3", "3-2", "1-3-1"] as const;
export const SPEC_SHOTS = ["corner3", "wing3", "top3", "midrange", "paint", "rim", "none"] as const;

const player = z.enum(PLAYER_IDS);
const landmark = z.enum(LANDMARK_IDS);

const specAction = z.object({
  type: z.enum(SPEC_ACTION_TYPES),
  player: player.describe("The player doing it."),
  to: landmark
    .nullable()
    .describe("Destination landmark for cut, move, curl, dribble and (optionally) screen. Null for pass, handoff and shot."),
  target: player
    .nullable()
    .describe("Receiver of a pass or handoff, or the teammate a screen frees. Null otherwise."),
  /** Missing on drafts made before screens carried intent; those recompile with the original placement. */
  screen_kind: z.enum(SCREEN_KINDS).nullable().optional().describe("For screen actions: what the screen is for. Null otherwise."),
});

const specPhase = z.object({
  cue: z.string().max(AI_PLAY_LIMITS.maxCueChars).describe("One short coaching cue for this step, in the coach's language."),
  actions: z.array(specAction).min(1).max(AI_PLAY_LIMITS.maxActionsPerPhase),
});

export const playSpecSchema = z.object({
  status: z.enum(["ok", "clarify"]).describe("clarify only when the request cannot be drawn without one answer from the coach."),
  clarification: z.string().max(200).nullable().describe("The one short question when status is clarify, else null."),
  name: z.string().min(1).max(60),
  interpretation: z.string().max(320).describe("One or two sentences telling the coach how the request was read."),
  category: z.enum(PLAY_CATEGORIES),
  defense: z.enum(SPEC_DEFENSES).describe("Defense to show. none unless the coach named one."),
  start: z
    .array(z.object({ player, spot: landmark }))
    .length(5)
    .describe("Where each of the five players starts. Every player once, every spot different."),
  ball: player.describe("Who starts with the ball."),
  phases: z.array(specPhase).min(1).max(AI_PLAY_LIMITS.maxPhases).describe("Steps in time order. Everything in one phase happens together."),
  intended_shot: z.enum(SPEC_SHOTS).describe("Where the final shot comes from; none only for press breaks."),
  terms: z.array(z.string().max(40)).max(12).describe("Glossary ids from the provided list that this play uses."),
});

export type PlaySpec = z.infer<typeof playSpecSchema>;
export type SpecAction = PlaySpec["phases"][number]["actions"][number];
