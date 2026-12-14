import { describe, expect, it } from "vitest";
import {
  pointInCourtPolygon,
  PORTRAIT_COURT,
  SHOOTING_PARTITION,
  SHOOTING_ZONE_GEOMETRY,
  SHOOTING_ZONE_IDS,
  shootingZoneAtPortrait,
  type ShootingZoneId,
} from "./shootingGeometry";

const mirror: Partial<Record<ShootingZoneId, ShootingZoneId>> = {
  rim_left: "rim_right", rim_right: "rim_left",
  paint_left: "paint_right", paint_right: "paint_left",
  midrange_left: "midrange_right", midrange_right: "midrange_left",
  baseline_left: "baseline_right", baseline_right: "baseline_left",
  corner3_left: "corner3_right", corner3_right: "corner3_left",
  wing3_left: "wing3_right", wing3_right: "wing3_left",
};

function stripAt(x: number) {
  let low = 0;
  let high = SHOOTING_PARTITION.strips.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (x >= SHOOTING_PARTITION.strips[middle]!.x0) low = middle;
    else high = middle - 1;
  }
  return SHOOTING_PARTITION.strips[low]!;
}

function pathLoops(d: string) {
  return d.split("Z").filter(Boolean).map((loop) => loop.replace(/^M/, "").split("L").map((pair) => {
    const [x, y] = pair.split(",").map(Number);
    return { x: x! / PORTRAIT_COURT.svgScale, y: y! / PORTRAIT_COURT.svgScale };
  }));
}
const inPath = (point: { x: number; y: number }, loops: { x: number; y: number }[][]) =>
  loops.filter((loop) => pointInCourtPolygon(point, loop)).length % 2 === 1;

