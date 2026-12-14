import { describe, expect, it } from "vitest";
import { isThreePointZone, SHOOTING_ZONE_GEOMETRY } from "./shootingGeometry";
import { buildShootingAnalytics, foldToNearBasket, formatLocationCoverage, rankAllShootingZones, LEGACY_ZONE_GROUP, shootingZoneForEvent, rankShootingZones, SHOOTING_ZONE_IDS, shootingEventsForScope, shootingZoneForPoint, storedToPortrait } from "./shootingZones";
import { shotValueOf } from "./stats";
import type { GameEvent } from "./types";

const at = (x: number, y: number, value: 2 | 3 = 2) => shootingZoneForPoint(y / 47, x / 50, value);
const shot = (id: string, overrides: Partial<GameEvent> = {}): GameEvent => ({
  id, game_id: "game", quarter: 1, clock_seconds: 0, player_id: "player", x: null, y: null,
  event_type: "MISS", result: "2PT", points: 0, zone: null, current_lineup: [], related_event_id: null,
  context: {}, created_at: "2026-12-14", ...overrides,
});
const storedAt = (point: { x: number; y: number }) => ({ x: point.y / 47, y: point.x / 50 });

describe("shooting event scope", () => {
  const scopedShots = [
    shot("team-a-player-1", { game_id: "a-1", player_id: "a-shared-jersey" }),
    shot("team-a-player-2", { game_id: "a-2", player_id: "a-2" }),
    shot("team-b-same-jersey", { game_id: "b-1", player_id: "b-shared-jersey" }),
    shot("opponent", { game_id: "a-1", player_id: null, event_type: "OPP_SCORE" }),
  ];

  it("uses the whole selected team only when player scope is null", () => {
    expect(shootingEventsForScope(scopedShots, new Set(["a-1", "a-2"]), null).map((event) => event.id)).toEqual(["team-a-player-1", "team-a-player-2"]);
    expect(shootingEventsForScope(scopedShots, new Set(["a-1", "a-2"]), [])).toEqual([]);
  });

  it("never falls back to team data for one player or a selected group", () => {
    expect(shootingEventsForScope(scopedShots, new Set(["a-1", "a-2"]), ["a-shared-jersey"]).map((event) => event.id)).toEqual(["team-a-player-1"]);
    expect(shootingEventsForScope(scopedShots, new Set(["a-1", "a-2"]), ["a-shared-jersey", "a-2"]).map((event) => event.id)).toEqual(["team-a-player-1", "team-a-player-2"]);
  });

  it("keeps identical jersey identities on another team out of scope", () => {
    expect(shootingEventsForScope(scopedShots, new Set(["a-1", "a-2"]), ["a-shared-jersey"])).not.toContain(scopedShots[2]);
    expect(shootingEventsForScope(scopedShots, new Set(["b-1"]), ["b-shared-jersey"]).map((event) => event.id)).toEqual(["team-b-same-jersey"]);
  });
});

