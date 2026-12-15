import type { PlaySpec, SpecAction } from "./spec";
import type { LandmarkId } from "./landmarks";

type P = SpecAction["player"];
export const move = (type: "cut" | "move" | "curl" | "dribble", player: P, to: LandmarkId): SpecAction => ({ type, player, to, target: null });
export const screen = (player: P, target: P, to: LandmarkId | null = null): SpecAction => ({ type: "screen", player, to, target });
export const pass = (player: P, target: P): SpecAction => ({ type: "pass", player, to: null, target });
export const handoff = (player: P, target: P): SpecAction => ({ type: "handoff", player, to: null, target });
export const shot = (player: P): SpecAction => ({ type: "shot", player, to: null, target: null });

const base = { status: "ok" as const, clarification: null, defense: "none" as const };

/** "5 out offense set that executes a corner 3 point shot by utilizing horns action". */
export const FIVE_OUT_HORNS_CORNER_3: PlaySpec = {
  ...base,
  name: "5-Out Horns Kick",
  interpretation: "Start 5-out, lift the wings to the elbows for horns, ball screen, roll, kick to the corner.",
  category: "Offense",
  start: [
    { player: "1", spot: "top" },
    { player: "2", spot: "right_wing" },
    { player: "3", spot: "left_wing" },
    { player: "4", spot: "right_corner" },
    { player: "5", spot: "left_corner" },
  ],
  ball: "1",
  phases: [
    { cue: "Wings lift to the elbows, corners stay wide", actions: [move("cut", "2", "right_elbow"), move("cut", "3", "left_elbow")] },
    { cue: "Right elbow steps up into a ball screen", actions: [screen("2", "1")] },
    { cue: "Attack off the screen, screener rolls, far elbow pops", actions: [move("dribble", "1", "right_wing"), move("cut", "2", "rim"), move("move", "3", "top")] },
    { cue: "Corner defender helps on the roll: kick it to the corner", actions: [pass("1", "4")] },
    { cue: "Catch and shoot", actions: [shot("4")] },
  ],
  intended_shot: "corner3",
  terms: ["five_out", "horns_action", "corner_3"],
};

/** Box BLOB against a 2-3 zone for a corner three. */
export const BLOB_VS_23: PlaySpec = {
  ...base,
  defense: "2-3",
  name: "Box Corner",
  interpretation: "Box inbound: the block screens the bottom of the zone and the shooter pops to the corner.",
  category: "BLOB",
  start: [
    { player: "1", spot: "baseline_inbound_right" },
    { player: "2", spot: "right_block" },
    { player: "3", spot: "left_block" },
    { player: "4", spot: "right_elbow" },
    { player: "5", spot: "left_elbow" },
  ],
  ball: "1",
  phases: [
    { cue: "Elbow screens down on the bottom defender", actions: [screen("4", "2", "right_short_corner"), move("cut", "5", "mid_lane")] },
    { cue: "Shooter pops to the corner", actions: [move("cut", "2", "right_corner"), move("move", "3", "top")] },
    { cue: "Inbound to the corner", actions: [pass("1", "2")] },
    { cue: "Shoot it", actions: [shot("2")] },
  ],
  intended_shot: "corner3",
  terms: ["blob", "box", "zone_2_3", "corner_3"],
};

/** Stagger for a wing three. */
export const STAGGER_WING_3: PlaySpec = {
  ...base,
  name: "Stagger Wing",
  interpretation: "Two screens for the corner shooter coming up to the wing.",
  category: "Offense",
  start: [
    { player: "1", spot: "top" },
    { player: "2", spot: "left_corner" },
    { player: "3", spot: "right_wing" },
    { player: "4", spot: "left_block" },
    { player: "5", spot: "left_elbow" },
  ],
  ball: "1",
  phases: [
    { cue: "Both bigs screen for the shooter", actions: [screen("4", "2", "left_short_corner"), screen("5", "2", "left_midrange_wing")] },
    { cue: "Shooter runs off both screens to the wing", actions: [move("curl", "2", "left_wing")] },
    { cue: "Hit the shooter", actions: [pass("1", "2")] },
    { cue: "Catch and shoot", actions: [shot("2")] },
  ],
  intended_shot: "wing3",
  terms: ["stagger", "wing_3"],
};
