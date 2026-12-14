/**
 * Canonical 17-region half-court partition.
 *
 * Portrait coordinates are feet: x=0..50 left→right, y=0..47 baseline→half,
 * with the offensive basket at (25, 5.25). The source markings match GameDay:
 * a 12×19ft lane, 19.75ft high-school arc, 5.25ft corner inset, and baseline.
 * Rim radius remains 4.5ft and the deep boundary remains 25ft.
 *
 * Construction uses a planar vertical decomposition. Every curved line is a
 * shared 2° polyline approximation, every curve/line intersection is a mesh
 * boundary, and adjacent intervals form non-overlapping quadrilaterals. SVG
 * paths and point classification consume this same mesh: there is no second
 * decorative geometry or independent analytical zone classifier.
 *
 * Region precedence is rim → lane → other inside-arc regions → corner 3 →
 * deep 3 → wing/front 3. Corner 3 keeps the established near-baseline boxes
 * (x≤14 or x≥36, y≤14) and therefore takes precedence over deep. Baseline
 * midrange ends at y=9.5 (half the lane depth). The lane is divided into three
 * equal 4ft vertical bands; rim splits use 45°, and midrange/wing/front use
 * 30°. Region boundaries have zero area; exact border points use the nearest
 * symmetric label anchor, then stable ID order, as a deterministic tie-break.
 */

export const SHOOTING_ZONE_IDS = [
  "rim_left", "rim_front", "rim_right",
  "paint_left", "paint_front", "paint_right",
  "midrange_left", "midrange_front", "midrange_right",
  "baseline_left", "baseline_right",
  "corner3_left", "corner3_right", "wing3_left", "wing3_right", "front3", "deep3",
] as const;
export type ShootingZoneId = (typeof SHOOTING_ZONE_IDS)[number];

export const SHOOTING_ZONE_LABEL: Record<ShootingZoneId, string> = {
  rim_left: "Left rim", rim_front: "Front rim", rim_right: "Right rim",
  paint_left: "Left paint", paint_front: "Front paint", paint_right: "Right paint",
  midrange_left: "Left midrange", midrange_front: "Front midrange", midrange_right: "Right midrange",
  baseline_left: "Left baseline midrange", baseline_right: "Right baseline midrange",
  corner3_left: "Left corner 3", corner3_right: "Right corner 3",
  wing3_left: "Left wing 3", wing3_right: "Right wing 3", front3: "Front / top 3", deep3: "Deep 3",
};

export const PORTRAIT_COURT = {
  width: 50,
  height: 47,
  basketX: 25,
  basketY: 5.25,
  rimRadius: 4.5,
  threeRadius: 19.75,
  deepRadius: 25,
  laneLeft: 19,
  laneRight: 31,
  laneDepth: 19,
  baselineCutoff: 9.5,
  cornerSideline: 14,
  cornerBaseline: 14,
  svgScale: 10,
} as const;

export type CourtPoint = { x: number; y: number };
type Segment = { a: CourtPoint; b: CourtPoint };
export type ZonePolygon = { zone: ShootingZoneId; points: CourtPoint[] };
export type PartitionStrip = { x0: number; x1: number; polygons: ZonePolygon[] };
export type ZoneGeometry = {
  zone: ShootingZoneId;
  label: string;
  path: string;
  anchor: CourtPoint;
  area: number;
};