describe("canonical 17-zone court partition", () => {
  it("renders each zone as merged exterior outlines whose even-odd fill matches the classifier", () => {
    const loops = SHOOTING_ZONE_GEOMETRY.map((geometry) => ({ zone: geometry.zone, loops: pathLoops(geometry.path) }));
    const cells = SHOOTING_PARTITION.strips.reduce((sum, strip) => sum + strip.polygons.length, 0);
    const loopCount = loops.reduce((sum, row) => sum + row.loops.length, 0);
    expect(loopCount).toBeLessThan(40); // not one loop per mesh cell
    expect(cells).toBeGreaterThan(loopCount * 10);
    for (let x = 0.113; x < PORTRAIT_COURT.width; x += 0.5) {
      for (let y = 0.127; y < PORTRAIT_COURT.height; y += 0.5) {
        const owners = loops.filter((row) => inPath({ x, y }, row.loops)).map((row) => row.zone);
        expect(owners).toEqual([shootingZoneAtPortrait({ x, y })]);
      }
    }
  });

  it("keeps front paint across the free-throw end and left/right paint wrapping the rim", () => {
    const area = (zone: ShootingZoneId) => SHOOTING_ZONE_GEOMETRY.find((row) => row.zone === zone)!.area;
    expect(area("paint_front")).toBeCloseTo(12 * 7, 5);
    expect(area("paint_left")).toBeCloseTo(area("paint_right"), 6);
    expect(area("paint_left")).toBeGreaterThan(20);
    for (const zone of ["paint_left", "paint_right", "paint_front"] as const) {
      expect(pathLoops(SHOOTING_ZONE_GEOMETRY.find((row) => row.zone === zone)!.path)).toHaveLength(1);
    }
  });

  it("covers a dense 50×47 grid with exactly one path cell and one classifier result", () => {
    let checked = 0;
    for (let x = 0.037; x < PORTRAIT_COURT.width; x += 0.2) {
      for (let y = 0.041; y < PORTRAIT_COURT.height; y += 0.2) {
        const point = { x, y };
        const owners = stripAt(x).polygons.filter((polygon) => pointInCourtPolygon(point, polygon.points));
        expect(owners).toHaveLength(1);
        expect(shootingZoneAtPortrait(point)).toBe(owners[0]!.zone);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(58000);
  });

  it("has 17 nonempty regions whose exact mesh areas sum to the whole court", () => {
    expect(SHOOTING_ZONE_GEOMETRY.map((geometry) => geometry.zone)).toEqual(SHOOTING_ZONE_IDS);
    for (const geometry of SHOOTING_ZONE_GEOMETRY) {
      expect(geometry.area).toBeGreaterThan(1);
      expect(geometry.path.startsWith("M")).toBe(true);
    }
    expect(SHOOTING_ZONE_GEOMETRY.reduce((sum, geometry) => sum + geometry.area, 0)).toBeCloseTo(50 * 47, 7);
  });

  it("is left/right symmetric by classification and area", () => {
    for (let x = 0.11; x < 25; x += 0.23) {
      for (let y = 0.13; y < 47; y += 0.21) {
        const left = shootingZoneAtPortrait({ x, y })!;
        const right = shootingZoneAtPortrait({ x: 50 - x, y });
        expect(right).toBe(mirror[left] ?? left);
      }
    }
    for (const geometry of SHOOTING_ZONE_GEOMETRY) {
      const reflected = mirror[geometry.zone];
      if (reflected) expect(geometry.area).toBeCloseTo(SHOOTING_ZONE_GEOMETRY.find((row) => row.zone === reflected)!.area, 7);
    }
  });

  it("keeps every label anchor inside its own nonzero-area region", () => {
    for (const geometry of SHOOTING_ZONE_GEOMETRY) {
      expect(shootingZoneAtPortrait(geometry.anchor)).toBe(geometry.zone);
    }
  });

  it("includes the outer boundary and resolves shared borders deterministically", () => {
    const boundaries = [
      { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 0, y: 47 }, { x: 50, y: 47 },
      { x: 25, y: 0 }, { x: 25, y: 47 }, { x: 19, y: 12 }, { x: 23, y: 12 },
      { x: 25, y: 25 }, { x: 25, y: 30.25 }, { x: 14, y: 14 }, { x: 36, y: 14 },
    ];
    for (const point of boundaries) {
      const first = shootingZoneAtPortrait(point);
      expect(first).not.toBeNull();
      expect(shootingZoneAtPortrait(point)).toBe(first);
    }
    expect(shootingZoneAtPortrait({ x: -0.01, y: 10 })).toBeNull();
    expect(shootingZoneAtPortrait({ x: 25, y: 47.01 })).toBeNull();
  });

  it("uses the real lane, corner lines, arc and deep circle for coherent known locations", () => {
    expect(shootingZoneAtPortrait({ x: 18.9, y: 12 })).toBe("midrange_left"); // outside the actual 12ft lane
    expect(shootingZoneAtPortrait({ x: 19.1, y: 11.8 })).toBe("paint_left");
    expect(shootingZoneAtPortrait({ x: 30.9, y: 11.8 })).toBe("paint_right");
    expect(shootingZoneAtPortrait({ x: 19.1, y: 12.2 })).toBe("paint_front");
    expect(shootingZoneAtPortrait({ x: 30.9, y: 18.9 })).toBe("paint_front");
    expect(shootingZoneAtPortrait({ x: 24.9, y: 11 })).toBe("paint_left"); // above the rim, below front paint
    expect(shootingZoneAtPortrait({ x: 25.1, y: 11 })).toBe("paint_right");
    expect(shootingZoneAtPortrait({ x: 5, y: 2 })).toBe("corner3_left"); // outside the straight corner segment
    expect(shootingZoneAtPortrait({ x: 5.5, y: 2 })).toBe("baseline_left");
    expect(shootingZoneAtPortrait({ x: 25, y: 24.9 })).toBe("midrange_front");
    expect(shootingZoneAtPortrait({ x: 25, y: 25.1 })).toBe("front3");
    expect(shootingZoneAtPortrait({ x: 25, y: 30.1 })).toBe("front3");
    expect(shootingZoneAtPortrait({ x: 25, y: 30.4 })).toBe("deep3");
  });
});
