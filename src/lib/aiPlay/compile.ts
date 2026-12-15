/**
 * Deterministic AI Playmaker compiler: turns a semantic play description into
 * real Playmaker tokens and actions (the same PlayFrame the editor, presenter
 * and MP4 export use) and validates the mechanics with the existing play
 * engine. No model output reaches a draft without passing here. Pure.
 */
import { ZONE_LABEL, type Zone } from "@/lib/court";
import { buildSteps, findChainConflicts, findPassWarnings } from "@/lib/playAnimation";
import { CONCEPTS, DEFENSES, OUTCOMES, PRIMARY_ACTIONS, TIME_PRESSURE, type PlayIndex } from "@/lib/playIndex";
import type { PlayAction, PlayFrame, PlayToken } from "@/lib/types";
import { GLOSSARY_VERSION, glossaryTerm } from "./glossary";
import {
  COURT_H_FT,
  FULL_W_FT,
  RIM_POINT,
  feetBetween,
  isPerimeter,
  landmarkLabel,
  landmarkPoint,
  mirrorLandmark,
  shotZoneAt,
  type LandmarkId,
  type Point,
} from "./landmarks";
import {
  SCREEN_CONTACT_FT,
  SLIP_SHOW_FT,
  STAGGER_STEP_FT,
  aroundBodies,
  assumedDefender,
  dribbleHook,
  hipSpot,
  laneSpot,
  lateralFt,
  screenPath,
  zoneDefenders,
} from "./screens";
import { PLAYER_IDS, type PlayerId, type PlaySpec, type ScreenKind, type SpecAction } from "./spec";

/** Closest two players may finish a step (feet). */
export const MIN_GAP_FT = 2.5;
/** Shorter than this is not a visible movement (feet). */
export const MIN_MOVE_FT = 2;
/** How far from a teammate a handoff meeting point (and a pre-intent draft's screen) sits (feet). */
export const SCREEN_GAP_FT = 3.5;
/** A handoff receiver must finish this close to the handler (feet). */
export const HANDOFF_REACH_FT = 7;

const BALL_TYPES = new Set(["pass", "handoff", "shot"]);
const MOVE_TYPES = new Set(["cut", "curl", "move"]);
const BALL_SCREEN_KINDS = new Set<ScreenKind>(["on_ball", "reject", "slip", "ghost"]);

export type AiPlayStep = { seq: number; cue: string; moves: string[] };

/** What the coach's own words pin down, checked on every attempt. */
export type RequestConstraints = {
  /** Player who must take the shot. */
  shooter?: PlayerId;
  /** Landmark the named action must be run from (the ball is there when the ball screen comes). */
  spot?: LandmarkId;
  /** Side of the floor the named action must be run on. */
  side?: "left" | "right";
};

export type AiPlayDraft = {
  /** Also the id the play gets when saved, so a retried save cannot create a second play. */
  id: string;
  glossaryVersion: number;
  name: string;
  category: string;
  attack_basket: "left" | "right";
  interpretation: string;
  spec: PlaySpec;
  frame: { tokens: PlayToken[]; actions: PlayAction[]; note: string };
  steps: AiPlayStep[];
  index: PlayIndex;
  terms: { id: string; name: string }[];
  shot: { zone: Zone; label: string; player: PlayerId; spot: string } | null;
  /** How the defenders on the diagram were placed and what they do; absent on older drafts. */
  defenseNote?: string;
};

export type CompileResult = { ok: true; draft: AiPlayDraft } | { ok: false; issues: string[] };

export const tokenId = (p: PlayerId) => `o${p}`;
const pad = (n: number) => String(n).padStart(2, "0");

/** A point `gap` feet from `anchor` on the side `from` is coming from. */
function meetingPoint(anchor: Point, from: Point, gap: number): Point {
  const dx = (from.x - anchor.x) * FULL_W_FT;
  const dy = (from.y - anchor.y) * COURT_H_FT;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: Number((anchor.x + ((dx / len) * gap) / FULL_W_FT).toFixed(4)),
    y: Number((anchor.y + ((dy / len) * gap) / COURT_H_FT).toFixed(4)),
  };
}

const ZONE_TO_SPEC: Record<Zone, PlaySpec["intended_shot"]> = {
  corner3: "corner3",
  wing3: "wing3",
  top3: "top3",
  deep3: "top3",
  midrange: "midrange",
  paint: "paint",
  rim: "rim",
};

const SHOT_TERM_ZONE: Record<string, Zone> = { corner_3: "corner3", wing_3: "wing3", top_3: "top3", layup: "rim" };
const DEFENSE_TERM: Record<string, PlaySpec["defense"]> = {
  zone_2_3: "2-3",
  zone_3_2: "3-2",
  zone_1_3_1: "1-3-1",
  man_to_man: "man",
};
const DEFENSE_INDEX: Record<PlaySpec["defense"], string | null> = {
  none: null,
  man: "Man to man",
  "2-3": "2-3 zone",
  "3-2": "3-2 zone",
  "1-3-1": "1-3-1 zone",
};
const START_FORMATIONS = ["five_out", "four_out_1_in", "three_out_2_in", "box", "stack", "diamond", "one_four_high", "one_four_low"];
const SCREEN_TERMS = ["down_screen", "flare", "back_screen", "cross_screen", "elevator", "screen_the_screener", "stagger", "zipper", "floppy", "flex", "iverson", "off_ball_screen"];
const BALL_SCREEN_TERMS = ["pick_and_roll", "pick_and_pop", "short_roll", "on_ball_screen"];

/** Still defenders for drafts made before screens carried intent, placed as they always were. */
function legacyDefenseTokens(defense: PlaySpec["defense"], start: Record<PlayerId, Point>): PlayToken[] {
  if (defense === "none") return [];
  const spots: Point[] =
    defense === "man"
      ? PLAYER_IDS.map((p) => meetingPoint(start[p], RIM_POINT, Math.min(4, Math.max(1.5, feetBetween(start[p], RIM_POINT) / 2))))
      : zoneDefenders(defense);
  return spots.map((s, i) => ({ id: `d${i + 1}`, label: String(i + 1), x: s.x, y: s.y, ball: false, team: "defense" as const }));
}