const C = PORTRAIT_COURT;
const EPS = 1e-8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const cross = (a: CourtPoint, b: CourtPoint) => a.x * b.y - a.y * b.x;
const sub = (a: CourtPoint, b: CourtPoint) => ({ x: a.x - b.x, y: a.y - b.y });
const distance = (a: CourtPoint, b: CourtPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function pointOnSegment(p: CourtPoint, a: CourtPoint, b: CourtPoint): boolean {
  if (Math.abs(cross(sub(p, a), sub(b, a))) > 1e-7) return false;
  return p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS
    && p.y >= Math.min(a.y, b.y) - EPS && p.y <= Math.max(a.y, b.y) + EPS;
}

/** Boundary-inclusive even/odd point-in-polygon test. */
export function pointInCourtPolygon(p: CourtPoint, polygon: CourtPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]!;
    const b = polygon[i]!;
    if (pointOnSegment(p, a, b)) return true;
    if ((a.y > p.y) !== (b.y > p.y)) {
      const crossingX = ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
      if (crossingX > p.x) inside = !inside;
    }
  }
  return inside;
}

function polygonArea(points: CourtPoint[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

function circle(radius: number, startDegrees = 0, endDegrees = 360, steps = 180): CourtPoint[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (startDegrees + ((endDegrees - startDegrees) * index) / steps) * Math.PI / 180;
    return { x: C.basketX + radius * Math.cos(angle), y: C.basketY + radius * Math.sin(angle) };
  });
}

const rimCircle = circle(C.rimRadius);
const deepCircle = circle(C.deepRadius);
// GameDay's actual corner segments join the arc at (5.25,5.25)/(44.75,5.25).
const threePolygon: CourtPoint[] = [
  { x: 5.25, y: 0 },
  { x: 5.25, y: 5.25 },
  ...circle(C.threeRadius, 180, 0, 90).slice(1, -1),
  { x: 44.75, y: 5.25 },
  { x: 44.75, y: 0 },
];

function side(p: CourtPoint, degrees: 30 | 45): "left" | "front" | "right" {
  const angle = Math.atan2(p.x - C.basketX, p.y - C.basketY) * 180 / Math.PI;
  if (angle < -degrees) return "left";
  return angle > degrees ? "right" : "front";
}

/** Used only to assign whole mesh cells; runtime classification reads the mesh. */
function zoneForCell(p: CourtPoint): ShootingZoneId {
  if (pointInCourtPolygon(p, rimCircle)) return `rim_${side(p, 45)}`;
  if (p.x >= C.laneLeft && p.x <= C.laneRight && p.y >= 0 && p.y <= C.laneDepth) {
    if (p.x < C.laneLeft + 4) return "paint_left";
    return p.x >= C.laneRight - 4 ? "paint_right" : "paint_front";
  }
  if (pointInCourtPolygon(p, threePolygon)) {
    if (p.y <= C.baselineCutoff) return p.x < C.basketX ? "baseline_left" : "baseline_right";
    return `midrange_${side(p, 30)}`;
  }
  if (p.y <= C.cornerBaseline && (p.x <= C.cornerSideline || p.x >= C.width - C.cornerSideline)) {
    return p.x < C.basketX ? "corner3_left" : "corner3_right";
  }
  if (!pointInCourtPolygon(p, deepCircle)) return "deep3";
  const direction = side(p, 30);
  return direction === "front" ? "front3" : direction === "left" ? "wing3_left" : "wing3_right";
}

/** Liang–Barsky clip of a line segment to the portrait court rectangle. */
function clipSegment(segment: Segment): Segment | null {
  const { a, b } = segment;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const tests = [
    [-dx, a.x], [dx, C.width - a.x],
    [-dy, a.y], [dy, C.height - a.y],
  ] as const;
  for (const [p, q] of tests) {
    if (Math.abs(p) < EPS) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  const clipped = {
    a: { x: a.x + t0 * dx, y: a.y + t0 * dy },
    b: { x: a.x + t1 * dx, y: a.y + t1 * dy },
  };
  return distance(clipped.a, clipped.b) > EPS ? clipped : null;
}

function polygonSegments(points: CourtPoint[], closed: boolean): Segment[] {
  const segments: Segment[] = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const segment = clipSegment({ a: points[i]!, b: points[(i + 1) % points.length]! });
    if (segment) segments.push(segment);
  }
  return segments;
}

