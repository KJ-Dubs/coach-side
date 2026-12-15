/**
 * Canonical court landmarks for AI Playmaker. Every spot is derived from the
 * shared court geometry in feet and expressed in the Playmaker's logical
 * full-court coordinates (always attacking the RIGHT basket; the saved
 * attack_basket only flips the display). "Left" and "right" are the offense's
 * own left/right while facing the basket it attacks. Pure and browser-safe.
 */
import { BASKET_FT, HALF_H_FT, HALF_W_FT, THREE_RADIUS_FT, zoneOf, type Zone } from "@/lib/court";

export type Point = { x: number; y: number };

export const FULL_W_FT = HALF_W_FT * 2;
export const COURT_H_FT = HALF_H_FT;

/** A spot `fromBaseline` feet off the attacked baseline and `fromLeft` feet off the offense's left sideline. */
export function spotFt(fromBaseline: number, fromLeft: number): Point {
  return {
    x: Number(((FULL_W_FT - fromBaseline) / FULL_W_FT).toFixed(4)),
    y: Number((fromLeft / COURT_H_FT).toFixed(4)),
  };
}

/** A spot `dist` feet from the rim; 0° is straight out top, negative angles are the offense's left. */
function polar(dist: number, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return spotFt(BASKET_FT.x + dist * Math.cos(a), BASKET_FT.y + dist * Math.sin(a));
}

/** Catch-and-shoot depth: three feet behind the high-school arc. */
const PERIMETER_FT = THREE_RADIUS_FT + 3;
const MID = COURT_H_FT / 2;

export type LandmarkArea = "perimeter" | "elbow" | "post" | "paint" | "midrange" | "inbound" | "backcourt";

type Def = { at: Point; label: string; area: LandmarkArea; about: string };

