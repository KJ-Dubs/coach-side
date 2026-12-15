import { describe, expect, it } from "vitest";
import { distanceFt, isThree } from "@/lib/court";
import { buildSteps, findPassWarnings, sampleStep } from "@/lib/playAnimation";
import { autoPlayZoom, playCamera } from "@/lib/playCamera";
import { suggestFromFrames } from "@/lib/playIndex";
import { mirrorPlayFrames } from "@/lib/playmakerShortcuts";
import { buildSequentialSteps } from "@/lib/playSequence";
import type { PlayFrame } from "@/lib/types";
import { compilePlaySpec, engineIssues, mirrorSpec, tokenId, type AiPlayDraft } from "./compile";
import {
  BLOB_VS_23,
  FIVE_OUT_HORNS_CORNER_3,
  SPAIN_CLASSIC,
  SPAIN_SLIP_LEFT_WING,
  SPAIN_UNUSED_SCREEN,
  STAGGER_WING_3,
  handoff,
  legacyScreen,
  move,
  pass,
  screen,
  shot,
} from "./fixtures.test-helper";
import { DEF_GAP_BALL_FT, SCREEN_CONTACT_FT, SLIP_SHOW_FT, STAGGER_STEP_FT, assumedDefender } from "./screens";
import { LANDMARK_IDS, LANDMARKS, RIM_POINT, feetBetween, landmarkPoint, mirrorLandmark, shotZoneAt, type Point } from "./landmarks";
import type { PlaySpec } from "./spec";

const compile = (spec: PlaySpec, required?: string[]) =>
  compilePlaySpec(spec, { id: "00000000-0000-4000-8000-000000000001", ...(required ? { requiredTermIds: required } : {}) });
const ok = (spec: PlaySpec, required?: string[]): AiPlayDraft => {
  const r = compile(spec, required);
  if (!r.ok) throw new Error(r.issues.join(" | "));
  return r.draft;
};
const issues = (spec: PlaySpec, required?: string[]) => {
  const r = compile(spec, required);
  return r.ok ? [] : r.issues;
};
const frameOf = (d: AiPlayDraft): PlayFrame => ({ id: "f", play_id: d.id, idx: 0, ...d.frame });
const edit = (spec: PlaySpec, fn: (s: PlaySpec) => void): PlaySpec => {
  const copy = structuredClone(spec);
  fn(copy);
  return copy;
};