const horizontal = (y: number): Segment => ({ a: { x: 0, y }, b: { x: C.width, y } });
const lineThroughBasket = (slope: number): Segment | null => clipSegment({
  a: { x: -100, y: C.basketY - 125 * slope },
  b: { x: 150, y: C.basketY + 125 * slope },
});

const verticalXs = new Set<number>([
  0, C.width, 5.25, 44.75, C.laneLeft, C.laneLeft + 4, C.laneRight - 4, C.laneRight, C.basketX,
  C.cornerSideline, C.width - C.cornerSideline,
]);
const boundarySegments: Segment[] = [horizontal(0), horizontal(C.height)];
for (const [points, closed] of [[rimCircle, false], [deepCircle, false], [threePolygon, true]] as const) {
  for (const segment of polygonSegments(points, closed)) {
    verticalXs.add(segment.a.x);
    verticalXs.add(segment.b.x);
    if (Math.abs(segment.a.x - segment.b.x) > EPS) boundarySegments.push(segment);
  }
}
for (const y of [5.25, C.baselineCutoff, C.cornerBaseline, C.laneDepth]) boundarySegments.push(horizontal(y));
for (const slope of [-Math.sqrt(3), Math.sqrt(3), -1, 1]) {
  const segment = lineThroughBasket(slope);
  if (segment) {
    boundarySegments.push(segment);
    verticalXs.add(segment.a.x);
    verticalXs.add(segment.b.x);
  }
}

// Add every interior segment intersection so no two boundaries cross in a cell.
for (let i = 0; i < boundarySegments.length; i++) {
  const first = boundarySegments[i]!;
  const d1 = sub(first.b, first.a);
  for (let j = i + 1; j < boundarySegments.length; j++) {
    const second = boundarySegments[j]!;
    if (Math.max(Math.min(first.a.x, first.b.x), Math.min(second.a.x, second.b.x)) > Math.min(Math.max(first.a.x, first.b.x), Math.max(second.a.x, second.b.x)) + EPS) continue;
    const d2 = sub(second.b, second.a);
    const denominator = cross(d1, d2);
    if (Math.abs(denominator) < EPS) continue;
    const delta = sub(second.a, first.a);
    const t = cross(delta, d2) / denominator;
    const u = cross(delta, d1) / denominator;
    if (t > EPS && t < 1 - EPS && u > EPS && u < 1 - EPS) {
      verticalXs.add(clamp(first.a.x + t * d1.x, 0, C.width));
    }
  }
}

const xs = [...verticalXs].filter((x) => x >= -EPS && x <= C.width + EPS).sort((a, b) => a - b)
  .filter((x, index, all) => index === 0 || Math.abs(x - all[index - 1]!) > 1e-7)
  .map((x) => clamp(x, 0, C.width));

function yAt(segment: Segment, x: number): number {
  const t = (x - segment.a.x) / (segment.b.x - segment.a.x);
  return segment.a.y + t * (segment.b.y - segment.a.y);
}

function buildStrip(x0: number, x1: number): PartitionStrip {
  const mid = (x0 + x1) / 2;
  const boundaries = boundarySegments
    .filter((segment) => mid >= Math.min(segment.a.x, segment.b.x) - EPS && mid <= Math.max(segment.a.x, segment.b.x) + EPS)
    .map((segment) => ({ y0: yAt(segment, x0), y1: yAt(segment, x1), mid: yAt(segment, mid) }))
    .sort((a, b) => a.mid - b.mid)
    .filter((boundary, index, all) => index === 0 || Math.abs(boundary.mid - all[index - 1]!.mid) > 1e-7);
  const polygons: ZonePolygon[] = [];
  for (let index = 0; index < boundaries.length - 1; index++) {
    const upper = boundaries[index]!;
    const lower = boundaries[index + 1]!;
    if (lower.mid - upper.mid <= EPS) continue;
    const points = [
      { x: x0, y: upper.y0 }, { x: x1, y: upper.y1 },
      { x: x1, y: lower.y1 }, { x: x0, y: lower.y0 },
    ];
    if (polygonArea(points) <= EPS) continue;
    const zone = zoneForCell({ x: mid, y: (upper.mid + lower.mid) / 2 });
    polygons.push({ zone, points });
  }
  return { x0, x1, polygons };
}

