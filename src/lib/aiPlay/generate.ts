/**
 * AI Playmaker generation loop, independent of any AI provider: ask for a
 * semantic play, compile and validate it, and feed the checker's real
 * messages back for a bounded number of corrections. Nothing invalid is ever
 * returned as a draft. Pure (the model call is injected).
 */
import { z } from "zod";
import { PLAY_CATEGORIES } from "@/lib/types";
import { compilePlaySpec, type AiPlayDraft, type RequestConstraints } from "./compile";
import { glossaryTerm, matchTerms, retrieveTerms, termBrief, type GlossaryTerm } from "./glossary";
import { LANDMARK_IDS, LANDMARKS, landmarkGuide, type LandmarkId } from "./landmarks";
import {
  AI_PLAY_LIMITS,
  PLAYER_IDS,
  SCREEN_KINDS,
  SPEC_ACTION_TYPES,
  SPEC_DEFENSES,
  SPEC_SHOTS,
  playSpecSchema,
  type PlayerId,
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
        z.object({
          type: z.enum(SPEC_ACTION_TYPES),
          player,
          to: landmark.nullable(),
          target: player.nullable(),
          screen_kind: z.enum(SCREEN_KINDS).nullable().describe("Required for screen actions; null for every other action."),
        }),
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
    "- screen: a player WITHOUT the ball screens a DEFENDER to free a teammate. Set `target` to the teammate it frees and leave `to` null: CoachSide places the screener legally beside that teammate's defender, on the side the teammate's route needs. Every screen needs `screen_kind`:",
    "    on_ball = ball screen. target is the ball handler, who MUST dribble past it in the next phase (dribble to a landmark on the side he attacks; the screen goes on that hip of his defender). A handler who only passes or shoots is NOT using a ball screen, so never give him an on_ball screen.",
    "    reject = ball screen the handler refuses: he dribbles the opposite way in the next phase.",
    "    slip = the screener only SHOWS the ball screen (no contact) and in the very next phase cuts to rim, mid_lane or a dunker spot. The handler may stand still and pass to him. Use this when the coach says slip or early roll.",
    "    ghost = the screener shows the screen and in the very next phase moves out behind the arc.",
    "    off_ball = frees a cutter or shooter WITHOUT the ball (down screen, pin down, flare, cross, stagger, zipper, floppy). The target must cut, curl or move in the next phase; the screen stands in his defender's path toward where he goes.",
    "    back = off-ball screen on the BASKET side of the target's defender; the target must cut to rim, mid_lane or a dunker spot in the next phase. Also the Spain 'screen the roller's defender': target = the player who set or slipped the ball screen.",
    "- A screen is set in one phase and used in the NEXT phase; the screener stands still until then (he may roll, pop or dive in the same phase the teammate goes). Screens are legal and stationary: never a moving screen. Do not add a screen nobody uses. For a stagger, double or elevator, both screeners set in the SAME phase and the cutter goes in the next one.",
    "- A pass is not a dribble. Only `dribble` moves the ball handler.",
    "- shot: the player with the ball shoots from where they stand. It is the last phase.",
    "- Two players never finish a phase on the same landmark; a player may take a spot another player leaves in the same phase.",
    "- Never move a player to the spot they are already on.",
    "- The shooter must already hold the ball while standing at a landmark in the intended_shot zone: corner3 = left_corner or right_corner; wing3 = left_wing or right_wing; top3 = top, left_slot or right_slot; midrange = elbows, high_post, mid-range wings, short corners; paint = blocks, dunker spots, mid_lane; rim = rim.",
    "- Offense, BLOB and SLOB plays end with a shot. Press breaks end when the ball is across half court (intended_shot none). Use 3 to 6 phases when you can, never more than 8, and at most 5 actions per phase.",
    "Basketball rules:",
    "- A spacing or formation term (5-out, 4-out 1-in, horns, box, stack…) says where players START. When the coach combines a starting spacing with an action that belongs to another alignment (for example a 5-out set using horns action), start in the named spacing, use the first phase to move players into the alignment the action needs while everyone else keeps their spacing, then run the action. Never start in a different alignment from the one the coach named as the spacing.",
    "- Give the coach exactly the shot they asked for (a corner three is not a wing three) on the side they named, created by the action they named: the screen, drive or cut should make a defender help, and the pass goes to the player that defender left.",
    "- Run the action where the coach said (a left-wing action has the ball on left_wing when the screen comes, not at the top) and give the shot to the player the coach named.",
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

const SPOT_WORDS = ["wing", "corner", "slot", "elbow", "block"] as const;

/**
 * Hard facts in the coach's wording that are not glossary terms: which player
 * shoots and where on the floor the named action is run. Only unambiguous
 * phrasings count ("for the 5", "layup for player 2", "on the left wing").
 */
export function requestConstraints(request: string): RequestConstraints {
  const text = request.toLowerCase().replace(/[^a-z0-9#\s]/g, " ").replace(/\s+/g, " ");
  const out: RequestConstraints = {};
  const notSpacing = "(?!\\s*(?:out|in|man|second|sec|point|pt|pointer)s?\\b)(?!\\s*on\\s+\\d)(?!\\s*\\d)";
  const who =
    new RegExp(`\\b(?:for|by)\\s+(?:player|#|number)\\s*([1-5])\\b${notSpacing}`).exec(text) ??
    new RegExp(`\\b(?:for|by)\\s+(?:the|our|my)\\s+([1245])(?:\\s+man)?\\b${notSpacing}`).exec(text) ??
    /\b(?:player\s+|#|the\s+)([1-5])(?:\s+man)?\s+(?:shoots|scores|finishes|takes the shot|lays it in|dunks)\b/.exec(text) ??
    /\bget\s+(?:the\s+|player\s+|#)([1245])(?:\s+man)?\s+(?:a|an|the)\s/.exec(text);
  if (who?.[1]) out.shooter = who[1] as PlayerId;
  const spot = new RegExp(`\\b(?:on|from|at|off)\\s+the\\s+(left|right)\\s+(${SPOT_WORDS.join("|")})\\b`).exec(text);
  if (spot) {
    const id = `${spot[1]}_${spot[2]}`;
    if (id in LANDMARKS) out.spot = id as LandmarkId;
  } else {
    const side = /\b(?:on|from|down)\s+the\s+(left|right)(?:\s+side)?\b/.exec(text) ?? /\b(left|right)\s+side\b/.exec(text);
    if (side?.[1]) out.side = side[1] as "left" | "right";
  }
  return out;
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
  const constraints = requestConstraints(request);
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
        requireScreenIntent: true,
        constraints,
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