type Snapshot = { pos: Record<PlayerId, Point>; ball: PlayerId | null };
type Happened = {
  phase: number;
  type: SpecAction["type"];
  /** Set on screens (also on a slip or ghost, which is drawn as a cut because no screen is set). */
  kind: ScreenKind | null;
  player: PlayerId;
  target: PlayerId | null;
  end: Point | null;
  ballOwnerAtStart: PlayerId | null;
};

const near = (a: Point, id: LandmarkId, ft = 3) => feetBetween(a, landmarkPoint(id)) <= ft;
const anyoneAt = (s: Snapshot, id: LandmarkId) => PLAYER_IDS.find((p) => near(s.pos[p], id)) ?? null;
const whereLabel = (p: Point, known: LandmarkId | null) => (known ? landmarkLabel(known) : `the ${ZONE_LABEL[shotZoneAt(p)].toLowerCase()} area`);
const atRim = (p: Point) => ["rim", "paint"].includes(shotZoneAt(p));

/** Requirement checks tied to glossary entries, so a named concept is actually drawn. */
function termIssues(
  termIds: string[],
  spec: PlaySpec,
  startSpot: Record<PlayerId, LandmarkId>,
  snaps: Snapshot[],
  events: Happened[],
  shotZone: Zone | null,
  strict: boolean,
): string[] {
  const out: string[] = [];
  const has = (id: string) => termIds.includes(id);
  const perimeter = PLAYER_IDS.filter((p) => isPerimeter(startSpot[p]));
  const inside = PLAYER_IDS.filter((p) => !isPerimeter(startSpot[p]));
  const listInside = inside.map((p) => `player ${p} at ${startSpot[p]}`).join(", ");

  if (has("five_out") && inside.length)
    out.push(`5-out is the STARTING spacing: all five players start behind the arc (top or slots, wings, corners). Move ${listInside} to a perimeter spot; players may cut inside in a later step.`);
  if (has("four_out_1_in") && perimeter.length !== 4)
    out.push(`4-out 1-in starts with exactly four perimeter players and one inside; this start has ${perimeter.length} on the perimeter.`);
  if (has("three_out_2_in") && perimeter.length !== 3)
    out.push(`3-out 2-in starts with exactly three perimeter players and two inside; this start has ${perimeter.length} on the perimeter.`);

  const hornsAt = snaps.findIndex(
    (s) => anyoneAt(s, "left_elbow") && anyoneAt(s, "right_elbow") && anyoneAt(s, "left_corner") && anyoneAt(s, "right_corner"),
  );
  const startsElsewhere = START_FORMATIONS.some(has);
  if (has("horns") && !has("horns_action") && !startsElsewhere && hornsAt !== 0)
    out.push("Horns starts with the ball handler at the top, players at left_elbow and right_elbow, and players in left_corner and right_corner.");
  if (has("horns_action") || (has("horns") && startsElsewhere)) {
    if (hornsAt < 0) {
      out.push("Horns action needs both elbows filled while both corners stay filled: move two players to left_elbow and right_elbow in one step (keep players in left_corner and right_corner), then run the action from the elbows.");
    } else {
      const snap = snaps[hornsAt]!;
      const elbows = [anyoneAt(snap, "left_elbow"), anyoneAt(snap, "right_elbow")];
      const used = events.some(
        (e) =>
          e.phase >= hornsAt &&
          ((e.type === "screen" && elbows.includes(e.player)) ||
            ((e.type === "pass" || e.type === "handoff") && (elbows.includes(e.player) || elbows.includes(e.target)))),
      );
      if (!used)
        out.push("After the elbows are filled, an elbow player must be part of the action: a ball screen set by an elbow player, or a pass or handoff involving an elbow player.");
    }
  }

  for (const [id, zone] of Object.entries(SHOT_TERM_ZONE)) {
    if (has(id) && shotZone && shotZone !== zone)
      out.push(`The coach asked for a ${ZONE_LABEL[zone]} shot, but the shot is taken from the ${ZONE_LABEL[shotZone]} zone. The shooter must have the ball at a ${ZONE_LABEL[zone]} landmark before shooting.`);
  }

  const screens = events.filter((e) => e.type === "screen");
  const ballScreens = screens.filter((e) => e.kind === "on_ball");
  const shows = screens.filter((e) => e.kind === "slip" || e.kind === "ghost" || e.kind === "reject");
  const counterNamed = has("slip") || has("ghost") || has("reject");
  if (BALL_SCREEN_TERMS.some(has) && !ballScreens.length && !(counterNamed && shows.length))
    out.push("A ball screen is required: one player uses a screen action (screen_kind on_ball) with target set to the player who has the ball, and the ball handler dribbles off it in the next step.");
  const after = (list: Happened[], test: (p: Point) => boolean) =>
    list.some((s) => events.some((e) => e.phase > s.phase && e.player === s.player && e.end && e.type !== "screen" && test(e.end)));
  if (has("pick_and_roll") && ballScreens.length && !after(ballScreens, atRim))
    out.push("Pick and roll: after the ball screen, the screener must cut toward the rim (rim, mid_lane or a dunker spot).");
  if (has("pick_and_pop") && ballScreens.length && !after(ballScreens, (p) => shotZoneAt(p).endsWith("3")))
    out.push("Pick and pop: after the ball screen, the screener must move out behind the arc (top, a slot or a wing).");

  if (strict) {
    if (has("slip") && !screens.some((e) => e.kind === "slip"))
      out.push("The coach asked for a slip: one player uses a screen action with screen_kind slip (he only shows the screen), then cuts to the rim in the very next step.");
    if (has("ghost") && !screens.some((e) => e.kind === "ghost"))
      out.push("The coach asked for a ghost screen: one player uses a screen action with screen_kind ghost, then moves out behind the arc in the very next step.");
    if (has("reject") && !screens.some((e) => e.kind === "reject"))
      out.push("The coach asked to reject the screen: use screen_kind reject and have the ball handler dribble away from the screen in the next step.");
    if (has("back_screen") && !screens.some((e) => e.kind === "back"))
      out.push("The coach asked for a back screen: use a screen action with screen_kind back; the target then cuts to the rim in the next step.");
    if (has("spain_pnr")) {
      const ok = screens.some(
        (a) =>
          (a.kind === "on_ball" || a.kind === "slip") &&
          a.target !== null &&
          a.target === a.ballOwnerAtStart &&
          screens.some((b) => b.kind === "back" && b.target === a.player && b.player !== a.target && b.phase >= a.phase),
      );
      if (!ok)
        out.push("Spain needs BOTH parts: (1) one player sets a ball screen the handler dribbles off (screen_kind on_ball) or shows and slips it (screen_kind slip), and (2) a THIRD player sets a back screen (screen_kind back, target = that first screener) on the first screener's defender, in the same step as the ball screen or slip show, so the first screener dives to the rim behind it in the next step.");
    }
  }

  if (has("dho") && !events.some((e) => e.type === "handoff"))
    out.push("A dribble handoff is required: the ball handler dribbles toward a teammate, then uses a handoff action to that teammate.");
  const offBall = strict ? screens.filter((e) => e.kind === "off_ball" || e.kind === "back") : screens;
  if (SCREEN_TERMS.some(has) && !offBall.length) out.push("The requested action needs at least one off-ball screen action (screen_kind off_ball or back).");
  if (has("stagger")) {
    const ok = offBall.some((a) => offBall.some((b) => b.player !== a.player && b.target === a.target && Math.abs(b.phase - a.phase) <= 1));
    if (!ok) out.push("A stagger needs two different players setting screens for the same cutter in the same step, before the cutter goes.");
  }
  if ((has("backdoor") || has("basket_cut") || has("ucla") || has("give_and_go")) &&
    !events.some((e) => (e.type === "cut" || e.type === "curl") && e.end && atRim(e.end)))
    out.push("The requested cut must finish at the rim (rim, mid_lane or a dunker spot).");

  for (const [id, defense] of Object.entries(DEFENSE_TERM)) {
    if (has(id) && spec.defense !== defense) out.push(`The coach named a ${defense} defense: set defense to "${defense}".`);
  }
  const ballStart = startSpot[spec.ball];
  if (has("blob") && (spec.category !== "BLOB" || !ballStart.startsWith("baseline_inbound")))
    out.push("A BLOB uses category BLOB and starts with the ball at baseline_inbound_left or baseline_inbound_right.");
  if (has("slob") && (spec.category !== "SLOB" || !ballStart.startsWith("sideline_inbound")))
    out.push("A SLOB uses category SLOB and starts with the ball at sideline_inbound_left or sideline_inbound_right.");
  if ((has("press_break") || has("press_break_1_2_2") || has("press_break_1_2_1_1")) && spec.category !== "Press Break")
    out.push('A press break uses category "Press Break" and starts with the ball at backcourt_inbound.');
  return out;
}