describe("17-zone shooting classification", () => {
  it("maps a known made/missed pair into every region and reconciles all totals", () => {
    const events = SHOOTING_ZONE_GEOMETRY.flatMap((geometry) => {
      const value = isThreePointZone(geometry.zone) ? 3 as const : 2 as const;
      const location = storedAt(geometry.anchor);
      return [
        shot(`${geometry.zone}-made`, { ...location, event_type: "MADE", result: `${value}PT`, points: value, context: { shot_value: value } }),
        shot(`${geometry.zone}-miss`, { ...location, result: `${value}PT`, context: { shot_value: value } }),
      ];
    });
    const analytics = buildShootingAnalytics(events);
    expect(events).toHaveLength(34);
    for (const geometry of SHOOTING_ZONE_GEOMETRY) {
      const zone = analytics.zones.find((row) => row.zone === geometry.zone)!;
      expect(zone.metrics.fgMade).toBe(1);
      expect(zone.metrics.fgAttempts).toBe(2);
      expect(zone.lowSample).toBe(true);
    }
    expect(analytics.metrics.fgMade).toBe(17);
    expect(analytics.metrics.fgAttempts).toBe(34);
    expect(analytics.metrics.twoAttempts).toBe(22);
    expect(analytics.metrics.threeAttempts).toBe(12);
    expect(analytics.locatedAttempts).toBe(34);
    expect(analytics.locationCoverage).toBe(100);
    expect(analytics.zones.reduce((sum, zone) => sum + zone.metrics.fgAttempts, 0)).toBe(analytics.metrics.fgAttempts);
    expect(analytics.zones.reduce((sum, zone) => sum + zone.metrics.fgMade, 0)).toBe(analytics.metrics.fgMade);
    expect(analytics.zones.reduce((sum, zone) => sum + zone.metrics.fieldGoalPoints, 0)).toBe(analytics.metrics.fieldGoalPoints);
    expect(analytics.zones.reduce((sum, zone) => sum + zone.attemptShare, 0)).toBeCloseTo(100);
  });

  it("defines exactly 11 two-point and 6 three-point regions", () => {
    expect(SHOOTING_ZONE_IDS).toHaveLength(17);
    expect(SHOOTING_ZONE_IDS.filter((zone) => isThreePointZone(zone))).toHaveLength(6);
    expect(new Set(SHOOTING_ZONE_IDS).size).toBe(17);
  });

  it("rotates both baskets 180° into one offensive left/right perspective", () => {
    const nearLeftCorner = { x: 3 / 47, y: 3 / 50 };
    const farSameOffensiveCorner = { x: 2 - 3 / 47, y: 1 - 3 / 50 };
    expect(storedToPortrait(nearLeftCorner.x, nearLeftCorner.y).x).toBeCloseTo(3);
    expect(storedToPortrait(nearLeftCorner.x, nearLeftCorner.y).y).toBeCloseTo(3);
    expect(storedToPortrait(farSameOffensiveCorner.x, farSameOffensiveCorner.y).x).toBeCloseTo(3);
    expect(storedToPortrait(farSameOffensiveCorner.x, farSameOffensiveCorner.y).y).toBeCloseTo(3);
    expect(shootingZoneForPoint(nearLeftCorner.x, nearLeftCorner.y)).toBe("corner3_left");
    expect(shootingZoneForPoint(farSameOffensiveCorner.x, farSameOffensiveCorner.y)).toBe("corner3_left");
    expect(shootingZoneForPoint(2 - 3 / 47, 3 / 50)).toBe("corner3_right");

    const nearLeftWing = { x: 22 / 47, y: 7.2 / 50 };
    expect(shootingZoneForPoint(nearLeftWing.x, nearLeftWing.y)).toBe("wing3_left");
    expect(shootingZoneForPoint(2 - nearLeftWing.x, 1 - nearLeftWing.y)).toBe("wing3_left");
  });

  it("never moves a physical region to match a corrected or conflicting shot value", () => {
    const inside = shot("inside-correction", { x: 8 / 47, y: 25 / 50, event_type: "MADE", points: 2, context: { shot_value: 3 } });
    const outside = shot("outside-conflict", { x: 26 / 47, y: 25 / 50, event_type: "MADE", points: 3, context: { shot_value: 2 } });
    expect(shotValueOf(inside)).toBe(3);
    expect(shotValueOf(outside)).toBe(2);
    expect(shootingZoneForPoint(inside.x!, inside.y!, 2)).toBe("rim_front");
    expect(shootingZoneForPoint(inside.x!, inside.y!, 3)).toBe("rim_front");
    const analytics = buildShootingAnalytics([inside, outside]);
    expect(analytics.zones.find((zone) => zone.zone === "rim_front")?.metrics.threeMade).toBe(1);
    expect(analytics.zones.find((zone) => zone.zone === "front3")?.metrics.twoMade).toBe(1);
    expect(analytics.metrics.threeMade).toBe(1);
    expect(analytics.metrics.twoMade).toBe(1);
    expect(analytics.metrics.fieldGoalPoints).toBe(5);
    expect(analytics.locationValueDiscrepancies).toBe(2);
  });

  it("keeps missing and invalid locations in global shooting but out of spatial denominators", () => {
    const analytics = buildShootingAnalytics([
      shot("missing", { event_type: "MADE", points: 2 }),
      shot("invalid", { x: 99, y: 0.5 }),
      shot("located", { x: 8 / 47, y: 25 / 50, event_type: "MADE", points: 2 }),
    ]);
    expect(analytics.metrics.fgAttempts).toBe(3);
    expect(analytics.locatedAttempts).toBe(1);
    expect(analytics.unlocatedAttempts).toBe(1);
    expect(analytics.invalidAttempts).toBe(1);
    expect(analytics.locationCoverage).toBeCloseTo(100 / 3);
    expect(analytics.zones.reduce((sum, zone) => sum + zone.metrics.fgAttempts, 0)).toBe(1);
  });

  it("handles no FGA and FT-only events as unavailable spatial data", () => {
    const analytics = buildShootingAnalytics([shot("ft", { event_type: "FT_MADE", points: 1 })]);
    expect(analytics.metrics.fgAttempts).toBe(0);
    expect(analytics.metrics.efgPct).toBeNull();
    expect(analytics.metrics.pps).toBeNull();
    expect(analytics.metrics.tsPct).not.toBeNull();
    expect(analytics.locationCoverage).toBeNull();
  });

  it("ranks pooled zone efficiency only after the minimum attempt threshold", () => {
    const events = Array.from({ length: 10 }, (_, index) => shot(`z${index}`, { x: 8 / 47, y: 25 / 50, event_type: index < 6 ? "MADE" : "MISS", points: index < 6 ? 2 : 0 }));
    const analytics = buildShootingAnalytics(events);
    expect(rankShootingZones(analytics)).toHaveLength(1);
    expect(rankShootingZones(analytics, "pps", 11)).toHaveLength(0);
    expect(rankShootingZones(analytics, "pps", 5)[0]?.zone).toBe("rim_front");
    expect(rankShootingZones(analytics, "pps", 5)[0]?.metrics.fgAttempts).toBe(10);
  });

  it("retains explicit examples at the rim, lane, midrange, corners, wings, top and deep", () => {
    expect(at(25, 8.1)).toBe("rim_front");
    expect(at(20, 3)).toBe("paint_left");
    expect(at(21.3, 10.6)).toBe("paint_left");
    expect(at(28.7, 10.6)).toBe("paint_right");
    expect(at(21, 13)).toBe("paint_front");
    expect(at(25, 18.5)).toBe("paint_front");
    expect(at(25, 23)).toBe("midrange_front");
    expect(at(11, 4.2)).toBe("baseline_left");
    expect(at(47.7, 7, 3)).toBe("corner3_right");
    expect(at(7.2, 22, 3)).toBe("wing3_left");
    expect(at(25, 27.8, 3)).toBe("front3");
    expect(at(25, 38.5, 3)).toBe("deep3");
  });
});

