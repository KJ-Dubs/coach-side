/**
 * Screen and defender geometry for AI Playmaker, in court feet. A screen is
 * always set next to a DEFENDER (the assumed man defender of the teammate it
 * frees, or the nearest zone defender), on the side the teammate's route
 * needs, never on the side the screener happens to come from. Pure.
 */
import { COURT_H_FT, FULL_W_FT, RIM_POINT, feetBetween, spotFt, type Point } from "./landmarks";

/**
 * Gaps are a full marker width (about 4.5 ft on the diagram) so a defender, the
 * player he guards and a screener beside him are drawn next to each other, never overlapping.
 */
/** On-ball defender's cushion (feet). */
export const DEF_GAP_BALL_FT = 4.5;
/** Centre-to-centre distance between a set screener and the defender: adjacent, never inside. */
export const SCREEN_CONTACT_FT = 4.5;
/** A slip or ghost only shows the screen: this far from the defender, no contact. */
export const SLIP_SHOW_FT = 6.5;
/** Extra depth for each further screen in a stagger. */
export const STAGGER_STEP_FT = 5;
/** A route this close to a body is bent around it. */
export const BODY_CLEAR_FT = 2.5;

type V = { x: number; y: number };
const toFt = (p: Point): V => ({ x: p.x * FULL_W_FT, y: p.y * COURT_H_FT });
const fromFt = (v: V): Point => ({ x: Number((v.x / FULL_W_FT).toFixed(4)), y: Number((v.y / COURT_H_FT).toFixed(4)) });
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y;
const len = (a: V) => Math.hypot(a.x, a.y);
const perp = (a: V): V => ({ x: -a.y, y: a.x });
const unit = (a: V, fallback: V): V => {
  const l = len(a);
  return l > 1e-6 ? mul(a, 1 / l) : fallback;
};
const RIM = toFt(RIM_POINT);
const toRim = (from: V): V => unit(sub(RIM, from), { x: 1, y: 0 });

/** Fixed zone shells in feet from the attacked baseline / the offense's left sideline. */
const ZONE_SHELLS: Record<"2-3" | "3-2" | "1-3-1", [number, number][]> = {
  "2-3": [[21, 18], [21, 32], [8, 10], [6, 25], [8, 40]],
  "3-2": [[22, 25], [19, 10], [19, 40], [8, 18], [8, 32]],
  "1-3-1": [[24, 25], [17, 10], [15, 25], [17, 40], [4, 25]],
};
export const zoneDefenders = (defense: "2-3" | "3-2" | "1-3-1"): Point[] => ZONE_SHELLS[defense].map(([b, l]) => spotFt(b, l));

/** Where a man defender is assumed to stand: between the player and the rim, tight on the ball, sagging off it. */
export function assumedDefender(player: Point, hasBall: boolean): Point {
  const p = toFt(player);
  const d = len(sub(RIM, p));
  const gap = Math.min(hasBall ? DEF_GAP_BALL_FT : Math.min(7, Math.max(DEF_GAP_BALL_FT, d * 0.3)), Math.max(1.5, d - 1.5));
  return fromFt(add(p, mul(toRim(p), gap)));
}

/** Signed feet of `point` to one side of the handler→defender line (positive and negative are the two hips). */
export function lateralFt(handler: Point, defender: Point, point: Point): number {
  const h = toFt(handler);
  const u = unit(sub(toFt(defender), h), toRim(h));
  return dot(sub(toFt(point), h), perp(u));
}

/**
 * Ball-screen spot: beside the on-ball defender's hip on the side the handler
 * will dribble (`toward`), or the opposite hip for a rejected screen. With no
 * dribble planned (a slip for a stationary passer) the middle-of-the-floor
 * hip is used; the screener's own approach only breaks a dead tie.
 */