describe("court landmarks", () => {
  it("derive from the shared court geometry and stay on the floor", () => {
    for (const id of LANDMARK_IDS) {
      const p = landmarkPoint(id);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
    expect(shotZoneAt(landmarkPoint("left_corner"))).toBe("corner3");
    expect(shotZoneAt(landmarkPoint("right_corner"))).toBe("corner3");
    expect(shotZoneAt(landmarkPoint("left_wing"))).toBe("wing3");
    expect(shotZoneAt(landmarkPoint("right_wing"))).toBe("wing3");
    expect(shotZoneAt(landmarkPoint("top"))).toBe("top3");
    expect(shotZoneAt(landmarkPoint("rim"))).toBe("rim");
    expect(shotZoneAt(landmarkPoint("left_elbow"))).not.toMatch(/3$/);
  });
  it("puts every perimeter spot behind the high-school arc and every other half-court spot inside it", () => {
    for (const id of LANDMARK_IDS) {
      const p = landmarkPoint(id);
      const three = isThree((1 - p.x) * 2, p.y);
      if (LANDMARKS[id].area === "perimeter") expect(three, id).toBe(true);
      if (["elbow", "post", "paint", "midrange"].includes(LANDMARKS[id].area)) expect(three, id).toBe(false);
    }
    // Corner three is a legal high-school three: beyond 19.75 ft.
    const c = landmarkPoint("right_corner");
    expect(distanceFt((1 - c.x) * 2, c.y)).toBeGreaterThan(19.75);
  });
  it("mirrors left and right about the middle of the floor", () => {
    for (const id of LANDMARK_IDS) {
      const m = mirrorLandmark(id);
      const a = landmarkPoint(id);
      const b = landmarkPoint(m);
      if (m === id) continue;
      expect(b.x).toBeCloseTo(a.x, 3);
      expect(b.y).toBeCloseTo(1 - a.y, 3);
    }
    expect(mirrorLandmark("top")).toBe("top");
  });
  it("keeps distinct landmarks far enough apart to stand on", () => {
    for (const a of LANDMARK_IDS)
      for (const b of LANDMARK_IDS)
        if (a < b) expect(feetBetween(landmarkPoint(a), landmarkPoint(b)), `${a}/${b}`).toBeGreaterThan(3);
  });
});

describe("5-out into horns action for a corner three (acceptance prompt)", () => {
  const draft = ok(FIVE_OUT_HORNS_CORNER_3);
  const frame = frameOf(draft);
  const steps = buildSteps(frame);

  it("starts five-wide with one ball at the top", () => {
    const offense = draft.frame.tokens.filter((t) => t.team === "offense");
    expect(offense.map((t) => t.id)).toEqual(["o1", "o2", "o3", "o4", "o5"]);
    expect(offense.map((t) => t.label)).toEqual(["1", "2", "3", "4", "5"]);
    expect(offense.filter((t) => t.ball).map((t) => t.id)).toEqual(["o1"]);
    for (const t of offense) expect(shotZoneAt(t)).toMatch(/3$/);
    expect(feetBetween(offense[0]!, landmarkPoint("top"))).toBeLessThan(0.1);
  });

  it("fills both elbows in one timed step while the corners stay put", () => {
    const after = steps[0]!.endTokens;
    const at = (id: string) => after.find((t) => t.id === id)!;
    expect(feetBetween(at("o2"), landmarkPoint("right_elbow"))).toBeLessThan(0.1);
    expect(feetBetween(at("o3"), landmarkPoint("left_elbow"))).toBeLessThan(0.1);
    expect(feetBetween(at("o4"), landmarkPoint("right_corner"))).toBeLessThan(0.1);
    expect(feetBetween(at("o5"), landmarkPoint("left_corner"))).toBeLessThan(0.1);
    expect(steps[0]!.endBall).toBe("o1");
  });

  it("runs a ball screen, a roll, a kick-out and a corner three by the player who caught it", () => {
    expect(steps).toHaveLength(5);
    const screenAction = steps[1]!.actions.find((a) => a.type === "screen")!;
    expect(screenAction.actorId).toBe("o2");
    const handler = steps[1]!.startTokens.find((t) => t.id === "o1")!;
    expect(feetBetween(screenAction.points.at(-1)!, handler)).toBeGreaterThan(4.5);
    expect(feetBetween(screenAction.points.at(-1)!, handler)).toBeLessThan(7);
    expect(steps[2]!.actions.map((a) => a.type).sort()).toEqual(["cut", "dribble", "move"]);
    const kick = steps[3]!.actions[0]!;
    expect(kick).toMatchObject({ type: "pass", actorId: "o1", targetId: "o4", passTo: "receiver", transfersBall: true });
    expect(steps[3]!.endBall).toBe("o4");
    const shotAction = steps[4]!.actions[0]!;
    expect(shotAction).toMatchObject({ type: "shot", actorId: "o4" });
    expect(steps[4]!.startBall).toBe("o4");
    expect(steps[4]!.endBall).toBeNull();
    const shooter = steps[4]!.startTokens.find((t) => t.id === "o4")!;
    expect(shotZoneAt(shooter)).toBe("corner3");
    expect(isThree((1 - shooter.x) * 2, shooter.y)).toBe(true);
    expect(draft.shot).toMatchObject({ zone: "corner3", player: "4" });
  });

  it("plays back deterministically with no teleporting, and every path starts at its player", () => {
    expect(buildSteps(frame)).toEqual(steps);
    steps.forEach((step, i) => {
      if (i > 0) expect(step.startTokens).toEqual(steps[i - 1]!.endTokens);
      for (const a of step.actions) {
        const actor = step.startTokens.find((t) => t.id === a.actorId)!;
        expect(a.points[0]!.x).toBeCloseTo(actor.x, 6);
        expect(a.points[0]!.y).toBeCloseTo(actor.y, 6);
      }
      // Sample the animation: each frame moves a player only a little.
      let prev = sampleStep(step, "do", 0).tokens;
      for (let k = 1; k <= 20; k++) {
        const now = sampleStep(step, "do", k / 20).tokens;
        now.forEach((t, j) => expect(feetBetween(t, prev[j]!)).toBeLessThan(8));
        prev = now;
      }
      expect(sampleStep(step, "do", 1).tokens.map((t) => [t.x, t.y])).toEqual(step.endTokens.map((t) => [t.x, t.y]));
    });
    expect(findPassWarnings(frame)).toEqual([]);
    expect(engineIssues(frame, 5, true)).toEqual([]);
  });

  it("keeps one ball action per step and unique ids", () => {
    const ids = draft.frame.actions.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const step of steps)
      expect(step.actions.filter((a) => ["pass", "handoff", "shot"].includes(a.type)).length).toBeLessThanOrEqual(1);
  });

  it("carries step labels with coaching cues and files under the right index answers", () => {
    expect(draft.steps.map((s) => s.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(draft.steps.every((s) => s.cue.length > 0 && s.moves.length > 0)).toBe(true);
    expect(draft.frame.note.split("\n")).toHaveLength(5);
    expect(buildSequentialSteps(frame).map((s) => s.label)).toEqual(["1", "2", "3", "4", "5"]);
    expect(draft.category).toBe("Offense");
    expect(draft.index.concepts).toEqual(expect.arrayContaining(["5 Out", "Set"]));
    expect(draft.index.outcomes).toEqual(["3-point look"]);
    expect(draft.index.primary_actions).toEqual(expect.arrayContaining(["Ball screen", "Dribble drive"]));
    expect(draft.index.tags).toEqual(expect.arrayContaining(["5-out", "horns action", "corner 3"]));
    expect(draft.terms.map((t) => t.id)).toEqual(["five_out", "horns_action", "corner_3"]);
  });

  it("is the same play in the existing presenter, camera and index helpers when it attacks left", () => {
    const left = compilePlaySpec(FIVE_OUT_HORNS_CORNER_3, { id: "x", attackBasket: "left" });
    if (!left.ok) throw new Error("left");
    expect(left.draft.attack_basket).toBe("left");
    // Saved geometry is logical right-attack; the attack basket only flips the display.
    expect(left.draft.frame).toEqual(draft.frame);
    expect(autoPlayZoom([frame], false)).toBe("right");
    expect(autoPlayZoom([frame], true)).toBe("left");
    expect(playCamera([frame], true, null)).toBe("left");
    expect(suggestFromFrames([frame], "left").outcomes).toEqual(suggestFromFrames([frame], "right").outcomes);
  });

  it("mirrors to the other side and still ends in a corner three", () => {
    const mirrored = ok(mirrorSpec(FIVE_OUT_HORNS_CORNER_3));
    expect(mirrored.steps[1]!.cue).toBe("Left elbow steps up into a ball screen");
    expect(mirrored.shot).toMatchObject({ zone: "corner3", player: "4" });
    const shooter = buildSteps(frameOf(mirrored)).at(-1)!.startTokens.find((t) => t.id === "o4")!;
    expect(feetBetween(shooter, landmarkPoint("left_corner"))).toBeLessThan(0.1);
    // The semantic mirror equals the editor's own geometric mirror.
    const geometric = mirrorPlayFrames([frame])[0]!;
    mirrored.frame.actions.forEach((a, i) =>
      a.points.forEach((p, j) => {
        expect(p.x).toBeCloseTo(geometric.actions[i]!.points[j]!.x, 3);
        expect(p.y).toBeCloseTo(geometric.actions[i]!.points[j]!.y, 3);
      }),
    );
  });
});

describe("other plays are not special-cased", () => {
  it("compiles a box BLOB against a 2-3 zone with five still defenders", () => {
    const d = ok(BLOB_VS_23);
    expect(d.category).toBe("BLOB");
    const defense = d.frame.tokens.filter((t) => t.team === "defense");
    expect(defense).toHaveLength(5);
    expect(d.frame.tokens.filter((t) => t.ball)).toHaveLength(1);
    expect(d.frame.tokens.find((t) => t.ball)!.id).toBe(tokenId("1"));
    expect(d.index.concepts).toContain("BLOB");
    expect(d.index.defenses).toContain("2-3 zone");
    expect(d.shot?.zone).toBe("corner3");
    expect(d.frame.actions.every((a) => a.actor?.startsWith("o"))).toBe(true);
    expect(engineIssues(frameOf(d), 4, true)).toEqual([]);
  });
  it("compiles a stagger for a wing three", () => {
    const d = ok(STAGGER_WING_3);
    expect(d.shot?.zone).toBe("wing3");
    expect(d.index.primary_actions).toContain("Stagger");
    expect(d.frame.actions.filter((a) => a.type === "screen")).toHaveLength(2);
    expect(d.frame.actions.find((a) => a.type === "curl")!.points).toHaveLength(3);
  });
  it("draws a dribble handoff with the receiver coming to the ball", () => {
    const spec = edit(STAGGER_WING_3, (s) => {
      s.terms = ["dho"];
      s.start = [
        { player: "1", spot: "top" }, { player: "2", spot: "left_wing" }, { player: "3", spot: "right_wing" },
        { player: "4", spot: "left_corner" }, { player: "5", spot: "right_corner" },
      ];
      s.phases = [
        { cue: "Dribble at the wing", actions: [move("dribble", "1", "left_slot")] },
        { cue: "Hand it off", actions: [handoff("1", "2")] },
        { cue: "Turn the corner", actions: [move("dribble", "2", "top"), move("cut", "1", "left_wing")] },
        { cue: "Shoot", actions: [shot("2")] },
      ];
      s.intended_shot = "top3";
    });
    const d = ok(spec);
    const steps = buildSteps(frameOf(d));
    expect(steps[1]!.actions.map((a) => a.type).sort()).toEqual(["cut", "handoff"]);
    expect(steps[1]!.endBall).toBe("o2");
    const receiver = steps[1]!.endTokens.find((t) => t.id === "o2")!;
    const handler = steps[1]!.endTokens.find((t) => t.id === "o1")!;
    expect(feetBetween(receiver, handler)).toBeCloseTo(3.5, 0);
  });
});

describe("validation messages for the correction retry", () => {
  const S = FIVE_OUT_HORNS_CORNER_3;
  it("rejects a 5-out that starts in horns", () => {
    const bad = edit(S, (s) => {
      s.start[1]!.spot = "right_elbow";
      s.start[2]!.spot = "left_elbow";
      s.phases.shift();
    });
    expect(issues(bad).join(" ")).toMatch(/5-out is the STARTING spacing/);
  });
  it("rejects settling for a wing three when a corner three was asked for", () => {
    const bad = edit(S, (s) => {
      s.phases[3] = { cue: "x", actions: [shot("1")] };
      s.phases.pop();
      s.intended_shot = "wing3";
    });
    expect(issues(bad, ["corner_3"]).join(" ")).toMatch(/asked for a Corner 3 shot/);
  });
  it("rejects horns action without both elbows filled", () => {
    const bad = edit(S, (s) => {
      s.phases[0] = { cue: "x", actions: [move("cut", "2", "right_elbow")] };
    });
    expect(issues(bad).join(" ")).toMatch(/Horns action needs both elbows filled/);
  });
  it("uses required terms from the coach's wording even when the model omits them", () => {
    const bad = edit(S, (s) => {
      s.terms = [];
      s.start[1]!.spot = "right_block";
      s.phases[0] = { cue: "x", actions: [move("cut", "2", "right_elbow"), move("cut", "3", "left_elbow")] };
    });
    expect(issues(bad)).toEqual([]);
    expect(issues(bad, ["five_out"]).join(" ")).toMatch(/5-out/);
  });
  it("rejects a shot by a player without the ball and a catch-and-shoot in one step", () => {
    expect(issues(edit(S, (s) => { s.phases[4] = { cue: "x", actions: [shot("5")] }; })).join(" ")).toMatch(/cannot shoot/);
    const same = edit(S, (s) => { s.phases[3] = { cue: "x", actions: [pass("1", "4"), shot("4")] }; s.phases.pop(); });
    expect(issues(same).join(" ")).toMatch(/only one pass, handoff or shot/);
  });
  it("rejects moving with the ball without dribbling, dribbling without it, and invisible moves", () => {
    expect(issues(edit(S, (s) => { s.phases[2]!.actions[0] = move("cut", "1", "right_wing"); })).join(" ")).toMatch(/has the ball, so use dribble/);
    expect(issues(edit(S, (s) => { s.phases[0]!.actions.push(move("dribble", "4", "right_wing")); })).join(" ")).toMatch(/does not have the ball/);
    expect(issues(edit(S, (s) => { s.phases[0]!.actions.push(move("move", "4", "right_corner")); })).join(" ")).toMatch(/already at right_corner/);
  });
  it("rejects two players on one spot, duplicate players and actions after the shot", () => {
    expect(issues(edit(S, (s) => { s.phases[0]!.actions.push(move("cut", "5", "left_elbow")); })).join(" ")).toMatch(/finish on top of each other/);
    expect(issues(edit(S, (s) => { s.start[4]!.player = "4"; })).join(" ")).toMatch(/listed twice|no start spot/);
    expect(issues(edit(S, (s) => { s.start[4]!.spot = "right_corner"; })).join(" ")).toMatch(/start on the same spot/);
    expect(issues(edit(S, (s) => { s.phases.push({ cue: "x", actions: [move("cut", "5", "rim")] }); })).join(" ")).toMatch(/shot must be the last step|after the shot/);
    expect(issues(edit(S, (s) => { s.phases[0]!.actions.push(move("cut", "2", "rim")); })).join(" ")).toMatch(/two actions/);
  });
  it("requires an offense play to end with a shot and named actions to be drawn", () => {
    expect(issues(edit(S, (s) => { s.phases.pop(); })).join(" ")).toMatch(/must end with a shot/);
    expect(issues(S, ["dho"]).join(" ")).toMatch(/dribble handoff is required/);
    expect(issues(STAGGER_WING_3, ["zone_2_3"]).join(" ")).toMatch(/set defense to "2-3"/);
    expect(issues(S, ["blob"]).join(" ")).toMatch(/BLOB uses category BLOB/);
    expect(issues(edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "3", "off_ball")] }; }), ["pick_and_roll"]).join(" ")).toMatch(/ball screen is required/);
  });
});