describe("both-basket reconciliation", () => {
  const near = [
    { x: 4 / 47, y: 25 / 50 },    // rim
    { x: 3 / 47, y: 2.5 / 50 },   // left corner 3
    { x: 22 / 47, y: 8 / 50 },    // left wing 3
  ];
  const mirror = (p: { x: number; y: number }) => ({ x: 2 - p.x, y: 1 - p.y });
  const events: GameEvent[] = [
    ...near.map((p, i) => shot(`n${i}`, { ...p, event_type: "MADE", points: shotValueOf(shot("t", p)) })),
    ...near.map((p, i) => shot(`f${i}`, { ...mirror(p), event_type: i === 0 ? "MADE" : "MISS" })),
    shot("unlocated", { event_type: "MADE", points: 3, result: "3PT" }),
    shot("invalid", { x: 2.4, y: 0.5 }),
    shot("rebound", { event_type: "REBOUND", x: 1.5, y: 0.5 }),
    shot("opp", { event_type: "OPP_MADE", x: 0.1, y: 0.5 }),
    shot("ft", { event_type: "FT_MADE", points: 1 }),
  ];

  it("far shots land in the same zones as their near mirror", () => {
    near.forEach((p) => expect(shootingZoneForEvent(shot("f", { ...mirror(p), event_type: "MADE" }))).toBe(shootingZoneForEvent(shot("n", { ...p, event_type: "MADE" }))));
    near.forEach((p) => expect(foldToNearBasket(mirror(p).x, mirror(p).y).x).toBeCloseTo(p.x));
  });

  it("near + far = located; overall FGA includes unlocated; no duplicates", () => {
    const scoped = shootingEventsForScope([...events, events[0]!], new Set(["game"]));
    const a = buildShootingAnalytics(scoped);
    expect(a.nearAttempts).toBe(3);
    expect(a.farAttempts).toBe(3);
    expect(a.locatedAttempts).toBe(6);
    expect(a.unlocatedAttempts + a.invalidAttempts).toBe(2);
    expect(a.metrics.fgAttempts).toBe(8);
    expect(a.metrics.fgMade).toBe(5);
    const zoneAtt = a.zones.reduce((n, z) => n + z.totals.twoAttempts + z.totals.threeAttempts, 0);
    expect(zoneAtt).toBe(a.locatedAttempts);
  });

  it("weights combined totals rather than averaging percentages", () => {
    const many = [
      ...Array.from({ length: 9 }, (_, i) => shot(`a${i}`, { x: 0.05, y: 0.5, event_type: "MISS" })),
      shot("a-made", { x: 0.05, y: 0.5, event_type: "MADE", points: 2 }),
      shot("b-made", { x: 1.95, y: 0.5, event_type: "MADE", points: 2 }),
    ];
    expect(buildShootingAnalytics(many).metrics.fgPct).toBeCloseTo((2 / 11) * 100);
  });

  it("legacy chips group every canonical zone and keep totals", () => {
    expect(new Set(SHOOTING_ZONE_IDS.map((z) => LEGACY_ZONE_GROUP[z])).size).toBe(7);
    const grouped = events.map(shootingZoneForEvent).filter(Boolean).length;
    expect(grouped).toBe(buildShootingAnalytics(events).locatedAttempts);
  });

  it("handles > 1000 scoped shots across games without loss", () => {
    const big = Array.from({ length: 2400 }, (_, i) => shot(`b${i}`, { game_id: `g${i % 12}`, x: i % 2 ? 1.9 : 0.1, y: 0.5, created_at: "2026-12-14T00:00:00Z" }));
    const a = buildShootingAnalytics(shootingEventsForScope(big, new Set(Array.from({ length: 12 }, (_, i) => `g${i}`))));
    expect(a.metrics.fgAttempts).toBe(2400);
    expect(a.nearAttempts + a.farAttempts).toBe(2400);
  });
});

