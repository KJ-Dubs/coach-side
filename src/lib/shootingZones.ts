import { BASKET_FT, HALF_H_FT, HALF_W_FT } from "./court";
import { addShootingTotals, DEFAULT_ZONE_RANK_MIN_ATTEMPTS, EMPTY_SHOOTING_TOTALS, isLowSample, shootingMetrics, TS_CONVENTIONS, type ShootingMetricKey, type ShootingMetrics, type ShootingTotals, type TrueShootingConfig } from "./shootingMetrics";
import { isFieldGoal, isFreeThrow, shotValueOf } from "./stats";
import type { GameEvent } from "./types";

export const SHOOTING_ZONE_IDS = [
  "rim_left","rim_front","rim_right",
  "paint_left","paint_front","paint_right",
  "midrange_left","midrange_front","midrange_right",
  "baseline_left","baseline_right",
  "corner3_left","corner3_right","wing3_left","wing3_right","front3","deep3",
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

/** Portrait analytical court: basket at (25, 5.25), x=0..50, y=0..47 feet. */
export function storedToPortrait(x: number, y: number) {
  const halfX = x > 1 ? 2 - x : x;
  return { x: y * HALF_H_FT, y: halfX * HALF_W_FT };
}

export function validStoredCoordinate(x: number | null, y: number | null): x is number {
  return x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 2 && y >= 0 && y <= 1;
}

function sideByAngle(x: number, y: number, frontDegrees: number): "left" | "front" | "right" {
  const angle = Math.atan2(x - BASKET_FT.y, y - BASKET_FT.x) * 180 / Math.PI;
  if (angle < -frontDegrees) return "left";
  return angle > frontDegrees ? "right" : "front";
}

/**
 * Read-only analytical zones. The recorded/corrected shot value selects the
 * 2PT or 3PT family; geometry only selects the precise region and never score.
 * Normal zone boundaries use the existing 19.75ft HS arc, 4.5ft rim, 16x19ft
 * analytical paint and 25ft deep threshold. Left/right are screen left/right
 * with the basket at top; far-basket shots mirror into the same attacking half.
 */
export function shootingZoneForPoint(x: number, y: number, value: 2 | 3): ShootingZoneId | null {
  if (!validStoredCoordinate(x, y)) return null;
  const p = storedToPortrait(x, y);
  const distance = Math.hypot(p.x - BASKET_FT.y, p.y - BASKET_FT.x);
  if (value === 3) {
    if (p.y <= 14 && (p.x <= 14 || p.x >= 36)) return p.x < BASKET_FT.y ? "corner3_left" : "corner3_right";
    if (distance > 25) return "deep3";
    const side = sideByAngle(p.x, p.y, 30);
    return side === "front" ? "front3" : side === "left" ? "wing3_left" : "wing3_right";
  }
  if (distance <= 4.5) return `rim_${sideByAngle(p.x, p.y, 45)}` as ShootingZoneId;
  const inPaint = p.y <= 19 && Math.abs(p.x - BASKET_FT.y) <= 8;
  if (inPaint) return `paint_${sideByAngle(p.x, p.y, 45)}` as ShootingZoneId;
  if (p.y <= 19) return p.x < BASKET_FT.y ? "baseline_left" : "baseline_right";
  return `midrange_${sideByAngle(p.x, p.y, 30)}` as ShootingZoneId;
}

export function shootingZoneForEvent(event: GameEvent): ShootingZoneId | null {
  if (!isFieldGoal(event) || !validStoredCoordinate(event.x, event.y)) return null;
  return shootingZoneForPoint(event.x, event.y as number, shotValueOf(event));
}

export interface ZoneShooting {
  zone: ShootingZoneId;
  label: string;
  totals: ShootingTotals;
  metrics: ShootingMetrics;
  lowSample: boolean;
  attemptShare: number;
}

export interface ShootingAnalytics {
  totals: ShootingTotals;
  metrics: ShootingMetrics;
  zones: ZoneShooting[];
  locatedAttempts: number;
  unlocatedAttempts: number;
  invalidAttempts: number;
  locationCoverage: number | null;
}

export function shootingTotalsFromEvents(events: GameEvent[]): ShootingTotals {
  const totals = { ...EMPTY_SHOOTING_TOTALS };
  for (const event of events) {
    const made = event.event_type === "MADE" || event.event_type === "FT_MADE";
    if (isFieldGoal(event)) {
      if (shotValueOf(event) === 3) {
        totals.threeAttempts++;
        if (made) totals.threeMade++;
      } else {
        totals.twoAttempts++;
        if (made) totals.twoMade++;
      }
    } else if (isFreeThrow(event)) {
      totals.ftAttempts++;
      if (made) totals.ftMade++;
    }
  }
  return totals;
}

export function buildShootingAnalytics(
  events: GameEvent[],
  config: TrueShootingConfig = TS_CONVENTIONS.high_school,
): ShootingAnalytics {
  const unique = [...new Map(events.map((event) => [event.id, event])).values()];
  const totals = shootingTotalsFromEvents(unique);
  const byZone = new Map<ShootingZoneId, ShootingTotals[]>(SHOOTING_ZONE_IDS.map((zone) => [zone, []]));
  let locatedAttempts = 0;
  let unlocatedAttempts = 0;
  let invalidAttempts = 0;
  for (const event of unique) {
    if (!isFieldGoal(event)) continue;
    const hasBoth = event.x !== null && event.y !== null;
    if (!hasBoth) unlocatedAttempts++;
    else if (!validStoredCoordinate(event.x, event.y)) invalidAttempts++;
    const zone = shootingZoneForEvent(event);
    if (!zone) continue;
    const zoneTotals = shootingTotalsFromEvents([event]);
    byZone.get(zone)?.push(zoneTotals);
    locatedAttempts++;
  }
  const spatialAttempts = locatedAttempts + unlocatedAttempts + invalidAttempts;
  const zones = SHOOTING_ZONE_IDS.map((zone) => {
    const zoneTotals = addShootingTotals(...(byZone.get(zone) ?? []));
    return {
      zone,
      label: SHOOTING_ZONE_LABEL[zone],
      totals: zoneTotals,
      metrics: shootingMetrics(zoneTotals, config),
      lowSample: isLowSample(zoneTotals.twoAttempts + zoneTotals.threeAttempts),
      attemptShare: totals.twoAttempts + totals.threeAttempts > 0
        ? ((zoneTotals.twoAttempts + zoneTotals.threeAttempts) / (totals.twoAttempts + totals.threeAttempts)) * 100
        : 0,
    };
  });
  return {
    totals,
    metrics: shootingMetrics(totals, config),
    zones,
    locatedAttempts,
    unlocatedAttempts,
    invalidAttempts,
    locationCoverage: spatialAttempts > 0 ? (locatedAttempts / spatialAttempts) * 100 : null,
  };
}

export function rankShootingZones(
  analytics: ShootingAnalytics,
  metric: ShootingMetricKey = "pps",
  minimumAttempts = DEFAULT_ZONE_RANK_MIN_ATTEMPTS,
): ZoneShooting[] {
  return analytics.zones
    .filter((zone) => zone.metrics.fgAttempts >= minimumAttempts && zone.metrics[metric] !== null)
    .sort((a, b) => (b.metrics[metric] ?? -Infinity) - (a.metrics[metric] ?? -Infinity) || b.metrics.fgAttempts - a.metrics.fgAttempts || a.zone.localeCompare(b.zone));
}
