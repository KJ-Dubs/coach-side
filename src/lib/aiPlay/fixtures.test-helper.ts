import type { PlaySpec, ScreenKind, SpecAction } from "./spec";
import type { LandmarkId } from "./landmarks";

type P = SpecAction["player"];
export const move = (type: "cut" | "move" | "curl" | "dribble", player: P, to: LandmarkId): SpecAction => ({ type, player, to, target: null });
export const screen = (player: P, target: P, kind: ScreenKind, to: LandmarkId | null = null): SpecAction => ({ type: "screen", player, to, target, screen_kind: kind });
/** A screen as drafts stored it before screens carried intent. */
export const legacyScreen = (player: P, target: P, to: LandmarkId | null = null): SpecAction => ({ type: "screen", player, to, target });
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
    { cue: "Right elbow steps up into a ball screen", actions: [screen("2", "1", "on_ball")] },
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
    { cue: "Elbow screens down on the bottom defender", actions: [screen("4", "2", "off_ball"), move("cut", "5", "mid_lane")] },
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
    { cue: "Both bigs screen for the shooter", actions: [screen("4", "2", "off_ball"), screen("5", "2", "off_ball")] },
    { cue: "Shooter runs off both screens to the wing", actions: [move("curl", "2", "left_wing")] },
    { cue: "Hit the shooter", actions: [pass("1", "2")] },
    { cue: "Catch and shoot", actions: [shot("2")] },
  ],
  intended_shot: "wing3",
  terms: ["stagger", "wing_3"],
};

/** Coach Kory's prompt: "Make a Spain action play on the left wing for a slip layup for the 5". */
export const SPAIN_SLIP_LEFT_WING: PlaySpec = {
  ...base,
  name: "Left Wing Spain Slip",
  interpretation: "Spain action on the left wing: 5 shows the ball screen and slips, 4 back-screens 5's defender, 1 hits 5 at the rim.",
  category: "Offense",
  start: [
    { player: "1", spot: "left_wing" },
    { player: "2", spot: "right_wing" },
    { player: "3", spot: "right_corner" },
    { player: "4", spot: "left_block" },
    { player: "5", spot: "top" },
  ],
  ball: "1",
  phases: [
    { cue: "5 shows the screen, 4 sneaks up behind 5's defender", actions: [screen("5", "1", "slip"), screen("4", "5", "back")] },
    { cue: "5 slips before contact, hit him early", actions: [move("cut", "5", "rim"), pass("1", "5")] },
    { cue: "Finish strong", actions: [shot("5")] },
  ],
  intended_shot: "rim",
  terms: ["spain_pnr", "slip", "layup"],
};

/** What AI Playmaker drew for that prompt before: a ball screen nobody dribbles off, no back screen. */
export const SPAIN_UNUSED_SCREEN: PlaySpec = {
  ...SPAIN_SLIP_LEFT_WING,
  start: [
    { player: "1", spot: "left_wing" },
    { player: "2", spot: "right_wing" },
    { player: "3", spot: "right_corner" },
    { player: "4", spot: "left_corner" },
    { player: "5", spot: "high_post" },
  ],
  phases: [
    { cue: "5 screens for 1", actions: [screen("5", "1", "on_ball")] },
    { cue: "5 rolls, 1 passes", actions: [move("cut", "5", "rim"), pass("1", "5")] },
    { cue: "Finish", actions: [shot("5")] },
  ],
};

/** Classic Spain pick and roll at the top: drive off the screen, back screen on the roller's defender, back-screener pops. */
export const SPAIN_CLASSIC: PlaySpec = {
  ...base,
  name: "Spain",
  interpretation: "High ball screen, 4 back-screens the roller's defender and pops to the top.",
  category: "Offense",
  start: [
    { player: "1", spot: "top" },
    { player: "2", spot: "left_corner" },
    { player: "3", spot: "right_corner" },
    { player: "4", spot: "mid_lane" },
    { player: "5", spot: "left_elbow" },
  ],
  ball: "1",
  phases: [
    { cue: "Screen on the ball, back screen on the roller's defender", actions: [screen("5", "1", "on_ball"), screen("4", "5", "back")] },
    { cue: "Turn the corner, roll hard, back-screener pops", actions: [move("dribble", "1", "right_wing"), move("cut", "5", "rim"), move("move", "4", "top")] },
    { cue: "Help took the roller: throw back to the top", actions: [pass("1", "4")] },
    { cue: "Catch and shoot", actions: [shot("4")] },
  ],
  intended_shot: "top3",
  terms: ["spain_pnr", "top_3"],
};