/* ------------------------------------------------------------------ */
/* Screens: set on a defender, for a route, and actually used          */
/* ------------------------------------------------------------------ */

const KORY: Omit<Parameters<typeof compilePlaySpec>[1], "id"> = { requireScreenIntent: true, requiredTermIds: ["spain_pnr", "slip", "layup"], constraints: { shooter: "5", spot: "left_wing" } };
const run = (spec: PlaySpec, opts: Omit<Parameters<typeof compilePlaySpec>[1], "id"> = { requireScreenIntent: true }) =>
  compilePlaySpec(spec, { id: "00000000-0000-4000-8000-000000000002", ...opts });
const good = (spec: PlaySpec, opts?: Omit<Parameters<typeof compilePlaySpec>[1], "id">): AiPlayDraft => {
  const r = run(spec, opts);
  if (!r.ok) throw new Error(r.issues.join(" | "));
  return r.draft;
};
const bad = (spec: PlaySpec, opts?: Omit<Parameters<typeof compilePlaySpec>[1], "id">) => {
  const r = run(spec, opts);
  return r.ok ? "" : r.issues.join(" | ");
};
/** Token positions when step `seq` ends, by token id, from the real engine. */
const endOf = (d: AiPlayDraft, seq: number) => Object.fromEntries(buildSteps(frameOf(d))[seq - 1]!.endTokens.map((t) => [t.id, { x: t.x, y: t.y }])) as Record<string, Point>;
const startOf = (d: AiPlayDraft) => Object.fromEntries(d.frame.tokens.map((t) => [t.id, { x: t.x, y: t.y }])) as Record<string, Point>;
const act = (d: AiPlayDraft, seq: number, actor: string) => d.frame.actions.find((a) => a.seq === seq && a.actor === actor)!;
/** Closest a drawn route comes to a body (feet), sampling each segment. */
const clearance = (points: Point[], body: Point) => {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++)
    for (let k = 0; k <= 20; k++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      best = Math.min(best, feetBetween({ x: a.x + ((b.x - a.x) * k) / 20, y: a.y + ((b.y - a.y) * k) / 20 }, body));
    }
  return best;
};
/** True when `p` sits on the straight line from `from` toward `to`, `dist` feet out. */
const onLine = (p: Point, from: Point, to: Point, dist: number) =>
  Math.abs(feetBetween(p, from) - dist) < 0.15 && Math.abs(feetBetween(from, p) + feetBetween(p, to) - feetBetween(from, to)) < 0.15;

