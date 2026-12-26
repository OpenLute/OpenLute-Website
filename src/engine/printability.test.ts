import { describe, expect, it } from "vitest";
import { computeParams } from "./params";
import {
  DEFAULT_BED,
  DEFAULT_MARGIN,
  bestFootprint,
  checkPrintability,
  estimateParts,
  footprint,
  layoutPrintPlates,
  needsCentrelineSplit,
  usableBed,
} from "./printability";
import { resolvePreset } from "./presets";

describe("printability", () => {
  it("uses a 305×305×280 mm bed with a 3 mm margin", () => {
    expect(DEFAULT_BED).toEqual([305, 305, 280]);
    expect(DEFAULT_MARGIN).toBe(3);
    expect(usableBed()).toEqual({ x: 299, y: 299, z: 277 });
  });

  it("lets a long thin part fit by rotating about Z", () => {
    // 320 × 40 rectangle: too long on X, fits after a 90° turn on a 299 bed.
    const rect: [number, number][] = [
      [0, 0],
      [320, 0],
      [320, 40],
      [0, 40],
    ];
    const unrotated = footprint(rect, 0);
    expect(unrotated.width).toBeCloseTo(320, 10);
    expect(unrotated.depth).toBeCloseTo(40, 10);
    const fit = bestFootprint(rect, [299, 299]);
    expect(fit.fits).toBe(true);
    expect(fit.degrees).toBeGreaterThan(0);
    expect(Math.max(fit.width, fit.depth)).toBeLessThanOrEqual(299);
    expect(Math.min(fit.width, fit.depth)).toBeLessThanOrEqual(299);
  });

  it("reports the smallest overshoot when no Z rotation fits", () => {
    const square: [number, number][] = [
      [0, 0],
      [320, 0],
      [320, 320],
      [0, 320],
    ];
    const fit = bestFootprint(square, [299, 299]);
    expect(fit.fits).toBe(false);
    expect(fit.width).toBeGreaterThan(299);
  });

  it("estimates 16 printed parts for OL-R1", () => {
    expect(estimateParts(computeParams())).toHaveLength(16);
  });

  it.each(["R7", "R8", "R6-travel", "R7-travel", "R7-slim"] as const)(
    "%s fits the default bed",
    (name) => {
      const params = computeParams(resolvePreset(name).overrides);
      const report = checkPrintability(params);
      expect(report.fits).toBe(true);
      expect(report.warnings).toEqual([]);
    },
  );

  it("flags a wide body as needing a centreline split and failing the bed", () => {
    const params = computeParams({ body_width: 400 });
    expect(needsCentrelineSplit(params.body_width)).toBe(true);
    const report = checkPrintability(params);
    expect(report.fits).toBe(false);
    expect(report.needsCentrelineSplit).toBe(true);
    expect(report.warnings[0]).toMatch(/centreline split/);
    expect(report.problems.some((p) => p.includes("SoundboardBottom"))).toBe(true);
  });

  it("fails bed fit when a long body cannot rotate onto the bed", () => {
    const params = computeParams({ body_length: 640 });
    const report = checkPrintability(params);
    expect(report.fits).toBe(false);
    expect(report.needsCentrelineSplit).toBe(false);
  });

  it("packs every estimated part onto one or more plates with Z rotation", () => {
    const params = computeParams();
    const layout = layoutPrintPlates(params);
    expect(layout.parts).toHaveLength(16);
    expect(layout.plates).toBeGreaterThan(0);
    expect(layout.usable).toEqual({ x: 299, y: 299, z: 277 });
    for (const part of layout.parts) {
      expect(part.fits).toBe(true);
      expect(part.cornersXY.length).toBeGreaterThanOrEqual(4);
      expect(part.x).toBeGreaterThanOrEqual(DEFAULT_MARGIN);
      expect(part.y).toBeGreaterThanOrEqual(DEFAULT_MARGIN);
      expect(part.width).toBeGreaterThan(0);
      expect(part.depth).toBeGreaterThan(0);
    }
    const names = new Set(layout.parts.map((part) => part.name));
    expect(names.has("BowlBottom")).toBe(true);
    expect(names.has("SoundboardTop")).toBe(true);
    expect(names.has("Neck")).toBe(true);
    expect(names.has("Pegbox")).toBe(true);
  });

  it("opens another plate when a part cannot share the current shelf", () => {
    const params = computeParams({ body_width: 290 });
    const layout = layoutPrintPlates(params, [305, 305, 280], 3, 4);
    const plates = new Set(layout.parts.map((part) => part.plate));
    expect(plates.size).toBe(layout.plates);
    expect(layout.plates).toBeGreaterThan(1);
  });
});
