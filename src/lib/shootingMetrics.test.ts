import { describe, expect, it } from "vitest";
import {
  addShootingTotals,
  EMPTY_SHOOTING_TOTALS,
  formatShootingValue,
  shootingHeatBand,
  shootingMetrics,
  trueShootingConfig,
  TS_CONVENTIONS,
  type ShootingTotals,
} from "./shootingMetrics";

const totals = (overrides: Partial<ShootingTotals>): ShootingTotals => ({
  ...EMPTY_SHOOTING_TOTALS,
  ...overrides,
});

describe("shootingMetrics", () => {
  it("uses field-goal points for PPS and includes made free throws in TS", () => {
    const result = shootingMetrics(totals({ twoMade: 2, twoAttempts: 4, threeMade: 1, threeAttempts: 2, ftMade: 3, ftAttempts: 4 }));
    expect(result.fieldGoalPoints).toBe(7);
    expect(result.totalPoints).toBe(10);
    expect(result.pps).toBeCloseTo(7 / 6);
    expect(result.efgPct).toBeCloseTo(((3 + 0.5) / 6) * 100);
    expect(result.tsPct).toBeCloseTo((10 / (2 * (6 + 0.475 * 4))) * 100);
  });

  it("uses the explicit high-school approximation by default", () => {
    expect(TS_CONVENTIONS.high_school.coefficient).toBe(0.475);
    expect(TS_CONVENTIONS.high_school.label).toContain("approximation");
    expect(trueShootingConfig().label).toBe("High-school approximation (0.475)");
  });

  it("supports NBA, college and validated custom coefficients", () => {
    expect(trueShootingConfig("nba").coefficient).toBe(0.44);
    expect(trueShootingConfig("college").coefficient).toBe(0.475);
    expect(trueShootingConfig("custom", 0.46).coefficient).toBe(0.46);
    expect(() => trueShootingConfig("custom", -1)).toThrow();
  });

  it("returns unavailable metrics instead of zero when there are no attempts", () => {
    const empty = shootingMetrics(EMPTY_SHOOTING_TOTALS);
    expect(empty.fgPct).toBeNull();
    expect(empty.efgPct).toBeNull();
    expect(empty.tsPct).toBeNull();
    expect(empty.pps).toBeNull();
    expect(formatShootingValue(empty.pps)).toBe("—");
  });

  it("preserves a true zero percentage", () => {
    const result = shootingMetrics(totals({ twoAttempts: 3 }));
    expect(result.fgPct).toBe(0);
    expect(result.pps).toBe(0);
    expect(formatShootingValue(result.fgPct, 1, "%")).toBe("0.0%");
  });

  it("handles FT-only scoring without inventing field-goal attempts", () => {
    const result = shootingMetrics(totals({ ftMade: 2, ftAttempts: 2 }));
    expect(result.efgPct).toBeNull();
    expect(result.pps).toBeNull();
    expect(result.tsPct).toBeCloseTo((2 / (2 * 0.475 * 2)) * 100);
  });

  it("allows eFG above 100 percent", () => {
    const result = shootingMetrics(totals({ threeMade: 4, threeAttempts: 5 }));
    expect(result.efgPct).toBe(120);
  });

  it("aggregates makes and attempts instead of averaging percentages", () => {
    const first = totals({ twoMade: 1, twoAttempts: 1 });
    const second = totals({ twoMade: 0, twoAttempts: 9 });
    const aggregate = shootingMetrics(addShootingTotals(first, second));
    expect(aggregate.fgPct).toBe(10);
    expect(aggregate.fgPct).not.toBe(50);
  });

  it("uses fixed comparable PPS and percentage heat bands", () => {
    expect(shootingHeatBand("pps", null, 0)).toBe(0);
    expect(shootingHeatBand("pps", 0.59, 10)).toBe(1);
    expect(shootingHeatBand("pps", 0.6, 10)).toBe(2);
    expect(shootingHeatBand("pps", 0.9, 10)).toBe(3);
    expect(shootingHeatBand("pps", 1.1, 10)).toBe(4);
    expect(shootingHeatBand("pps", 1.3, 10)).toBe(5);
    expect(shootingHeatBand("efgPct", 29.9, 10)).toBe(1);
    expect(shootingHeatBand("fgPct", 65, 10)).toBe(5);
  });
});
