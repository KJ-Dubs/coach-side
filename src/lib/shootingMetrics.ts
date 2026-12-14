export const DEFAULT_TS_COEFFICIENT = 0.475;

export type TrueShootingConvention = "nba" | "college" | "high_school" | "custom";

export interface TrueShootingConfig {
  coefficient: number;
  convention: TrueShootingConvention;
  label: string;
}

export const TS_CONVENTIONS: Record<Exclude<TrueShootingConvention, "custom">, TrueShootingConfig> = {
  nba: { coefficient: 0.44, convention: "nba", label: "NBA coefficient (0.44)" },
  college: { coefficient: 0.475, convention: "college", label: "College coefficient (0.475)" },
  high_school: {
    coefficient: DEFAULT_TS_COEFFICIENT,
    convention: "high_school",
    label: "High-school approximation (0.475)",
  },
};

export interface ShootingTotals {
  twoMade: number;
  twoAttempts: number;
  threeMade: number;
  threeAttempts: number;
  ftMade: number;
  ftAttempts: number;
}

export interface ShootingMetrics extends ShootingTotals {
  fgMade: number;
  fgAttempts: number;
  fieldGoalPoints: number;
  totalPoints: number;
  fgPct: number | null;
  twoPct: number | null;
  threePct: number | null;
  ftPct: number | null;
  efgPct: number | null;
  tsPct: number | null;
  pps: number | null;
}

export const EMPTY_SHOOTING_TOTALS: ShootingTotals = {
  twoMade: 0,
  twoAttempts: 0,
  threeMade: 0,
  threeAttempts: 0,
  ftMade: 0,
  ftAttempts: 0,
};

function percentage(numerator: number, denominator: number): number | null {
  return denominator > 0 ? (numerator / denominator) * 100 : null;
}

export function trueShootingConfig(
  convention: TrueShootingConvention = "high_school",
  customCoefficient?: number,
): TrueShootingConfig {
  if (convention !== "custom") return TS_CONVENTIONS[convention];
  if (customCoefficient === undefined || !Number.isFinite(customCoefficient) || customCoefficient < 0) {
    throw new Error("A non-negative custom true-shooting coefficient is required.");
  }
  return {
    coefficient: customCoefficient,
    convention,
    label: `Custom coefficient (${customCoefficient})`,
  };
}

export function addShootingTotals(...rows: ShootingTotals[]): ShootingTotals {
  return rows.reduce<ShootingTotals>(
    (sum, row) => ({
      twoMade: sum.twoMade + row.twoMade,
      twoAttempts: sum.twoAttempts + row.twoAttempts,
      threeMade: sum.threeMade + row.threeMade,
      threeAttempts: sum.threeAttempts + row.threeAttempts,
      ftMade: sum.ftMade + row.ftMade,
      ftAttempts: sum.ftAttempts + row.ftAttempts,
    }),
    { ...EMPTY_SHOOTING_TOTALS },
  );
}

export function shootingMetrics(
  totals: ShootingTotals,
  config: TrueShootingConfig = TS_CONVENTIONS.high_school,
): ShootingMetrics {
  const fgMade = totals.twoMade + totals.threeMade;
  const fgAttempts = totals.twoAttempts + totals.threeAttempts;
  const fieldGoalPoints = totals.twoMade * 2 + totals.threeMade * 3;
  const totalPoints = fieldGoalPoints + totals.ftMade;
  const tsDenominator = 2 * (fgAttempts + config.coefficient * totals.ftAttempts);

  return {
    ...totals,
    fgMade,
    fgAttempts,
    fieldGoalPoints,
    totalPoints,
    fgPct: percentage(fgMade, fgAttempts),
    twoPct: percentage(totals.twoMade, totals.twoAttempts),
    threePct: percentage(totals.threeMade, totals.threeAttempts),
    ftPct: percentage(totals.ftMade, totals.ftAttempts),
    efgPct: fgAttempts > 0 ? ((fgMade + 0.5 * totals.threeMade) / fgAttempts) * 100 : null,
    tsPct: tsDenominator > 0 ? (totalPoints / tsDenominator) * 100 : null,
    pps: fgAttempts > 0 ? fieldGoalPoints / fgAttempts : null,
  };
}

export function formatShootingValue(value: number | null, digits = 1, suffix = ""): string {
  return value === null ? "—" : `${value.toFixed(digits)}${suffix}`;
}

export type ShootingMetricKey = "pps" | "fgPct" | "efgPct";
export type HeatBand = 0 | 1 | 2 | 3 | 4 | 5;

export const LOW_SAMPLE_ATTEMPTS = 5;
export const DEFAULT_ZONE_RANK_MIN_ATTEMPTS = 10;

export function isLowSample(attempts: number): boolean {
  return attempts > 0 && attempts < LOW_SAMPLE_ATTEMPTS;
}

export function shootingHeatBand(
  metric: ShootingMetricKey,
  value: number | null,
  attempts: number,
): HeatBand {
  if (attempts <= 0 || value === null) return 0;
  const thresholds = metric === "pps" ? [0.6, 0.9, 1.1, 1.3] : [30, 45, 55, 65];
  if (value < thresholds[0]!) return 1;
  if (value < thresholds[1]!) return 2;
  if (value < thresholds[2]!) return 3;
  if (value < thresholds[3]!) return 4;
  return 5;
}