/** What the coach's own words pinned down: who shoots and where the named action is run. */
function constraintIssues(c: RequestConstraints, snaps: Snapshot[], events: Happened[], shooter: PlayerId | null): string[] {
  const out: string[] = [];
  if (c.shooter && shooter && shooter !== c.shooter)
    out.push(`The coach asked for player ${c.shooter} to take the shot, but player ${shooter} shoots. Get the ball to player ${c.shooter} and have player ${c.shooter} shoot.`);
  if (!c.spot && !c.side) return out;
  const fits = (p: Point) => (c.spot ? near(p, c.spot) : c.side === "left" ? p.y < 0.5 - 1e-3 : p.y > 0.5 + 1e-3);
  const where = c.spot ? `at ${c.spot}` : `on the ${c.side} side of the floor`;
  const shows = events.filter((e) => e.type === "screen" && e.kind && BALL_SCREEN_KINDS.has(e.kind) && e.target);
  if (shows.length) {
    // A named spot can also be where the shot comes from ("corner three from the left corner").
    if (!shows.some((e) => fits(snaps[e.phase]!.pos[e.target!])) && !(shooter && fits(snaps.at(-1)!.pos[shooter])))
      out.push(`The coach asked for the action ${where}: the ball handler must have the ball ${where} when the ball screen (or slip) comes. Start the ball handler there or dribble there first; do not run it from the top.`);
  } else if (!snaps.some((s) => s.ball && fits(s.pos[s.ball])) && !(shooter && fits(snaps.at(-1)!.pos[shooter]))) {
    out.push(`The coach asked for the action ${where}: the ball must be ${where} when the main action happens.`);
  }
  return out;
}

function buildIndex(termIds: string[], spec: PlaySpec, events: Happened[], shotZone: Zone | null): PlayIndex {
  const pick = <T extends string>(allowed: readonly T[], values: (string | undefined | null)[]) => [
    ...new Set(values.filter((v): v is T => !!v && (allowed as readonly string[]).includes(v))),
  ];
  const terms = termIds.map(glossaryTerm).filter((t) => !!t);
  const derived: string[] = [];
  const screens = events.filter((e) => e.type === "screen");
  if (screens.some((e) => e.kind && BALL_SCREEN_KINDS.has(e.kind))) derived.push("Ball screen");
  if (screens.some((e) => e.kind === "off_ball" || e.kind === "back")) derived.push("Off-ball screen");
  if (screens.some((e) => e.kind === "slip")) derived.push("Slip");
  if (events.some((e) => e.type === "dribble")) derived.push("Dribble drive");
  if (events.some((e) => e.type === "cut" || e.type === "curl")) derived.push("Cut");
  const shotOutcome = shotZone
    ? shotZone.endsWith("3") ? "3-point look" : shotZone === "rim" ? "Rim finish" : shotZone === "midrange" ? "Mid-range" : null
    : null;
  return {
    concepts: pick(CONCEPTS, terms.flatMap((t) => t.index?.concepts ?? [])),
    defenses: pick(DEFENSES, [DEFENSE_INDEX[spec.defense], ...terms.flatMap((t) => t.index?.defenses ?? [])]),
    // The shot that is actually drawn decides the outcome; glossary outcomes only fill in when there is no shot.
    outcomes: pick(OUTCOMES, shotOutcome ? [shotOutcome] : terms.flatMap((t) => t.index?.outcomes ?? [])),
    primary_actions: pick(PRIMARY_ACTIONS, [...terms.flatMap((t) => t.index?.primary_actions ?? []), ...derived]).slice(0, 6),
    time_pressure: pick(TIME_PRESSURE, terms.map((t) => t.index?.time_pressure))[0] ?? null,
    tags: [...new Set(terms.map((t) => t.name.split(" / ")[0]!.split(" (")[0]!.toLowerCase()))].slice(0, 8),
  };
}

