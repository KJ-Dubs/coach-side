import { describe, expect, it } from "vitest";
import { distanceFt, isThree } from "@/lib/court";
import { buildSteps, findPassWarnings, sampleStep } from "@/lib/playAnimation";
import { autoPlayZoom, playCamera } from "@/lib/playCamera";
import { suggestFromFrames } from "@/lib/playIndex";
import { mirrorPlayFrames } from "@/lib/playmakerShortcuts";
import { buildSequentialSteps } from "@/lib/playSequence";
import type { PlayFrame } from "@/lib/types";
import { compilePlaySpec, engineIssues, mirrorSpec, tokenId, type AiPlayDraft } from "./compile";
import { BLOB_VS_23, FIVE_OUT_HORNS_CORNER_3, STAGGER_WING_3, handoff, move, pass, screen, shot } from "./fixtures.test-helper";
import { LANDMARK_IDS, LANDMARKS, feetBetween, landmarkPoint, mirrorLandmark, shotZoneAt } from "./landmarks";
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
    expect(feetBetween(screenAction.points.at(-1)!, handler)).toBeCloseTo(3.5, 0);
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
    expect(d.frame.actions.find((a) => a.type === "curl")!.points).toHaveLength(2);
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
    expect(issues(edit(S, (s) => { s.phases[1] = { cue: "x", actions: [screen("2", "3")] }; }), ["pick_and_roll"]).join(" ")).toMatch(/ball screen is required/);
  });
});