describe("full zone ranking display", () => {
  it("lists all 17 zones: attempted ranked (0% included), zero-attempt zones last", () => {
    const events = [
      ...Array.from({ length: 3 }, (_, i) => shot(`r${i}`, { x: 8 / 47, y: 25 / 50, event_type: "MADE", points: 2 })),
      shot("m1", { x: 8 / 47, y: 25 / 50, event_type: "MISS", points: 0 }),
      shot("c1", { x: 3 / 47, y: 2 / 50, event_type: "MISS", points: 0 }),
    ];
    const { ranked, unattempted } = rankAllShootingZones(buildShootingAnalytics(events), "pps");
    expect(ranked.length + unattempted.length).toBe(17);
    expect(ranked).toHaveLength(2);
    expect(ranked[0]?.metrics.fgMade).toBe(3);
    expect(ranked[1]?.metrics.fgMade).toBe(0);
    expect(ranked[1]?.metrics.fgAttempts).toBe(1);
    expect(unattempted.every((z) => z.metrics.fgAttempts === 0)).toBe(true);
  });
  it("never rounds partial location coverage up to 100%", () => {
    expect(formatLocationCoverage(796, 797)).toBe("99.9%");
    expect(formatLocationCoverage(797, 797)).toBe("100%");
    expect(formatLocationCoverage(9999, 10000)).toBe("99.9%");
    expect(formatLocationCoverage(0, 0)).toBeNull();
  });
});