type Dest = {
  points: Point[];
  end: Point;
  spot: LandmarkId | null;
  type: PlayAction["type"];
  target: PlayerId | null;
  kind: ScreenKind | null;
  auto?: boolean;
  text?: string;
};
/** A screen that has been set (or shown) and the step its teammate uses it in. */
type SetScreen = { phase: number; screener: PlayerId; target: PlayerId; kind: ScreenKind; spot: Point; defender: Point; usePhase: number | null };

export function compilePlaySpec(
  spec: PlaySpec,
  opts: {
    id: string;
    attackBasket?: "left" | "right";
    requiredTermIds?: string[];
    /** New model output must say what every screen is for; older drafts without intent still recompile as they were. */
    requireScreenIntent?: boolean;
    constraints?: RequestConstraints;
  },
): CompileResult {
  const issues: string[] = [];

  const startSpot = {} as Record<PlayerId, LandmarkId>;
  for (const s of spec.start) {
    if (startSpot[s.player]) issues.push(`Player ${s.player} is listed twice in start.`);
    startSpot[s.player] = s.spot;
  }
  for (const p of PLAYER_IDS) if (!startSpot[p]) issues.push(`Player ${p} has no start spot.`);
  if (issues.length) return { ok: false, issues };

  const pos = {} as Record<PlayerId, Point>;
  const at = {} as Record<PlayerId, LandmarkId | null>;
  for (const p of PLAYER_IDS) {
    pos[p] = landmarkPoint(startSpot[p]);
    at[p] = startSpot[p];
  }
  for (let i = 0; i < PLAYER_IDS.length; i++)
    for (let j = i + 1; j < PLAYER_IDS.length; j++) {
      const a = PLAYER_IDS[i]!;
      const b = PLAYER_IDS[j]!;
      if (feetBetween(pos[a], pos[b]) < MIN_GAP_FT)
        issues.push(`Players ${a} and ${b} start on the same spot (${startSpot[a]} / ${startSpot[b]}).`);
    }

  const startPosAll = { ...pos };
  const tokens: PlayToken[] = PLAYER_IDS.map((p) => ({
    id: tokenId(p),
    label: p,
    x: pos[p].x,
    y: pos[p].y,
    ball: p === spec.ball,
    team: "offense" as const,
  }));

  /** Screens carry intent: positions come from the defender and the route. Older drafts keep their original placement. */
  const strict = !!opts.requireScreenIntent || spec.phases.some((ph) => ph.actions.some((a) => a.type === "screen" && !!a.screen_kind));
  const zone = spec.defense !== "none" && spec.defense !== "man" ? zoneDefenders(spec.defense) : null;
  // Assumed man defenders: always modelled, drawn only when the coach named man defense or a screen is set on them.
  const defPos = {} as Record<PlayerId, Point>;
  for (const p of PLAYER_IDS) defPos[p] = assumedDefender(pos[p], p === spec.ball);
  const defStart = { ...defPos };
  const defMoves: { seq: number; p: PlayerId; from: Point; to: Point }[] = [];
  const shownDef = new Set<PlayerId>();
  const setScreens: SetScreen[] = [];
  const nextAct = (player: PlayerId, after: number) => {
    for (let j = after + 1; j < spec.phases.length; j++) {
      const a = spec.phases[j]!.actions.find((x) => x.player === player);
      if (a) return { j, a };
    }
    return null;
  };

  let ball: PlayerId | null = spec.ball;
  const actions: PlayAction[] = [];
  const steps: AiPlayStep[] = [];
  const snaps: Snapshot[] = [{ pos: { ...pos }, ball }];
  const events: Happened[] = [];
  let shooter: PlayerId | null = null;
  const lastPhase = spec.phases.length - 1;

  spec.phases.forEach((phase, i) => {
    const seq = i + 1;
    const tag = `Step ${seq}`;
    if (ball === null && shooter) {
      issues.push(`${tag}: nothing can happen after the shot. Make the shot the last step.`);
      return;
    }
    const start = { ...pos };
    const startBall = ball;
    const moves: string[] = [];
    let n = 0;
    const add = (a: Omit<PlayAction, "id" | "seq">) => {
      n += 1;
      actions.push({ id: `ai-${pad(seq)}-${n}`, seq, ...a });
    };

    const seen = new Set<PlayerId>();
    const once = phase.actions.filter((a) => {
      if (seen.has(a.player)) {
        issues.push(`${tag}: player ${a.player} has two actions. Give each player one action per step and move the second to the next step.`);
        return false;
      }
      seen.add(a.player);
      return true;
    });
    const ballActs = once.filter((a) => BALL_TYPES.has(a.type));
    if (ballActs.length > 1)
      issues.push(`${tag}: only one pass, handoff or shot can happen in a step. Move the later one to the next step.`);

    const dest = new Map<PlayerId, Dest>();
    const pending: SpecAction[] = [];
    for (const a of once) {
      if (BALL_TYPES.has(a.type)) continue;
      const hasBall = startBall === a.player;
      if (a.type === "dribble" && !hasBall) {
        issues.push(`${tag}: player ${a.player} dribbles but does not have the ball (${startBall ? `player ${startBall} has it` : "nobody has it"}).`);
        continue;
      }
      if (a.type !== "dribble" && hasBall) {
        issues.push(`${tag}: player ${a.player} has the ball, so use dribble, pass, handoff or shot instead of ${a.type}.`);
        continue;
      }
      if (a.type === "screen" && strict) {
        pending.push(a);
        continue;
      }
      let end: Point | null = null;
      if (a.to) end = landmarkPoint(a.to);
      else if (a.type === "screen" && a.target && a.target !== a.player) end = meetingPoint(start[a.target], start[a.player], SCREEN_GAP_FT);
      if (!end) {
        issues.push(`${tag}: ${a.type} by player ${a.player} needs a "to" landmark${a.type === "screen" ? " or a target teammate" : ""}.`);
        continue;
      }
      if (feetBetween(end, start[a.player]) < MIN_MOVE_FT) {
        issues.push(`${tag}: player ${a.player} is already at ${a.to ?? "that spot"}. Remove the action or choose a different landmark.`);
        continue;
      }
      const screen = a.type === "screen";
      dest.set(a.player, {
        points: [{ ...start[a.player] }, { ...end }],
        end,
        spot: a.to,
        type: a.type,
        target: screen ? a.target : null,
        kind: screen ? (a.target !== null && a.target === startBall ? "on_ball" : "off_ball") : null,
      });
    }

    const b = ballActs[0];
    let transfer: { type: "pass" | "handoff"; from: PlayerId; to: PlayerId } | null = null;
    let shot = false;
    if (b) {
      if (startBall !== b.player) {
        issues.push(`${tag}: player ${b.player} cannot ${b.type === "shot" ? "shoot" : b.type} because ${startBall ? `player ${startBall}` : "nobody"} has the ball when this step starts. A player who receives the ball uses it in the NEXT step.`);
      } else if (b.type === "shot") {
        if (i !== lastPhase) issues.push(`${tag}: the shot must be the last step.`);
        shot = true;
      } else if (!b.target || b.target === b.player) {
        issues.push(`${tag}: the ${b.type} by player ${b.player} needs a different teammate as target.`);
      } else {
        const type = b.type === "handoff" ? "handoff" : "pass";
        if (type === "handoff") {
          const planned = dest.get(b.target);
          if (!planned) {
            // The receiver comes to the ball: a real, visible cut.
            const end = meetingPoint(start[b.player], start[b.target], SCREEN_GAP_FT);
            if (feetBetween(end, start[b.target]) >= MIN_MOVE_FT)
              dest.set(b.target, { points: [{ ...start[b.target] }, end], end, spot: null, type: "cut", target: null, kind: null, auto: true });
          } else if (feetBetween(planned.end, start[b.player]) > HANDOFF_REACH_FT) {
            issues.push(`${tag}: a handoff needs player ${b.target} to finish next to player ${b.player}. Leave player ${b.target} without a movement so they come to the ball, or use a pass.`);
          }
        }
        transfer = { type, from: b.player, to: b.target };
      }
    }
    const endBall: PlayerId | null = transfer ? transfer.to : shot ? null : startBall;
    const posEnd = { ...start };
    for (const [p, d] of dest) posEnd[p] = d.end;
    const label = (d: Dest) => (d.spot ? landmarkLabel(d.spot) : "open floor");

    // A teammate using a screen set earlier: the route bends around the screener and the screened defender is held up.
    const caught = new Map<PlayerId, PlayerId>();
    for (const [p, d] of dest) {
      if (d.type === "screen" || d.auto) continue;
      const own = setScreens.find((s) => s.screener === p && s.phase === i - 1 && (s.kind === "slip" || s.kind === "ghost"));
      if (own) d.text = own.kind === "slip" ? `${p} slips to the ${label(d)} before any contact` : `${p} ghosts out to the ${label(d)}`;
      const mine = setScreens.filter((s) => s.usePhase === i && s.target === p);
      const first = mine[0];
      if (!first) continue;
      if (first.kind === "on_ball") {
        const hook = dribbleHook(start[p], first.defender, first.spot);
        if (feetBetween(hook, start[p]) >= 2 && feetBetween(hook, d.end) >= 2) d.points = [{ ...start[p] }, hook, { ...d.end }];
        d.text = `${p} dribbles off ${first.screener}'s screen to the ${label(d)}`;
        caught.set(p, first.screener);
      } else if (first.kind === "reject") {
        d.text = `${p} rejects ${first.screener}'s screen and drives to the ${label(d)}`;
      } else {
        const bend = aroundBodies(start[p], d.end, [...mine.map((s) => s.spot), first.defender], start[startBall ?? p]);
        if (bend) d.points = [{ ...start[p] }, bend, { ...d.end }];
        // A two-point curl is drawn with a fixed-side bend that could swing through the screen; keep the route explicit.
        else if (d.type === "curl") d.points = [{ ...start[p] }, { x: (start[p].x + d.end.x) / 2, y: (start[p].y + d.end.y) / 2 }, { ...d.end }];
        const by = mine.map((s) => s.screener).join(" and ");
        d.text = own
          ? `${d.text} behind ${by}'s back screen`
          : `${p} ${d.type === "curl" ? "curls" : d.type === "cut" ? "cuts" : "moves"} off ${by}'s screen${mine.length > 1 ? "s" : ""} to the ${label(d)}`;
        caught.set(p, first.screener);
      }
    }

    const defNotes: string[] = [];
    const follow = (p: PlayerId) => {
      if (zone) return;
      const by = caught.get(p);
      if (by) {
        defNotes.push(`X${p} is held up by ${by}'s screen`);
        return;
      }
      const want = assumedDefender(posEnd[p], endBall === p);
      if (feetBetween(defPos[p], want) >= 1.5) {
        defMoves.push({ seq, p, from: { ...defPos[p] }, to: want });
        defPos[p] = want;
      }
    };
    const screeners = new Set(pending.map((a) => a.player));
    for (const p of PLAYER_IDS) if (!screeners.has(p)) follow(p);

    /** The defender a screen for `t` is set on: the zone defender in the way, or t's own man. */
    const defenderOf = (t: PlayerId, ref: Point, onBall: boolean): { at: Point; name: string } => {
      if (zone) {
        let best = 0;
        zone.forEach((z, k) => {
          if (feetBetween(z, ref) < feetBetween(zone[best]!, ref)) best = k;
        });
        if (!onBall || feetBetween(zone[best]!, ref) <= 10) return { at: zone[best]!, name: `zone defender X${best + 1}` };
        return { at: assumedDefender(ref, true), name: "the nearest defender" };
      }
      shownDef.add(t);
      return { at: defPos[t], name: `X${t}` };
    };

    const place = (a: SpecAction) => {
      const s = a.player;
      const t = a.target;
      if (!t || t === s) {
        issues.push(`${tag}: the screen by player ${s} needs target = the teammate it frees (the ball handler for a ball screen).`);
        return;
      }
      const kind = a.screen_kind;
      if (!kind) {
        issues.push(`${tag}: the screen by player ${s} needs screen_kind: on_ball (ball handler dribbles off it), reject, slip, ghost, off_ball (frees a cutter) or back (cutter goes to the rim).`);
        return;
      }
      if (caught.has(t)) {
        // The defender is held up behind the play this step, so a screen "on him" would be set where nobody is going.
        issues.push(`${tag}: player ${t} is already running off a screen in this step, so player ${s}'s screen would be set behind the play. Set every screen for player ${t} in ONE step while player ${t} stands still (a stagger is two screeners in the same step), then send player ${t} in the next step.`);
        return;
      }
      const tHasBall = endBall === t;
      const tNext = nextAct(t, i);
      const sNext = nextAct(s, i);
      const still = (j: number) => !sNext || sNext.j >= j;
      const moving = (x: { j: number; a: SpecAction } | null) => (x && MOVE_TYPES.has(x.a.type) && x.a.to ? { j: x.j, to: landmarkPoint(x.a.to) } : null);
      const drib = tNext && tNext.a.type === "dribble" && tNext.a.to ? { j: tNext.j, to: landmarkPoint(tNext.a.to), id: tNext.a.to } : null;
      let spot: Point;
      let who: { at: Point; name: string };
      let usePhase: number | null = null;
      let text: string;

      if (kind === "on_ball" || kind === "reject") {
        who = defenderOf(t, posEnd[t], true);
        const used = drib && drib.j <= i + 2 && still(drib.j) ? drib : null;
        if (!tHasBall) {
          issues.push(`${tag}: screen_kind ${kind} is a ball screen, but player ${t} does not have the ball${endBall ? ` (player ${endBall} does)` : ""}. Target the ball handler, or use off_ball / back for a player without the ball.`);
        } else if (!used) {
          issues.push(
            kind === "on_ball"
              ? `${tag}: player ${s} sets a ball screen for player ${t}, but player ${t} never dribbles off it${drib && !still(drib.j) ? ` before player ${s} leaves` : ""}. A ball screen is only real when the handler DRIBBLES past it in the next step (a pass is not a dribble) while the screener stands still. Either add that dribble, or, if player ${t} stays and passes, change screen_kind to slip (player ${s} only shows the screen and cuts to the rim next step) or ghost (pops out).`
              : `${tag}: a rejected screen needs player ${t} to dribble away from it in the next step.`,
          );
        }
        spot = hipSpot({ handler: posEnd[t], defender: who.at, toward: used?.to ?? null, from: start[s], gap: SCREEN_CONTACT_FT, opposite: kind === "reject" });
        if (used) {
          usePhase = used.j;
          if (kind === "reject" && !(lateralFt(posEnd[t], who.at, used.to) * lateralFt(posEnd[t], who.at, spot) < 0 && Math.abs(lateralFt(posEnd[t], who.at, used.to)) >= 3))
            issues.push(`${tag}: to reject the screen, player ${t} must dribble clearly to the other side of the defender (not ${used.id}).`);
        }
        text = kind === "on_ball"
          ? `${s} sets a ball screen on ${who.name}, on the side ${t} attacks`
          : `${s} sets a ball screen on ${who.name} that ${t} will reject`;
      } else if (kind === "slip" || kind === "ghost") {
        who = defenderOf(t, posEnd[t], tHasBall);
        const go = moving(sNext);
        const fine = go && go.j === i + 1 && (kind === "slip" ? atRim(go.to) : shotZoneAt(go.to).endsWith("3"));
        if (!fine)
          issues.push(
            kind === "slip"
              ? `${tag}: player ${s} slips the screen, so in the very next step player ${s} must cut to the rim (rim, mid_lane or a dunker spot) before making contact.`
              : `${tag}: player ${s} ghosts the screen, so in the very next step player ${s} must move out behind the arc (top, a slot, a wing or a corner).`,
          );
        spot = tHasBall
          ? hipSpot({ handler: posEnd[t], defender: who.at, toward: drib?.to ?? null, from: start[s], gap: SLIP_SHOW_FT })
          : laneSpot({ defender: who.at, dest: moving(tNext)?.to ?? null, from: start[s], gap: SLIP_SHOW_FT });
        text = `${s} shows a screen on ${who.name} without setting it`;
      } else {
        const cut = moving(tNext);
        const used = cut && cut.j <= i + 2 && still(cut.j) ? cut : null;
        who = defenderOf(t, used ? { x: (posEnd[t].x + used.to.x) / 2, y: (posEnd[t].y + used.to.y) / 2 } : posEnd[t], false);
        if (tHasBall) {
          issues.push(`${tag}: screen_kind ${kind} is for a player WITHOUT the ball, but player ${t} has it. Use on_ball (and have player ${t} dribble off it) or slip.`);
        } else if (!used) {
          issues.push(`${tag}: player ${s} screens for player ${t}, but player ${t} does not use it. In the next step player ${t} must cut, curl or move past the screen${kind === "back" ? " to the rim" : " toward the shot or the basket"} while player ${s} stands still; otherwise remove the screen.`);
        } else if (kind === "back" && !atRim(used.to)) {
          issues.push(`${tag}: a back screen sends the cutter to the basket: player ${t} must cut to rim, mid_lane or a dunker spot next. For a cut away from the basket use screen_kind off_ball.`);
        }
        if (used) usePhase = used.j;
        const stacked = setScreens.filter((x) => x.target === t && x.usePhase !== null && x.usePhase === usePhase && (x.kind === "off_ball" || x.kind === "back")).length;
        spot = laneSpot({ defender: who.at, dest: used?.to ?? null, from: start[s], gap: SCREEN_CONTACT_FT + STAGGER_STEP_FT * stacked, cutter: posEnd[t] });
        text = kind === "back"
          ? `${s} back-screens ${who.name} on the basket side to free ${t}`
          : `${s} screens ${who.name} in the path of ${t}'s cut`;
      }

      if (feetBetween(spot, start[s]) < MIN_MOVE_FT) {
        issues.push(`${tag}: player ${s} is already standing where that screen is set. Start player ${s} somewhere else or remove the screen.`);
        return;
      }
      const shown = kind === "slip" || kind === "ghost";
      dest.set(s, {
        points: shown ? [{ ...start[s] }, spot] : screenPath(start[s], spot, who.at),
        end: spot,
        spot: null,
        type: shown ? "cut" : "screen",
        target: t,
        kind,
        text,
      });
      posEnd[s] = spot;
      setScreens.push({ phase: i, screener: s, target: t, kind, spot, defender: who.at, usePhase });
      follow(s);
    };
    // Ball screens first, then screens for players who are not themselves still arriving to screen.
    const order = (a: SpecAction) => (a.screen_kind && BALL_SCREEN_KINDS.has(a.screen_kind) ? 0 : a.target && screeners.has(a.target) ? 1 : 2);
    const ballFirst = pending.filter((a) => order(a) === 0);
    const rest = pending.filter((a) => order(a) !== 0);
    for (const a of ballFirst) place(a);
    const placed = new Set(ballFirst.map((a) => a.player));
    for (const a of [...rest.filter((x) => !x.target || !screeners.has(x.target) || placed.has(x.target)), ...rest.filter((x) => !!x.target && screeners.has(x.target) && !placed.has(x.target))]) place(a);

    for (const p of PLAYER_IDS) {
      const d = dest.get(p);
      if (!d) continue;
      add({ type: d.type, points: d.points.map((q) => ({ ...q })), actor: tokenId(p) });
      events.push({ phase: seq, type: d.kind ? "screen" : (d.type as SpecAction["type"]), kind: d.kind, player: p, target: d.target, end: d.end, ballOwnerAtStart: d.kind && strict ? endBall : startBall });
      const where = d.spot ? landmarkLabel(d.spot) : d.target ? `player ${d.target}` : "the ball";
      moves.push(
        d.text ??
          (d.type === "screen"
            ? d.target ? `${p} screens for ${d.target}${d.spot ? ` at the ${where}` : ""}` : `${p} sets a screen at the ${where}`
            : d.type === "dribble" ? `${p} dribbles to the ${where}`
            : d.type === "curl" ? `${p} curls to the ${where}`
            : d.auto ? `${p} comes to the ball`
            : `${p} ${d.type === "cut" ? "cuts" : "moves"} to the ${where}`),
      );
      pos[p] = { ...d.end };
      at[p] = d.spot;
    }
    if (transfer) {
      const end = { ...pos[transfer.to] };
      add(
        transfer.type === "pass"
          ? { type: "pass", points: [{ ...start[transfer.from] }, end], actor: tokenId(transfer.from), target: tokenId(transfer.to), transfersBall: true, passTo: "receiver" }
          : { type: "handoff", points: [{ ...start[transfer.from] }, end], actor: tokenId(transfer.from), target: tokenId(transfer.to), transfersBall: true },
      );
      events.push({ phase: seq, type: transfer.type, kind: null, player: transfer.from, target: transfer.to, end, ballOwnerAtStart: startBall });
      moves.push(`${transfer.from} ${transfer.type === "pass" ? "passes" : "hands off"} to ${transfer.to}`);
      ball = transfer.to;
    }
    if (shot && b) {
      add({ type: "shot", points: [{ ...start[b.player] }, { ...RIM_POINT }], actor: tokenId(b.player) });
      events.push({ phase: seq, type: "shot", kind: null, player: b.player, target: null, end: null, ballOwnerAtStart: startBall });
      moves.push(`${b.player} shoots from the ${whereLabel(start[b.player], at[b.player])}`);
      shooter = b.player;
      ball = null;
    }
    moves.push(...defNotes);

    for (let x = 0; x < PLAYER_IDS.length; x++)
      for (let y = x + 1; y < PLAYER_IDS.length; y++) {
        const p = PLAYER_IDS[x]!;
        const q = PLAYER_IDS[y]!;
        if (feetBetween(pos[p], pos[q]) < MIN_GAP_FT)
          issues.push(`${tag}: players ${p} and ${q} finish on top of each other${at[p] ? ` at ${at[p]}` : ""}. Send one of them to a different landmark or move the other away in the same step.`);
      }

    snaps.push({ pos: { ...pos }, ball });
    steps.push({ seq, cue: phase.cue.trim(), moves });
  });

  const needsShot = spec.category === "Offense" || spec.category === "BLOB" || spec.category === "SLOB";
  const shotBy = shooter as PlayerId | null;
  const shotZone = shotBy ? shotZoneAt(pos[shotBy]) : null;
  if (needsShot && !shotBy) issues.push("The play must end with a shot action by the player who has the ball in the final step.");
  if (shotBy && shotZone && spec.intended_shot !== "none" && ZONE_TO_SPEC[shotZone] !== spec.intended_shot)
    issues.push(`intended_shot is ${spec.intended_shot}, but player ${shotBy} shoots from the ${ZONE_LABEL[shotZone]} zone${at[shotBy] ? ` (${at[shotBy]})` : ""}. Get the ball to a player standing at a matching landmark, then shoot.`);

  const termIds = [...new Set([...(opts.requiredTermIds ?? []), ...spec.terms])].filter((id) => !!glossaryTerm(id));
  issues.push(...termIssues(termIds, spec, startSpot, snaps, events, shotZone, strict));
  if (opts.constraints) issues.push(...constraintIssues(opts.constraints, snaps, events, shotBy));

  // Defenders on the diagram: every zone defender (they hold their spots); with man defense all five, each
  // following their own player; with no defense named, only the defenders a screen is set on.
  let defenseTokens: PlayToken[];
  let defenseNote: string | undefined;
  if (!strict) {
    defenseTokens = legacyDefenseTokens(spec.defense, startPosAll);
  } else if (zone) {
    defenseTokens = zone.map((z, k) => ({ id: `d${k + 1}`, label: String(k + 1), x: z.x, y: z.y, ball: false, team: "defense" as const }));
    defenseNote = "Zone defenders hold their spots. Each screen is set on the zone defender in the way of that cut or drive.";
  } else {
    const shown = PLAYER_IDS.filter((p) => spec.defense === "man" || shownDef.has(p));
    defenseTokens = shown.map((p) => ({ id: `d${p}`, label: p, x: defStart[p].x, y: defStart[p].y, ball: false, team: "defense" as const }));
    for (const m of defMoves)
      if (shown.includes(m.p)) actions.push({ id: `ai-${pad(m.seq)}-x${m.p}`, seq: m.seq, type: "move", points: [m.from, m.to], actor: `d${m.p}` });
    actions.sort((a, b) => a.seq - b.seq);
    if (shown.length)
      defenseNote =
        spec.defense === "man"
          ? "Defenders are assumed man-to-man: each stays between their player and the basket and is held up for one step when screened. Help rotations are not drawn."
          : `${shown.map((p) => `X${p}`).join(" and ")} ${shown.length > 1 ? "are assumed man-to-man defenders" : "is an assumed man-to-man defender"}, drawn only because a screen is set on them. They stay between their player and the basket and are held up for one step when screened; the other defenders and help rotations are not drawn.`;
  }

  const allTokens = [...tokens, ...defenseTokens];
  const note = steps.map((s) => `${s.seq}. ${s.cue}`).join("\n");
  const frame: PlayFrame = { id: `${opts.id}-f0`, play_id: opts.id, idx: 0, tokens: allTokens, actions, note };

  if (!issues.length) issues.push(...engineIssues(frame, spec.phases.length, !!shotBy));
  if (issues.length) return { ok: false, issues: [...new Set(issues)].slice(0, 10) };

  return {
    ok: true,
    draft: {
      id: opts.id,
      glossaryVersion: GLOSSARY_VERSION,
      name: spec.name.trim(),
      category: spec.category,
      attack_basket: opts.attackBasket ?? "right",
      interpretation: spec.interpretation.trim(),
      spec,
      frame: { tokens: allTokens, actions, note },
      steps,
      index: buildIndex(termIds, spec, events, shotZone),
      terms: termIds.map((id) => ({ id, name: glossaryTerm(id)!.name })),
      shot: shotBy && shotZone
        ? { zone: shotZone, label: ZONE_LABEL[shotZone], player: shotBy, spot: whereLabel(pos[shotBy], at[shotBy]) }
        : null,
      ...(defenseNote ? { defenseNote } : {}),
    },
  };
}

