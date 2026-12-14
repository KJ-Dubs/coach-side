import { describe, expect, it } from "vitest";
import { buildShootingAnalytics, rankShootingZones, SHOOTING_ZONE_IDS, shootingZoneForPoint, type ShootingZoneId } from "./shootingZones";
import { shotValueOf } from "./stats";
import type { GameEvent } from "./types";

const at = (x: number, y: number, value: 2 | 3) => shootingZoneForPoint(y / 47, x / 50, value);
const shot = (id: string, overrides: Partial<GameEvent> = {}): GameEvent => ({
  id, game_id: "game", quarter: 1, clock_seconds: 0, player_id: "player", x: null, y: null,
  event_type: "MISS", result: "2PT", points: 0, zone: null, current_lineup: [], related_event_id: null,
  context: {}, created_at: "2026-12-14", ...overrides,
});

describe("17-zone shooting classification", () => {
  it.each([
    [[22,5.25,2],"rim_left"], [[25,8,2],"rim_front"], [[28,5.25,2],"rim_right"],
    [[18,12,2],"paint_left"], [[25,15,2],"paint_front"], [[32,12,2],"paint_right"],
    [[12,19.5,2],"midrange_left"], [[25,23,2],"midrange_front"], [[38,19.5,2],"midrange_right"],
    [[10,10,2],"baseline_left"], [[40,10,2],"baseline_right"],
    [[3,3,3],"corner3_left"], [[47,3,3],"corner3_right"],
    [[6,20,3],"wing3_left"], [[44,20,3],"wing3_right"], [[25,26,3],"front3"], [[25,32,3],"deep3"],
  ] as [number,number,number][] extends never ? never : [[number,number,2|3],ShootingZoneId][])("%o maps to %s", (point, expected) => {
    expect(at(...point)).toBe(expected);
  });

  it("defines exactly 11 two-point and 6 three-point zones", () => {
    expect(SHOOTING_ZONE_IDS).toHaveLength(17);
    expect(SHOOTING_ZONE_IDS.filter((zone) => zone.includes("3"))).toHaveLength(6);
    expect(new Set(SHOOTING_ZONE_IDS).size).toBe(17);
  });

  it("mirrors left/right and near/far baskets without changing sides", () => {
    const near = at(6,20,3);
    const far = shootingZoneForPoint(2 - 20/47, 6/50, 3);
    expect(far).toBe(near);
    expect(at(44,20,3)).toBe("wing3_right");
  });

  it("uses actual corrected shot value without changing canonical scoring", () => {
    const corrected = shot("corrected", { x: 25/47, y: 25/50, event_type: "MADE", points: 2, context: { shot_value: 3 } });
    expect(shotValueOf(corrected)).toBe(3);
    const analytics = buildShootingAnalytics([corrected]);
    expect(analytics.metrics.threeMade).toBe(1);
    expect(analytics.metrics.twoMade).toBe(0);
    expect(analytics.zones.find((zone) => zone.zone === "front3")?.metrics.fgMade).toBe(1);
  });

  it("keeps missing and invalid locations in global shooting but out of spatial denominators", () => {
    const analytics = buildShootingAnalytics([
      shot("missing", { event_type: "MADE", points: 2 }),
      shot("invalid", { x: 99, y: 0.5 }),
      shot("located", { x: 8/47, y: 25/50, event_type: "MADE", points: 2 }),
    ]);
    expect(analytics.metrics.fgAttempts).toBe(3);
    expect(analytics.locatedAttempts).toBe(1);
    expect(analytics.unlocatedAttempts).toBe(1);
    expect(analytics.invalidAttempts).toBe(1);
    expect(analytics.locationCoverage).toBeCloseTo(100/3);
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
    const events = Array.from({ length: 10 }, (_, index) => shot(`z${index}`, { x: 8/47, y: 25/50, event_type: index < 6 ? "MADE" : "MISS", points: index < 6 ? 2 : 0 }));
    const analytics = buildShootingAnalytics(events);
    expect(rankShootingZones(analytics)).toHaveLength(1);
    expect(rankShootingZones(analytics, "pps", 11)).toHaveLength(0);
    expect(rankShootingZones(analytics, "pps", 5)[0]?.zone).toBe("rim_front");
    expect(rankShootingZones(analytics, "pps", 5)[0]?.metrics.fgAttempts).toBe(10);
  });
});