const DEFS = {
  top: { at: polar(PERIMETER_FT, 0), label: "top of the key", area: "perimeter", about: "Behind the arc, straight out from the rim (point)." },
  left_slot: { at: polar(PERIMETER_FT + 0.5, -24), label: "left slot", area: "perimeter", about: "Behind the arc between the top and the left wing (lane-line extended)." },
  right_slot: { at: polar(PERIMETER_FT + 0.5, 24), label: "right slot", area: "perimeter", about: "Behind the arc between the top and the right wing." },
  left_wing: { at: polar(PERIMETER_FT, -48), label: "left wing", area: "perimeter", about: "Behind the arc, free-throw line extended, left side." },
  right_wing: { at: polar(PERIMETER_FT, 48), label: "right wing", area: "perimeter", about: "Behind the arc, free-throw line extended, right side." },
  left_corner: { at: spotFt(4.5, 3), label: "left corner", area: "perimeter", about: "Corner three spot along the left sideline near the baseline." },
  right_corner: { at: spotFt(4.5, COURT_H_FT - 3), label: "right corner", area: "perimeter", about: "Corner three spot along the right sideline near the baseline." },
  left_elbow: { at: spotFt(19, MID - 6), label: "left elbow", area: "elbow", about: "Corner of the free-throw line and the left lane line." },
  right_elbow: { at: spotFt(19, MID + 6), label: "right elbow", area: "elbow", about: "Corner of the free-throw line and the right lane line." },
  high_post: { at: spotFt(19, MID), label: "high post", area: "elbow", about: "Middle of the free-throw line (nail)." },
  left_midrange_wing: { at: spotFt(17, 11), label: "left mid-range wing", area: "midrange", about: "Inside the arc on the left wing." },
  right_midrange_wing: { at: spotFt(17, COURT_H_FT - 11), label: "right mid-range wing", area: "midrange", about: "Inside the arc on the right wing." },
  left_block: { at: spotFt(7, MID - 7), label: "left block", area: "post", about: "Low post on the left lane line." },
  right_block: { at: spotFt(7, MID + 7), label: "right block", area: "post", about: "Low post on the right lane line." },
  left_short_corner: { at: spotFt(5, 12), label: "left short corner", area: "midrange", about: "Along the baseline between the left block and the left corner." },
  right_short_corner: { at: spotFt(5, COURT_H_FT - 12), label: "right short corner", area: "midrange", about: "Along the baseline between the right block and the right corner." },
  left_dunker: { at: spotFt(3, MID - 5), label: "left dunker spot", area: "paint", about: "Just outside the lane on the baseline, left of the rim." },
  right_dunker: { at: spotFt(3, MID + 5), label: "right dunker spot", area: "paint", about: "Just outside the lane on the baseline, right of the rim." },
  rim: { at: spotFt(BASKET_FT.x + 1.5, MID), label: "rim", area: "paint", about: "Finishing spot in front of the rim." },
  mid_lane: { at: spotFt(12, MID), label: "middle of the lane", area: "paint", about: "Centre of the paint, between the rim and the free-throw line." },
  baseline_inbound_left: { at: spotFt(0.3, MID - 8), label: "baseline inbound (left of rim)", area: "inbound", about: "Inbounder out of bounds under the basket, left of the rim (BLOB)." },
  baseline_inbound_right: { at: spotFt(0.3, MID + 8), label: "baseline inbound (right of rim)", area: "inbound", about: "Inbounder out of bounds under the basket, right of the rim (BLOB)." },
  sideline_inbound_left: { at: spotFt(28, 0.3), label: "left sideline inbound", area: "inbound", about: "Inbounder out of bounds on the left sideline in the front court (SLOB)." },
  sideline_inbound_right: { at: spotFt(28, COURT_H_FT - 0.3), label: "right sideline inbound", area: "inbound", about: "Inbounder out of bounds on the right sideline in the front court (SLOB)." },
  half_court_middle: { at: spotFt(45, MID), label: "half court, middle", area: "backcourt", about: "Just across the half line in the middle." },
  half_court_left: { at: spotFt(45, 9), label: "half court, left", area: "backcourt", about: "Just across the half line near the left sideline." },
  half_court_right: { at: spotFt(45, COURT_H_FT - 9), label: "half court, right", area: "backcourt", about: "Just across the half line near the right sideline." },
  backcourt_inbound: { at: spotFt(FULL_W_FT - 0.3, MID + 7), label: "backcourt baseline inbound", area: "backcourt", about: "Inbounder under the team's own basket (press break)." },
  backcourt_left: { at: spotFt(FULL_W_FT - 17, 10), label: "backcourt left", area: "backcourt", about: "Free-throw line extended in the backcourt, left side." },
  backcourt_right: { at: spotFt(FULL_W_FT - 17, COURT_H_FT - 10), label: "backcourt right", area: "backcourt", about: "Free-throw line extended in the backcourt, right side." },
  backcourt_middle: { at: spotFt(FULL_W_FT - 28, MID), label: "backcourt middle", area: "backcourt", about: "Middle of the backcourt above the key (press-break flash spot)." },
} as const satisfies Record<string, Def>;

export type LandmarkId = keyof typeof DEFS;
export const LANDMARK_IDS = Object.keys(DEFS) as [LandmarkId, ...LandmarkId[]];
export const LANDMARKS: Record<LandmarkId, Def> = DEFS;

export const landmarkPoint = (id: LandmarkId): Point => ({ ...LANDMARKS[id].at });
export const landmarkLabel = (id: LandmarkId): string => LANDMARKS[id].label;
export const isPerimeter = (id: LandmarkId): boolean => LANDMARKS[id].area === "perimeter";

/** Same-basket mirror: swaps the offense's left and right. */
export function mirrorLandmark(id: LandmarkId): LandmarkId {
  const swapped = id.includes("left") ? id.replace("left", "right") : id.replace("right", "left");
  return swapped in LANDMARKS ? (swapped as LandmarkId) : id;
}

/** Feet between two logical points. */
export function feetBetween(a: Point, b: Point): number {
  return Math.hypot((a.x - b.x) * FULL_W_FT, (a.y - b.y) * COURT_H_FT);
}

/** Shot zone at a logical point, measured from the attacked (right) basket with the shared zone rules. */
export function shotZoneAt(p: Point): Zone {
  return zoneOf((1 - p.x) * 2, p.y);
}

/** The attacked rim in logical coordinates. */
export const RIM_POINT: Point = spotFt(BASKET_FT.x, MID);

/** Compact landmark list for the model: id plus what it means. */
export function landmarkGuide(): string {
  return LANDMARK_IDS.map((id) => `${id}: ${LANDMARKS[id].about}`).join("\n");
}
