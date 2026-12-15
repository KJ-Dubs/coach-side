/**
 * AI Playmaker generation loop, independent of any AI provider: ask for a
 * semantic play, compile and validate it, and feed the checker's real
 * messages back for a bounded number of corrections. Nothing invalid is ever
 * returned as a draft. Pure (the model call is injected).
 */
import { z } from "zod";
import { PLAY_CATEGORIES } from "@/lib/types";
import { compilePlaySpec, type AiPlayDraft } from "./compile";
import { glossaryTerm, matchTerms, retrieveTerms, termBrief, type GlossaryTerm } from "./glossary";
import { LANDMARK_IDS, landmarkGuide } from "./landmarks";
import {
  AI_PLAY_LIMITS,
  PLAYER_IDS,
  SPEC_ACTION_TYPES,
  SPEC_DEFENSES,
  SPEC_SHOTS,
  playSpecSchema,
  type PlaySpec,
} from "./spec";

const player = z.enum(PLAYER_IDS);
const landmark = z.enum(LANDMARK_IDS);

/**
 * What the model is asked to fill in: the same shape as playSpecSchema with
 * no length limits (structured output cannot enforce them); limits are
 * applied by `tidySpec` and the strict schema afterwards.
 */
export const playSpecModelSchema = z.object({
  status: z.enum(["ok", "clarify"]),
  clarification: z.string().nullable(),
  name: z.string(),
  interpretation: z.string(),
  category: z.enum(PLAY_CATEGORIES),
  defense: z.enum(SPEC_DEFENSES),
  start: z.array(z.object({ player, spot: landmark })),
  ball: player,
  phases: z.array(
    z.object({
      cue: z.string(),
      actions: z.array(
        z.object({ type: z.enum(SPEC_ACTION_TYPES), player, to: landmark.nullable(), target: player.nullable() }),
      ),
    }),
  ),
  intended_shot: z.enum(SPEC_SHOTS),
  terms: z.array(z.string()),
});

const clip = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : s);

/** Trim over-long text so wording never fails a play; structure is still checked strictly. */
export function tidySpec(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  return {
    ...r,
    name: clip(r["name"], 60) || "New play",
    interpretation: clip(r["interpretation"], 320),
    clarification: clip(r["clarification"], 200) ?? null,
    terms: Array.isArray(r["terms"])
      ? [...new Set(r["terms"].filter((t): t is string => typeof t === "string" && !!glossaryTerm(t)))].slice(0, 12)
      : [],
    phases: Array.isArray(r["phases"])
      ? r["phases"].map((p) =>
          p && typeof p === "object" ? { ...p, cue: clip((p as Record<string, unknown>)["cue"], AI_PLAY_LIMITS.maxCueChars) } : p,
        )
      : r["phases"],
  };
}

export function playmakerInstructions(terms: GlossaryTerm[]): string {
  return [
    "You design basketball plays for CoachSide's Playmaker. Return ONE play as structured data. CoachSide compiles it into a real animated diagram and checks every rule below, so use only the listed landmarks and action types. Never write coordinates.",
    "",
    'Court: the offense attacks one basket. "left" and "right" are the offense\'s own left and right while facing that basket. Landmarks:',
    landmarkGuide(),
    "",
    'Players are "1" to "5" (1 point guard, 2 and 3 wings, 4 and 5 bigs). There is exactly one ball.',
    "Phases run in order; everything inside one phase happens at the same time.",
    "Hard rules:",
    "- Each player does at most ONE action per phase.",
    "- At most ONE pass, handoff or shot per phase. A player who receives the ball can dribble, pass or shoot only in a LATER phase.",
    "- dribble: the player WITH the ball moves to `to`.",
    "- pass: the player with the ball passes to `target`. If the target also moves in that phase, the pass meets them where they arrive.",
    "- handoff: the player with the ball hands it to `target`. Give the target no other action in that phase; they come to the ball automatically.",
    "- cut, curl, move: a player WITHOUT the ball goes to `to`. cut = hard cut, curl = curved cut around a screen, move = fill, lift, pop or relocate.",
    "- screen: a player WITHOUT the ball sets a screen. Put the teammate being screened for in `target` (the ball handler for a ball screen). `to` is optional and places the screen on a landmark. The teammate uses the screen in the NEXT phase.",
    "- shot: the player with the ball shoots from where they stand. It is the last phase.",
    "- Two players never finish a phase on the same landmark; a player may take a spot another player leaves in the same phase.",
    "- Never move a player to the spot they are already on.",
    "- The shooter must already hold the ball while standing at a landmark in the intended_shot zone: corner3 = left_corner or right_corner; wing3 = left_wing or right_wing; top3 = top, left_slot or right_slot; midrange = elbows, high_post, mid-range wings, short corners; paint = blocks, dunker spots, mid_lane; rim = rim.",
    "- Offense, BLOB and SLOB plays end with a shot. Press breaks end when the ball is across half court (intended_shot none). Use 3 to 6 phases when you can, never more than 8, and at most 5 actions per phase.",
    "Basketball rules:",
    "- A spacing or formation term (5-out, 4-out 1-in, horns, box, stack…) says where players START. When the coach combines a starting spacing with an action that belongs to another alignment (for example a 5-out set using horns action), start in the named spacing, use the first phase to move players into the alignment the action needs while everyone else keeps their spacing, then run the action. Never start in a different alignment from the one the coach named as the spacing.",
    "- Give the coach exactly the shot they asked for (a corner three is not a wing three) on the side they named, created by the action they named: the screen, drive or cut should make a defender help, and the pass goes to the player that defender left.",
    "- Keep the players who are not in the action spaced on the perimeter.",
    '- defense is "none" unless the coach names a defense.',
    "- cue: one short coaching point for the phase (the read, timing or technique), not a list of the actions.",
    "- interpretation: one or two sentences telling the coach how you read the request, including any assumption you made.",
    '- status is "clarify" only when the request has no basketball idea you can draw. Otherwise choose sensible defaults and say so in interpretation. When clarifying, put the single short question in clarification and still fill the other fields with any valid values.',
    "- terms: the glossary ids below that the play really uses.",
    "",
    terms.length ? "Glossary entries matching this request:" : "No glossary entries matched this request; use standard basketball meaning.",
    ...terms.map(termBrief),
  ].join("\n");
}