describe("Coach Kory's prompt: Spain action on the left wing, slip layup for the 5", () => {
  it("rejects what was drawn before: a ball screen the passer never dribbles off, with no back screen", () => {
    const msg = bad(SPAIN_UNUSED_SCREEN, KORY);
    expect(msg).toMatch(/player 5 sets a ball screen for player 1, but player 1 never dribbles off it/);
    expect(msg).toMatch(/a pass is not a dribble/);
    expect(msg).toMatch(/change screen_kind to slip/);
    expect(msg).toMatch(/Spain needs BOTH parts/);
    expect(msg).toMatch(/asked for a slip/);
    // New model output may not leave a screen's purpose unsaid.
    const unsaid = edit(SPAIN_UNUSED_SCREEN, (s) => { s.phases[0]!.actions[0] = legacyScreen("5", "1"); });
    expect(bad(unsaid, KORY)).toMatch(/needs screen_kind/);
  });

  const d = good(SPAIN_SLIP_LEFT_WING, KORY);
  const s0 = startOf(d);
  const e1 = endOf(d, 1);

  it("starts with the ball on the left wing and shows only the two defenders that matter", () => {
    expect(feetBetween(s0["o1"]!, landmarkPoint("left_wing"))).toBeLessThan(0.1);
    expect(d.frame.tokens.find((t) => t.ball)!.id).toBe("o1");
    expect(d.frame.tokens.filter((t) => t.team === "defense").map((t) => t.id)).toEqual(["d1", "d5"]);
    // X1 guards the ball: between 1 and the rim, one marker width off.
    expect(onLine(s0["d1"]!, s0["o1"]!, RIM_POINT, DEF_GAP_BALL_FT)).toBe(true);
    expect(d.defenseNote).toMatch(/X1 and X5 are assumed man-to-man defenders/);
  });

  it("has 5 show the screen on X1's middle-side hip without setting it, then slip", () => {
    const show = act(d, 1, "o5");
    // No screen bar: a slip never sets the screen.
    expect(show.type).toBe("cut");
    const spot = show.points.at(-1)!;
    expect(feetBetween(spot, e1["d1"]!)).toBeCloseTo(SLIP_SHOW_FT, 1);
    // Beside the defender (level with him), on the side toward the middle of the floor, not behind 1 or toward the sideline.
    expect(spot.y).toBeGreaterThan(e1["d1"]!.y);
    expect(Math.abs(feetBetween(spot, RIM_POINT) - feetBetween(e1["d1"]!, RIM_POINT))).toBeLessThan(SLIP_SHOW_FT);
    expect(feetBetween(spot, s0["o1"]!)).toBeGreaterThan(4);
    const slip = act(d, 2, "o5");
    expect(slip.type).toBe("cut");
    expect(feetBetween(slip.points.at(-1)!, landmarkPoint("rim"))).toBeLessThan(0.1);
    // 1 is a stationary passer: no dribble anywhere, and nothing is labelled a used ball screen.
    expect(d.frame.actions.some((a) => a.type === "dribble")).toBe(false);
    expect(d.steps[0]!.moves.join(" ")).toMatch(/5 shows a screen on X1 without setting it/);
  });

  it("has 4 set a still back screen on X5's basket side that 5 dives behind", () => {
    const back = act(d, 1, "o4");
    expect(back.type).toBe("screen");
    const spot = back.points.at(-1)!;
    const x5 = e1["d5"]!;
    // X5 has followed 5 to the show and stands between 5 and the rim.
    expect(Math.abs(feetBetween(e1["o5"]!, x5) + feetBetween(x5, RIM_POINT) - feetBetween(e1["o5"]!, RIM_POINT))).toBeLessThan(0.2);
    // The screen is adjacent to X5 (never on top of him), on the line from X5 to where 5 is going: the basket side.
    expect(onLine(spot, x5, landmarkPoint("rim"), SCREEN_CONTACT_FT)).toBe(true);
    expect(feetBetween(spot, RIM_POINT)).toBeLessThan(feetBetween(x5, RIM_POINT));
    // The bar faces the defender: the last stride runs along the screener-defender line.
    const prev = back.points.at(-2)!;
    const stride = feetBetween(prev, spot);
    const toward = Math.abs(feetBetween(prev, x5) - feetBetween(spot, x5));
    expect(toward / stride).toBeGreaterThan(0.9);
    // 4 is set one step before 5 goes and does not move while 5 uses it; X5 is held up for that step.
    expect(d.frame.actions.some((a) => a.seq === 2 && a.actor === "o4")).toBe(false);
    expect(d.frame.actions.some((a) => a.seq === 2 && a.actor === "d5")).toBe(false);
    expect(endOf(d, 2)["d5"]).toEqual(x5);
    const slip = act(d, 2, "o5");
    expect(slip.points.length).toBe(3);
    expect(clearance(slip.points, spot)).toBeGreaterThan(2.5);
    expect(clearance(slip.points, x5)).toBeGreaterThan(2.5);
    expect(clearance(slip.points, spot)).toBeLessThan(6);
    expect(d.steps[1]!.moves.join(" ")).toMatch(/5 slips to the rim before any contact behind 4's back screen/);
    expect(d.steps[1]!.moves.join(" ")).toMatch(/X5 is held up by 4's screen/);
  });

  it("passes to 5 on the dive and 5 finishes at the rim", () => {
    const steps = buildSteps(frameOf(d));
    expect(steps).toHaveLength(3);
    expect(steps[1]!.actions.find((a) => a.type === "pass")).toMatchObject({ actorId: "o1", targetId: "o5", transfersBall: true });
    expect(steps[1]!.endBall).toBe("o5");
    expect(steps[2]!.actions.find((a) => a.type === "shot")).toMatchObject({ actorId: "o5" });
    expect(d.shot).toMatchObject({ zone: "rim", player: "5" });
    expect(d.index.primary_actions).toEqual(expect.arrayContaining(["Ball screen", "Off-ball screen", "Slip"]));
    expect(d.index.outcomes).toEqual(["Rim finish"]);
    expect(engineIssues(frameOf(d), 3, true)).toEqual([]);
    // Defenders never teleport: each step starts where the last one ended.
    steps.forEach((st, i) => { if (i) expect(st.startTokens).toEqual(steps[i - 1]!.endTokens); });
  });

  it("enforces the side and the shooter the coach named", () => {
    expect(bad(SPAIN_SLIP_LEFT_WING, { ...KORY, constraints: { shooter: "4" } })).toMatch(/asked for player 4 to take the shot, but player 5 shoots/);
    expect(bad(SPAIN_SLIP_LEFT_WING, { ...KORY, constraints: { spot: "right_wing" } })).toMatch(/asked for the action at right_wing/);
    const fromTop = edit(SPAIN_SLIP_LEFT_WING, (s) => { s.start[0]!.spot = "top"; s.start[4]!.spot = "left_wing"; });
    expect(bad(fromTop, KORY)).toMatch(/asked for the action at left_wing/);
    expect(bad(SPAIN_SLIP_LEFT_WING, { ...KORY, constraints: { side: "right" } })).toMatch(/on the right side of the floor/);
    expect(run(SPAIN_SLIP_LEFT_WING, { ...KORY, constraints: { side: "left", shooter: "5" } }).ok).toBe(true);
  });

  it("mirrors to the right wing as the exact geometric mirror", () => {
    const m = good(mirrorSpec(SPAIN_SLIP_LEFT_WING), { ...KORY, constraints: { shooter: "5", spot: "right_wing" } });
    const geometric = mirrorPlayFrames([frameOf(d)])[0]!;
    expect(m.frame.actions.map((a) => a.id)).toEqual(d.frame.actions.map((a) => a.id));
    m.frame.actions.forEach((a, i) =>
      a.points.forEach((p, j) => {
        expect(p.x).toBeCloseTo(geometric.actions[i]!.points[j]!.x, 3);
        expect(p.y).toBeCloseTo(geometric.actions[i]!.points[j]!.y, 3);
      }),
    );
    m.frame.tokens.forEach((t, i) => expect(t.y).toBeCloseTo(geometric.tokens[i]!.y, 3));
    expect(bad(mirrorSpec(SPAIN_SLIP_LEFT_WING), KORY)).toMatch(/asked for the action at left_wing/);
  });
});

describe("classic Spain pick and roll", () => {
  const d = good(SPAIN_CLASSIC, { requireScreenIntent: true, requiredTermIds: ["spain_pnr"] });
  const e1 = endOf(d, 1);
  it("sets the ball screen on the hip the handler attacks and the handler dribbles around it", () => {
    const spot = act(d, 1, "o5").points.at(-1)!;
    expect(act(d, 1, "o5").type).toBe("screen");
    expect(feetBetween(spot, e1["d1"]!)).toBeCloseTo(SCREEN_CONTACT_FT, 1);
    // 1 goes right, so the screen is on X1's right hip even though 5 came from the LEFT elbow.
    expect(spot.y).toBeGreaterThan(e1["d1"]!.y);
    expect(feetBetween(spot, e1["o1"]!)).toBeGreaterThan(2.5);
    const dribble = act(d, 2, "o1");
    expect(dribble.type).toBe("dribble");
    expect(dribble.points).toHaveLength(3);
    expect(clearance(dribble.points, spot)).toBeGreaterThan(2.5);
    expect(clearance(dribble.points, spot)).toBeLessThan(4.5);
    // The screener ends up between the dribbler and the defender, who is held up.
    expect(feetBetween(dribble.points[1]!, e1["d1"]!)).toBeGreaterThan(feetBetween(spot, e1["d1"]!));
    expect(endOf(d, 2)["d1"]).toEqual(e1["d1"]);
  });
  it("back-screens the roller's defender from the basket side, then the back-screener pops", () => {
    const spot = act(d, 1, "o4").points.at(-1)!;
    expect(onLine(spot, e1["d5"]!, landmarkPoint("rim"), SCREEN_CONTACT_FT)).toBe(true);
    const roll = act(d, 2, "o5");
    expect(clearance(roll.points, spot)).toBeGreaterThan(2.5);
    expect(feetBetween(endOf(d, 2)["o4"]!, landmarkPoint("top"))).toBeLessThan(0.1);
    expect(d.shot).toMatchObject({ zone: "top3", player: "4" });
  });
  it("is not Spain with only one of the two screens, or with a late back screen", () => {
    const noBack = edit(SPAIN_CLASSIC, (s) => { s.phases[0]!.actions.pop(); s.phases[1]!.actions[2] = move("move", "4", "left_wing"); s.phases[2] = { cue: "x", actions: [pass("1", "5")] }; s.phases[3] = { cue: "x", actions: [shot("5")] }; s.intended_shot = "rim"; s.terms = ["spain_pnr"]; });
    expect(bad(noBack, { requireScreenIntent: true })).toMatch(/Spain needs BOTH parts/);
    const late = edit(SPAIN_CLASSIC, (s) => { s.phases[0]!.actions.pop(); s.phases[1]!.actions[2] = screen("4", "5", "back"); });
    expect(bad(late, { requireScreenIntent: true })).toMatch(/player 4 screens for player 5, but player 5 does not use it/);
    // Two unrelated off-ball screens are not Spain either.
    const anyTwo = edit(SPAIN_CLASSIC, (s) => { s.phases[0]!.actions[1] = screen("4", "2", "off_ball"); s.phases[1]!.actions[2] = move("cut", "2", "left_wing"); s.phases[2] = { cue: "x", actions: [pass("1", "2")] }; s.phases[3] = { cue: "x", actions: [shot("2")] }; s.intended_shot = "wing3"; });
    expect(bad(anyTwo, { requireScreenIntent: true })).toMatch(/Spain needs BOTH parts/);
  });
});

describe("ball screens depend on the dribble, not on where the screener comes from", () => {
  const S = FIVE_OUT_HORNS_CORNER_3;
  it("puts the screen on the other hip when the handler attacks the other way", () => {
    const right = good(S);
    const left = good(edit(S, (s) => { s.phases[2]!.actions[0] = move("dribble", "1", "left_wing"); s.phases[2]!.actions[2] = move("move", "3", "left_slot"); }));
    const x1 = startOf(right)["d1"]!;
    expect(act(right, 2, "o2").points.at(-1)!.y).toBeGreaterThan(x1.y);
    // Same screener from the same right elbow: the screen still goes to the left hip.
    expect(act(left, 2, "o2").points.at(-1)!.y).toBeLessThan(x1.y);
    expect(feetBetween(act(left, 2, "o2").points.at(-1)!, x1)).toBeCloseTo(SCREEN_CONTACT_FT, 1);
  });
  it("rejects a ball screen for a handler who only passes, and a screener who leaves first", () => {
    const passes = edit(S, (s) => { s.phases[2] = { cue: "x", actions: [move("cut", "2", "rim"), pass("1", "4")] }; s.phases[3] = { cue: "x", actions: [shot("4")] }; s.phases.pop(); });
    expect(bad(passes)).toMatch(/never dribbles off it/);
    const leaves = edit(S, (s) => { s.phases.splice(2, 0, { cue: "x", actions: [move("cut", "2", "rim")] }); });
    expect(bad(leaves)).toMatch(/never dribbles off it before player 2 leaves/);
  });
  it("needs the right kind for who has the ball", () => {
    expect(bad(edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "1", "off_ball")] }; }))).toMatch(/is for a player WITHOUT the ball, but player 1 has it/);
    expect(bad(edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "3", "on_ball")] }; }))).toMatch(/is a ball screen, but player 3 does not have the ball/);
  });
  it("draws a rejected screen on the far hip and requires a real drive away from it", () => {
    const rej = good(edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "1", "reject")] }; s.phases[2] = { cue: "x", actions: [move("dribble", "1", "left_wing"), move("move", "3", "left_slot")] }; s.phases[3] = { cue: "x", actions: [pass("1", "5")] }; s.phases[4] = { cue: "x", actions: [shot("5")] }; }));
    expect(act(rej, 2, "o2").points.at(-1)!.y).toBeGreaterThan(startOf(rej)["d1"]!.y);
    expect(act(rej, 3, "o1").points).toHaveLength(2);
    expect(rej.steps[2]!.moves.join(" ")).toMatch(/1 rejects 2's screen/);
    // The rejected defender is not screened, so he follows.
    expect(rej.frame.actions.some((a) => a.seq === 3 && a.actor === "d1")).toBe(true);
    const straight = edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "1", "reject")] }; s.phases[2] = { cue: "x", actions: [move("dribble", "1", "high_post")] }; s.phases[3] = { cue: "x", actions: [pass("1", "4")] }; });
    expect(bad(straight)).toMatch(/to reject the screen, player 1 must dribble clearly to the other side/);
  });
  it("lets a ghost screener pop out, and rejects a slip or ghost with no follow-through", () => {
    const ghost = edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "1", "ghost")] }; s.phases[2] = { cue: "x", actions: [move("move", "2", "right_wing"), pass("1", "2")] }; s.phases[3] = { cue: "x", actions: [shot("2")] }; s.phases.pop(); s.intended_shot = "wing3"; s.terms = ["five_out", "horns_action", "ghost"]; });
    const g = good(ghost);
    expect(act(g, 2, "o2").type).toBe("cut");
    expect(g.steps[2]!.moves.join(" ")).toMatch(/2 ghosts out to the right wing/);
    expect(bad(edit(ghost, (s) => { s.phases[2]!.actions[0] = move("cut", "2", "rim"); s.phases[3] = { cue: "x", actions: [shot("2")] }; s.intended_shot = "rim"; }))).toMatch(/ghosts the screen, so in the very next step player 2 must move out behind the arc/);
    expect(bad(edit(ghost, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "1", "slip")] }; }))).toMatch(/slips the screen, so in the very next step player 2 must cut to the rim/);
  });
});