const strips = xs.slice(0, -1).map((x, index) => buildStrip(x, xs[index + 1]!));

const ANCHORS: Record<ShootingZoneId, CourtPoint> = {
  rim_left: { x: 22.2, y: 4.1 }, rim_front: { x: 25, y: 8.2 }, rim_right: { x: 27.8, y: 4.1 },
  paint_left: { x: 21, y: 13 }, paint_front: { x: 25, y: 15.2 }, paint_right: { x: 29, y: 13 },
  midrange_left: { x: 11.8, y: 17.8 }, midrange_front: { x: 25, y: 23 }, midrange_right: { x: 38.2, y: 17.8 },
  baseline_left: { x: 11, y: 4.2 }, baseline_right: { x: 39, y: 4.2 },
  corner3_left: { x: 2.3, y: 7 }, corner3_right: { x: 47.7, y: 7 },
  wing3_left: { x: 7.2, y: 22 }, wing3_right: { x: 42.8, y: 22 }, front3: { x: 25, y: 27.8 }, deep3: { x: 25, y: 38.5 },
};

const svgPoint = (p: CourtPoint) => `${(p.x * C.svgScale).toFixed(3)},${(p.y * C.svgScale).toFixed(3)}`;
const zoneOrder = new Map(SHOOTING_ZONE_IDS.map((zone, index) => [zone, index]));

export const SHOOTING_ZONE_GEOMETRY: ZoneGeometry[] = SHOOTING_ZONE_IDS.map((zone) => {
  const polygons = strips.flatMap((strip) => strip.polygons.filter((polygon) => polygon.zone === zone));
  const path = polygons.map((polygon) => `M${polygon.points.map(svgPoint).join("L")}Z`).join("");
  return {
    zone,
    label: SHOOTING_ZONE_LABEL[zone],
    path,
    anchor: ANCHORS[zone],
    area: polygons.reduce((sum, polygon) => sum + polygonArea(polygon.points), 0),
  };
});

/** Exposed for exhaustive geometry tests and diagnostics, not a second model. */
export const SHOOTING_PARTITION = { strips, totalArea: C.width * C.height } as const;

/** One canonical classifier: locate one mesh strip, then its one owning cell. */
export function shootingZoneAtPortrait(point: CourtPoint): ShootingZoneId | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.x > C.width || point.y < 0 || point.y > C.height) return null;
  let low = 0;
  let high = strips.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (point.x >= strips[middle]!.x0) low = middle;
    else high = middle - 1;
  }
  const strip = strips[low]!;
  const matches = strip.polygons.filter((polygon) => pointInCourtPolygon(point, polygon.points));
  matches.sort((a, b) => {
    const anchorA = ANCHORS[a.zone];
    const anchorB = ANCHORS[b.zone];
    const distanceA = (point.x - anchorA.x) ** 2 + (point.y - anchorA.y) ** 2;
    const distanceB = (point.x - anchorB.x) ** 2 + (point.y - anchorB.y) ** 2;
    return distanceA - distanceB || zoneOrder.get(a.zone)! - zoneOrder.get(b.zone)!;
  });
  return matches[0]?.zone ?? null;
}

export function isThreePointZone(zone: ShootingZoneId): boolean {
  return zone === "corner3_left" || zone === "corner3_right" || zone === "wing3_left"
    || zone === "wing3_right" || zone === "front3" || zone === "deep3";
}

export function portraitToSvg(point: CourtPoint): CourtPoint {
  return { x: point.x * C.svgScale, y: point.y * C.svgScale };
}