export function hipSpot(o: { handler: Point; defender: Point; toward: Point | null; from: Point; gap: number; opposite?: boolean }): Point {
  const h = toFt(o.handler);
  const x = toFt(o.defender);
  const n = perp(unit(sub(x, h), toRim(h)));
  const side = (v: V, min: number) => {
    const d = dot(v, n);
    return Math.abs(d) > min ? Math.sign(d) : 0;
  };
  let s = o.toward ? side(sub(toFt(o.toward), h), 1) : 0;
  if (o.opposite) s = -s;
  if (!s) s = side({ x: 0, y: COURT_H_FT / 2 - h.y }, 0.5);
  if (!s) s = side(sub(toFt(o.from), h), 0) || 1;
  return fromFt(add(x, mul(n, s * o.gap)));
}

/** Off-ball screen spot: next to the defender, in the lane the defender must run to follow the cutter to `dest`. */
export function laneSpot(o: { defender: Point; dest: Point | null; from: Point; gap: number; cutter?: Point }): Point {
  const x = toFt(o.defender);
  const dir = unit(sub(toFt(o.dest ?? o.from), x), toRim(x));
  let gap = o.gap;
  // A defender playing behind the cutter (a cutter under the rim) would put the screen on the cutter himself:
  // slide it down the lane until the cutter has room to step around it.
  if (o.cutter) while (gap < o.gap + 8 && len(sub(add(x, mul(dir, gap)), toFt(o.cutter))) < 4.5) gap += 0.5;
  return fromFt(add(x, mul(dir, gap)));
}

/** Screener's path: ends on the spot with a short last stride facing the defender, so the screen bar faces them. */
export function screenPath(start: Point, spot: Point, defender: Point): Point[] {
  const s = toFt(spot);
  const face = unit(sub(toFt(defender), s), toRim(s));
  const approach = sub(s, toFt(start));
  const along = dot(unit(approach, face), face);
  // The bar is drawn square to the last stride, so a stride along the screener→defender line faces it correctly.
  if (len(approach) < 4 || Math.abs(along) > 0.92) return [{ ...start }, spot];
  return [{ ...start }, fromFt(sub(s, mul(face, along >= 0 ? 1.5 : -1.5))), spot];
}

/** Dribble route off a ball screen: around the screener's outside shoulder, so the screener is between handler and defender. */
export function dribbleHook(handler: Point, defender: Point, spot: Point): Point {
  const h = toFt(handler);
  const x = toFt(defender);
  const s = toFt(spot);
  const u = unit(sub(x, h), toRim(h));
  const out = unit(sub(s, x), perp(u));
  return fromFt(add(s, add(mul(out, 4.5), mul(u, -2))));
}

/** A waypoint that bends the route start→end around bodies standing in it, or null when the straight route is clear. */
export function aroundBodies(start: Point, end: Point, bodies: Point[], prefer: Point): Point | null {
  const a = toFt(start);
  const b = toFt(end);
  const ab = sub(b, a);
  const l = len(ab);
  if (l < 4) return null;
  const dir = mul(ab, 1 / l);
  const n = perp(dir);
  const inWay = bodies.map(toFt).filter((c) => {
    const t = dot(sub(c, a), dir);
    return t > 1 && t < l - 1 && Math.abs(dot(sub(c, a), n)) < BODY_CLEAR_FT;
  });
  if (!inWay.length) return null;
  const c = mul(inWay.reduce(add, { x: 0, y: 0 }), 1 / inWay.length);
  const off = dot(sub(c, a), n);
  const side = off > 0.5 ? -1 : off < -0.5 ? 1 : Math.sign(dot(sub(toFt(prefer), c), n)) || 1;
  const w = add(c, mul(n, side * 5));
  const p = fromFt({ x: Math.min(FULL_W_FT - 1, Math.max(1, w.x)), y: Math.min(COURT_H_FT - 1, Math.max(1, w.y)) });
  return feetBetween(p, start) < 2 || feetBetween(p, end) < 2 ? null : p;
}