describe("off-ball screens stand in the defender's path and must be used", () => {
  it("staggers two screens along the cutter's route and bends nothing through them", () => {
    const d = good(STAGGER_WING_3, { requireScreenIntent: true, requiredTermIds: ["stagger", "wing_3"] });
    const x2 = startOf(d)["d2"]!;
    const wing = landmarkPoint("left_wing");
    const first = act(d, 1, "o4").points.at(-1)!;
    const second = act(d, 1, "o5").points.at(-1)!;
    expect(onLine(first, x2, wing, SCREEN_CONTACT_FT)).toBe(true);
    expect(onLine(second, x2, wing, SCREEN_CONTACT_FT + STAGGER_STEP_FT)).toBe(true);
    const cut = act(d, 2, "o2");
    for (const body of [first, second]) {
      expect(clearance(cut.points, body)).toBeGreaterThan(2.5);
      expect(clearance(cut.points, body)).toBeLessThan(7);
    }
    expect(d.steps[1]!.moves.join(" ")).toMatch(/2 curls off 4 and 5's screens to the left wing/);
    expect(d.index.primary_actions).toEqual(expect.arrayContaining(["Stagger", "Off-ball screen"]));
  });
  it("rejects a screen followed only by an unrelated pass or a cutter who stays", () => {
    const unused = edit(STAGGER_WING_3, (s) => { s.phases[1] = { cue: "x", actions: [pass("1", "3")] }; s.phases[2] = { cue: "x", actions: [shot("3")] }; s.phases.pop(); });
    expect(bad(unused)).toMatch(/player 4 screens for player 2, but player 2 does not use it/);
    const leaves = edit(STAGGER_WING_3, (s) => { s.phases.splice(1, 0, { cue: "x", actions: [move("move", "4", "right_corner")] }); });
    expect(bad(leaves)).toMatch(/player 4 screens for player 2, but player 2 does not use it/);
  });
  it("rejects a second screen set behind a cutter who is already running", () => {
    const chase = edit(STAGGER_WING_3, (s) => {
      s.phases = [
        { cue: "x", actions: [screen("4", "2", "off_ball")] },
        { cue: "x", actions: [move("curl", "2", "left_midrange_wing"), screen("5", "2", "off_ball")] },
        { cue: "x", actions: [move("move", "2", "left_wing"), pass("1", "2")] },
        { cue: "x", actions: [shot("2")] },
      ];
    });
    expect(bad(chase)).toMatch(/player 2 is already running off a screen in this step, so player 5's screen would be set behind the play/);
  });
  it("sends a back-screened cutter to the rim and nowhere else", () => {
    const spec = edit(STAGGER_WING_3, (s) => {
      s.terms = ["back_screen", "layup"];
      s.start = [
        { player: "1", spot: "top" }, { player: "2", spot: "right_wing" }, { player: "3", spot: "left_wing" },
        { player: "4", spot: "right_block" }, { player: "5", spot: "left_corner" },
      ];
      s.phases = [
        { cue: "Step up behind the wing defender", actions: [screen("4", "2", "back")] },
        { cue: "Cut to the rim", actions: [move("cut", "2", "rim"), pass("1", "2")] },
        { cue: "Finish", actions: [shot("2")] },
      ];
      s.intended_shot = "rim";
    });
    const d = good(spec);
    const x2 = startOf(d)["d2"]!;
    const spot = act(d, 1, "o4").points.at(-1)!;
    expect(onLine(spot, x2, landmarkPoint("rim"), SCREEN_CONTACT_FT)).toBe(true);
    expect(feetBetween(spot, RIM_POINT)).toBeLessThan(feetBetween(x2, RIM_POINT));
    expect(clearance(act(d, 2, "o2").points, spot)).toBeGreaterThan(2.5);
    const away = edit(spec, (s) => { s.phases[1] = { cue: "x", actions: [move("cut", "2", "right_corner"), pass("1", "2")] }; s.intended_shot = "corner3"; s.terms = []; });
    expect(bad(away)).toMatch(/a back screen sends the cutter to the basket/);
  });
  it("screens the actual zone defender in the way, who holds his spot", () => {
    const d = good(BLOB_VS_23, { requireScreenIntent: true, requiredTermIds: ["blob", "zone_2_3", "corner_3"] });
    const zoneDefender = d.frame.tokens.find((t) => t.id === "d5")!;
    const spot = act(d, 1, "o4").points.at(-1)!;
    expect(onLine(spot, zoneDefender, landmarkPoint("right_corner"), SCREEN_CONTACT_FT)).toBe(true);
    expect(d.frame.actions.some((a) => a.actor?.startsWith("d"))).toBe(false);
    expect(d.steps[0]!.moves.join(" ")).toMatch(/4 screens zone defender X5/);
    expect(d.defenseNote).toMatch(/Zone defenders hold their spots/);
  });
});

describe("defenders on the diagram agree with the screens", () => {
  it("shows no defenders when no screen is set and none was asked for", () => {
    const d = good(edit(FIVE_OUT_HORNS_CORNER_3, (s) => { s.phases[1] = { cue: "x", actions: [move("move", "5", "left_wing")] }; s.terms = ["five_out", "corner_3"]; s.phases[2]!.actions.splice(1, 1); }));
    expect(d.frame.tokens.filter((t) => t.team === "defense")).toEqual([]);
    expect(d.defenseNote).toBeUndefined();
  });
  it("with man defense keeps every unscreened defender between their player and the rim at every step", () => {
    const d = good(edit(SPAIN_CLASSIC, (s) => { s.defense = "man"; }), { requireScreenIntent: true, requiredTermIds: ["man_to_man"] });
    expect(d.frame.tokens.filter((t) => t.team === "defense").map((t) => t.id)).toEqual(["d1", "d2", "d3", "d4", "d5"]);
    const steps = buildSteps(frameOf(d));
    steps.forEach((st, i) => {
      for (const p of ["1", "2", "3", "4", "5"]) {
        const man = st.endTokens.find((t) => t.id === `o${p}`)!;
        const def = st.endTokens.find((t) => t.id === `d${p}`)!;
        if (i === 1 && (p === "1" || p === "5")) continue; // held up by the screens this step
        expect(feetBetween(def, assumedDefender(man, st.endBall === man.id)), `step ${i + 1} X${p}`).toBeLessThan(1.6);
      }
      if (i) expect(st.startTokens).toEqual(steps[i - 1]!.endTokens);
    });
    expect(d.defenseNote).toMatch(/Help rotations are not drawn/);
  });
});

describe("drafts made before screens carried intent", () => {
  const legacy = edit(STAGGER_WING_3, (s) => {
    s.phases[0] = { cue: "Both bigs screen", actions: [legacyScreen("4", "2", "left_short_corner"), legacyScreen("5", "2", "left_midrange_wing")] };
  });
  it("still validate against the schema and recompile exactly as they were drawn", () => {
    const d = ok(legacy);
    const screens = d.frame.actions.filter((a) => a.type === "screen");
    expect(screens.map((a) => a.points.length)).toEqual([2, 2]);
    expect(feetBetween(screens[0]!.points[1]!, landmarkPoint("left_short_corner"))).toBeLessThan(0.1);
    expect(feetBetween(screens[1]!.points[1]!, landmarkPoint("left_midrange_wing"))).toBeLessThan(0.1);
    expect(d.frame.tokens.filter((t) => t.team === "defense")).toEqual([]);
    expect(d.defenseNote).toBeUndefined();
    // A mirror of an old draft (no model call) keeps working too.
    expect(compile(mirrorSpec(legacy)).ok).toBe(true);
    // An unused legacy ball screen is not retroactively invalid.
    expect(compile(edit(FIVE_OUT_HORNS_CORNER_3, (s) => { s.phases[1] = { cue: "x", actions: [legacyScreen("2", "1")] }; s.phases[2] = { cue: "x", actions: [move("cut", "2", "rim"), move("move", "3", "left_slot")] }; })).ok).toBe(true);
  });
});
