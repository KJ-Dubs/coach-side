import { HALF_H_FT, HALF_W_FT } from "./court";
import {
  isThreePointZone,
  SHOOTING_ZONE_GEOMETRY,
  SHOOTING_ZONE_IDS,
  SHOOTING_ZONE_LABEL,
  shootingZoneAtPortrait,
  type ShootingZoneId,
} from "./shootingGeometry";
import { addShootingTotals, DEFAULT_ZONE_RANK_MIN_ATTEMPTS, EMPTY_SHOOTING_TOTALS, isLowSample, shootingMetrics, TS_CONVENTIONS, type ShootingMetricKey, type ShootingMetrics, type ShootingTotals, type TrueShootingConfig } from "./shootingMetrics";
import { isFieldGoal, isFreeThrow, isOppEvent, shotValueOf } from "./stats";
import type { GameEvent } from "./types";

export { SHOOTING_ZONE_GEOMETRY, SHOOTING_ZONE_IDS, SHOOTING_ZONE_LABEL } from "./shootingGeometry";
export type { ShootingZoneId } from "./shootingGeometry";

/**
 * GameDay stores fixed full-court coordinates: x=0..2 left→right, y=0..1
 * top→bottom. Rotate far-basket shots 180° so both ends use the same offensive
 * left/right perspective; this is deliberately not a distance-only mirror.
 */
export function storedToPortrait(x: number, y: number) {
  return x > 1
    ? { x: (1 - y) * HALF_H_FT, y: (2 - x) * HALF_W_FT }
    : { x: y * HALF_H_FT, y: x * HALF_W_FT };
}

/** Fold a far-basket point onto the near basket: same 180° rotation as storedToPortrait. */
export function foldToNearBasket(x: number, y: number) {
  return x > 1 ? { x: 2 - x, y: 1 - y } : { x, y };
}

/** Canonical 17 zones grouped into the legacy seven chip labels. */
export const LEGACY_ZONE_GROUP: Record<ShootingZoneId, "rim" | "paint" | "midrange" | "corner3" | "wing3" | "top3" | "deep3"> = {
  rim_left: "rim", rim_front: "rim", rim_right: "rim",
  paint_left: "paint", paint_front: "paint", paint_right: "paint",
  midrange_left: "midrange", midrange_front: "midrange", midrange_right: "midrange",
  baseline_left: "midrange", baseline_right: "midrange",
  corner3_left: "corner3", corner3_right: "corner3",
  wing3_left: "wing3", wing3_right: "wing3", front3: "top3", deep3: "deep3",
} as Record<ShootingZoneId, "rim" | "paint" | "midrange" | "corner3" | "wing3" | "top3" | "deep3">;

export function validStoredCoordinate(x: number | null, y: number | null): x is number {
  return x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 2 && y >= 0 && y <= 1;
}

/**
 * Scope every shooting surface by stable event/game/player IDs. null means the
 * whole selected team; an empty list deliberately selects no player events.
 */
export function shootingEventsForScope(
  events: GameEvent[],
  gameIds: ReadonlySet<string>,
  playerIds: readonly string[] | null = null,
): GameEvent[] {
  const players = playerIds === null ? null : new Set(playerIds);
  return events.filter((event) =>
    gameIds.has(event.game_id)
    && !isOppEvent(event)
    && (players === null || (event.player_id !== null && players.has(event.player_id)))
  );
}

/**
 * The physical mesh alone selects a region. The optional legacy value argument
 * remains for call compatibility but never moves a shot between regions.
 * Recorded/corrected shot value still controls makes, points, eFG, TS and PPS.
 */
export function shootingZoneForPoint(x: number, y: number, _value?: 2 | 3): ShootingZoneId | null {
  if (!validStoredCoordinate(x, y)) return null;
  return shootingZoneAtPortrait(storedToPortrait(x, y));
}

export function shootingZoneForEvent(event: GameEvent): ShootingZoneId | null {
  if (!isFieldGoal(event) || !validStoredCoordinate(event.x, event.y)) return null;
  return shootingZoneForPoint(event.x, event.y as number);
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
  /** Located attempts at the stored near (x≤1) and far (x>1) basket; sum = locatedAttempts. */
  nearAttempts: number;
  farAttempts: number;
  locationCoverage: number | null;
  /** Physical region says 2/3 but the authoritative recorded value disagrees. */
  locationValueDiscrepancies: number;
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
  let nearAttempts = 0;
  let farAttempts = 0;
  let locationValueDiscrepancies = 0;
  for (const event of unique) {
    if (!isFieldGoal(event)) continue;
    const hasBoth = event.x !== null && event.y !== null;
    if (!hasBoth) unlocatedAttempts++;
    else if (!validStoredCoordinate(event.x, event.y)) invalidAttempts++;
    const zone = shootingZoneForEvent(event);
    if (!zone) continue;
    if ((shotValueOf(event) === 3) !== isThreePointZone(zone)) locationValueDiscrepancies++;
    byZone.get(zone)?.push(shootingTotalsFromEvents([event]));
    locatedAttempts++;
    if ((event.x as number) > 1) farAttempts++; else nearAttempts++;
  }
  const spatialAttempts = locatedAttempts + unlocatedAttempts + invalidAttempts;
  const zones = SHOOTING_ZONE_GEOMETRY.map((geometry) => {
    const zoneTotals = addShootingTotals(...(byZone.get(geometry.zone) ?? []));
    return {
      zone: geometry.zone,
      label: geometry.label,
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
    nearAttempts,
    farAttempts,
    locationCoverage: spatialAttempts > 0 ? (locatedAttempts / spatialAttempts) * 100 : null,
    locationValueDiscrepancies,
  };
}

/** All canonical zones for display: attempted zones ranked by metric (0% included), then zero-attempt zones (N/A) last. */
export function rankAllShootingZones(analytics: ShootingAnalytics, metric: ShootingMetricKey = "pps"): { ranked: ZoneShooting[]; unattempted: ZoneShooting[] } {
  const ranked = analytics.zones
    .filter((zone) => zone.metrics.fgAttempts > 0)
    .sort((a, b) => (b.metrics[metric] ?? 0) - (a.metrics[metric] ?? 0) || b.metrics.fgAttempts - a.metrics.fgAttempts || a.zone.localeCompare(b.zone));
  const unattempted = analytics.zones.filter((zone) => zone.metrics.fgAttempts === 0);
  return { ranked, unattempted };
}

/** Location coverage text with one decimal; never rounds up to 100% unless every attempt is located. */
export function formatLocationCoverage(located: number, total: number): string | null {
  if (total <= 0) return null;
  if (located >= total) return "100%";
  const pct = Math.round((located / total) * 1000) / 10;
  return `${Math.min(pct, 99.9).toFixed(1)}%`;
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