export type ModelCall = (input: { instructions: string; prompt: string }) => Promise<{
  object: unknown;
  usage?: { inputTokens?: number | undefined; outputTokens?: number | undefined; totalTokens?: number | undefined } | undefined;
}>;

export type PlayDraftResult = (
  | { kind: "draft"; draft: AiPlayDraft }
  | { kind: "clarify"; question: string }
  | { kind: "error"; message: string; problems: string[] }
) & { attempts: number; usage: { inputTokens: number; outputTokens: number; totalTokens: number } };

const SHOT_TERMS = ["corner_3", "wing_3", "top_3", "deep_3", "layup", "midrange"];

/** Terms the coach's own words require; a newly named shot replaces the one a revised draft had. */
export function requiredTerms(request: string): string[] {
  return matchTerms(request).map((t) => t.id);
}

export async function generatePlayDraft(opts: {
  request: string;
  /** The draft being revised, if any. */
  previous?: PlaySpec | null;
  attackBasket?: "left" | "right";
  newId: () => string;
  callModel: ModelCall;
  maxAttempts?: number;
}): Promise<PlayDraftResult> {
  const request = opts.request.trim().slice(0, AI_PLAY_LIMITS.maxRequestChars);
  const required = requiredTerms(request);
  const previousTerms = (opts.previous?.terms ?? []).map(glossaryTerm).filter((t): t is GlossaryTerm => !!t);
  const terms = [...retrieveTerms(request), ...previousTerms.filter((t) => !required.includes(t.id))].slice(0, 16);
  const instructions = playmakerInstructions(terms);
  const base = opts.previous
    ? `Current draft (JSON):\n${JSON.stringify(opts.previous)}\n\nThe coach wants this change: ${request}\n\nReturn the full revised play. Keep everything the coach did not ask to change, and update terms to match the revised play.`
    : `Coach's request: ${request}`;

  const usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  const max = Math.max(1, Math.min(opts.maxAttempts ?? AI_PLAY_LIMITS.maxAttempts, AI_PLAY_LIMITS.maxAttempts));
  let prompt = base;
  let problems: string[] = [];
  let attempts = 0;

  while (attempts < max) {
    attempts += 1;
    let object: unknown;
    try {
      const res = await opts.callModel({ instructions, prompt });
      object = res.object;
      usage.inputTokens += res.usage?.inputTokens ?? 0;
      usage.outputTokens += res.usage?.outputTokens ?? 0;
      usage.totalTokens += res.usage?.totalTokens ?? 0;
    } catch (e) {
      // Provider failures (key, quota, network) are not something a retry with feedback can fix.
      if (!(e instanceof InvalidPlayObjectError)) throw e;
      problems = ["The answer was not valid structured data. Return the play in the required structure."];
      prompt = `${base}\n\nYour previous answer could not be read. Return the play in the required structure.`;
      continue;
    }

    const parsed = playSpecSchema.safeParse(tidySpec(object));
    if (!parsed.success) {
      problems = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "play"}: ${i.message}`);
    } else if (parsed.data.status === "clarify" && parsed.data.clarification?.trim()) {
      return { kind: "clarify", question: parsed.data.clarification.trim(), attempts, usage };
    } else {
      const spec: PlaySpec = {
        ...parsed.data,
        status: "ok",
        clarification: null,
        // A shot the coach named now wins over a shot term carried from an earlier draft.
        terms: required.some((id) => SHOT_TERMS.includes(id))
          ? parsed.data.terms.filter((id) => !SHOT_TERMS.includes(id) || required.includes(id))
          : parsed.data.terms,
      };
      const compiled = compilePlaySpec(spec, {
        id: opts.newId(),
        requiredTermIds: required,
        ...(opts.attackBasket ? { attackBasket: opts.attackBasket } : {}),
      });
      if (compiled.ok) return { kind: "draft", draft: compiled.draft, attempts, usage };
      problems = compiled.issues;
    }
    prompt = `${base}\n\nYour previous answer (JSON):\n${JSON.stringify(object)}\n\nThe CoachSide play checker found these problems:\n${problems.map((p) => `- ${p}`).join("\n")}\n\nReturn the full corrected play. Fix every problem and keep the rest.`;
  }

  return {
    kind: "error",
    message:
      "CoachSide AI couldn't turn that into a play that passes the Playmaker's checks. Try describing the starting spots, the main action and the shot you want, or ask again.",
    problems: problems.slice(0, 3),
    attempts,
    usage,
  };
}

/** Thrown by a model call when the provider answered but not with a readable object. */
export class InvalidPlayObjectError extends Error {}