/** Run the compiled frame through the real play engine and report anything it would play differently. */
export function engineIssues(frame: PlayFrame, phases: number, endsWithShot: boolean): string[] {
  const out: string[] = [];
  const offense = frame.tokens.filter((t) => (t.team ?? "offense") === "offense");
  if (offense.length !== 5 || new Set(offense.map((t) => t.id)).size !== 5) out.push("The play must have exactly five offensive players.");
  if (frame.tokens.filter((t) => t.ball).length !== 1) out.push("Exactly one player starts with the ball.");
  const ids = new Set(frame.tokens.map((t) => t.id));
  for (const a of frame.actions) {
    if (!a.actor || !ids.has(a.actor)) out.push(`Action ${a.id} has no valid player.`);
    if (a.target && !ids.has(a.target)) out.push(`Action ${a.id} targets an unknown player.`);
    if (a.points.length < 2) out.push(`Action ${a.id} has no path.`);
    for (const p of a.points)
      if (!(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) out.push(`Action ${a.id} leaves the court.`);
  }
  for (const t of frame.tokens)
    if (!(t.x >= 0 && t.x <= 1 && t.y >= 0 && t.y <= 1)) out.push(`Player ${t.label} starts off the court.`);
  if (out.length) return out;

  const steps = buildSteps(frame);
  if (steps.length !== phases) out.push("Every step needs at least one real action.");
  for (const step of steps) {
    for (const a of step.actions) {
      const actor = step.startTokens.find((t) => t.id === a.actorId);
      const first = a.points[0];
      if (!actor || !first || Math.hypot(actor.x - first.x, actor.y - first.y) > 1e-6)
        out.push(`Step ${step.seq}: an action does not start where its player is standing.`);
      if ((a.type === "pass" || a.type === "handoff" || a.type === "shot") && a.actorId !== step.startBall)
        out.push(`Step ${step.seq}: the ball is used by a player who does not have it.`);
    }
  }
  if (findChainConflicts(frame).length) out.push("Two ball actions in one step depend on each other.");
  for (const w of findPassWarnings(frame)) out.push(w.message);
  if (endsWithShot && steps.at(-1)?.endBall !== null) out.push("The final shot is not taken by the player with the ball.");
  return out;
}

/** Same-basket mirror of a play description: the offense's left and right swap. */
export function mirrorSpec(spec: PlaySpec): PlaySpec {
  // Wording follows the geometry: "right corner" in a cue becomes "left corner".
  const words = (text: string) =>
    text.replace(/\b(left|right)\b/gi, (w) => {
      const other = w.toLowerCase() === "left" ? "right" : "left";
      return w[0] === w[0]!.toUpperCase() ? other[0]!.toUpperCase() + other.slice(1) : other;
    });
  return {
    ...spec,
    name: words(spec.name),
    interpretation: words(spec.interpretation),
    start: spec.start.map((s) => ({ ...s, spot: mirrorLandmark(s.spot) })),
    phases: spec.phases.map((ph) => ({
      cue: words(ph.cue),
      actions: ph.actions.map((a) => ({ ...a, to: a.to ? mirrorLandmark(a.to) : null })),
    })),
  };
}

/** A small, model-safe summary of a draft (no geometry). */
export function draftSummary(draft: AiPlayDraft) {
  return {
    status: "draft_shown_to_coach_not_saved" as const,
    name: draft.name,
    category: draft.category,
    interpretation: draft.interpretation,
    steps: draft.steps.map((s) => `${s.seq}. ${s.cue} (${s.moves.join("; ")})`),
    shot: draft.shot ? `${draft.shot.label} by player ${draft.shot.player}` : null,
  };
}
