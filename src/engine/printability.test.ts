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
  type PartBox,
  type Point2,
} from "./printability";
import { resolvePreset } from "./presets";

function partNamed(parts: readonly PartBox[], name: string): PartBox {
  const part = parts.find((item) => item.name === name);
  if (part === undefined) {
    throw new Error(`missing part ${name}`);
  }
  return part;
}

function span(points: readonly Point2[]): { x: number; y: number } {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return {
    x: Math.max(...xs) - Math.min(...xs),
    y: Math.max(...ys) - Math.min(...ys),
  };
}

function signedArea(points: readonly Point2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a === undefined || b === undefined) {
      continue;
    }
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function uniqueYsAtExtremeX(points: readonly Point2[], which: "min" | "max"): number[] {
  const xs = points.map((point) => point[0]);
  const target = which === "min" ? Math.min(...xs) : Math.max(...xs);
  return points
    .filter((point) => Math.abs(point[0] - target) < 1e-6)
    .map((point) => point[1]);
}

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

  it("builds curved multi-vertex body footprints instead of 4-corner boxes", () => {
    const params = computeParams();
    const parts = estimateParts(params);
    for (const name of [
      "SoundboardBottom",
      "SoundboardTop",
      "BowlBottom",
      "BowlTop",
    ] as const) {
      const part = partNamed(parts, name);
      expect(part.cornersXY.length).toBeGreaterThan(8);
      expect(signedArea(part.cornersXY)).toBeGreaterThan(1000);
      expect(part.size.y).toBe(params.body_width);
    }

    const bottom = partNamed(parts, "SoundboardBottom");
    expect(span(bottom.cornersXY).x).toBeCloseTo(params.soundboard_split_x, 6);
    expect(Math.min(...bottom.cornersXY.map((point) => point[0]))).toBeCloseTo(0, 6);
    expect(Math.max(...bottom.cornersXY.map((point) => point[0]))).toBeCloseTo(
      params.soundboard_split_x,
      6,
    );

    const top = partNamed(parts, "SoundboardTop");
    expect(Math.min(...top.cornersXY.map((point) => point[0]))).toBeCloseTo(
      params.soundboard_split_x,
      6,
    );
    expect(Math.max(...top.cornersXY.map((point) => point[0]))).toBeCloseTo(
      params.body_length,
      6,
    );

    const bowlTop = partNamed(parts, "BowlTop");
    expect(Math.max(...bowlTop.cornersXY.map((point) => point[0]))).toBeCloseTo(
      params.body_length + params.bowl_tip_run,
      6,
    );
    const tipYs = uniqueYsAtExtremeX(bowlTop.cornersXY, "max");
    expect(Math.max(...tipYs.map((y) => Math.abs(y)))).toBeLessThan(1);
  });

  it("uses tapered trapezoids for the neck, fretboard, and nut", () => {
    const params = computeParams();
    const parts = estimateParts(params);

    const neck = partNamed(parts, "Neck");
    expect(neck.cornersXY).toHaveLength(4);
    const neckStart = uniqueYsAtExtremeX(neck.cornersXY, "min");
    const neckEnd = uniqueYsAtExtremeX(neck.cornersXY, "max");
    expect(Math.max(...neckStart) - Math.min(...neckStart)).toBeCloseTo(
      params.neck_width_heel,
      6,
    );
    expect(Math.max(...neckEnd) - Math.min(...neckEnd)).toBeCloseTo(
      params.neck_width_end,
      6,
    );
    expect(params.neck_width_heel).toBeGreaterThan(params.neck_width_end);

    const fretboard = partNamed(parts, "Fretboard");
    expect(fretboard.cornersXY).toHaveLength(4);
    const fretStart = uniqueYsAtExtremeX(fretboard.cornersXY, "min");
    const fretEnd = uniqueYsAtExtremeX(fretboard.cornersXY, "max");
    expect(Math.max(...fretStart) - Math.min(...fretStart)).toBeCloseTo(
      2 * params.fretboard_half_start,
      6,
    );
    expect(Math.max(...fretEnd) - Math.min(...fretEnd)).toBeCloseTo(
      2 * params.fretboard_half_end,
      6,
    );

    const nut = partNamed(parts, "Nut");
    expect(nut.cornersXY).toHaveLength(4);
    const nutBack = uniqueYsAtExtremeX(nut.cornersXY, "min");
    const nutFront = uniqueYsAtExtremeX(nut.cornersXY, "max");
    expect(Math.max(...nutBack) - Math.min(...nutBack)).toBeCloseTo(
      2 * params.nut_half_back,
      6,
    );
    expect(Math.max(...nutFront) - Math.min(...nutFront)).toBeCloseTo(
      2 * params.nut_half_front,
      6,
    );
    expect(span(nut.cornersXY).x).toBeCloseTo(params.nut_length, 6);
  });

  it("keeps accurate silhouettes for the remaining ten printed parts", () => {
    const params = computeParams();
    const parts = estimateParts(params);
    expect(parts.map((part) => part.name)).toEqual([
      "SoundboardBottom",
      "SoundboardTop",
      "BowlBottom",
      "BowlTop",
      "Neck",
      "Pegbox",
      "Fretboard",
      "Nut",
      "BottomBrace1",
      "BottomBrace2",
      "BottomBrace3",
      "BottomBrace4",
      "TopBrace1",
      "TopBrace2",
      "SoundboardConnector",
      "StrapHandle",
    ]);

    const pegbox = partNamed(parts, "Pegbox");
    expect(pegbox.cornersXY.length).toBeGreaterThan(4);
    expect(span(pegbox.cornersXY).x).toBeCloseTo(params.pegbox_depth, 6);
    expect(span(pegbox.cornersXY).y).toBeCloseTo(params.pegbox_width, 6);
    expect(pegbox.size.z).toBe(params.pegbox_length);

    const connector = partNamed(parts, "SoundboardConnector");
    expect(span(connector.cornersXY).x).toBeCloseTo(params.connector_width, 6);
    expect(span(connector.cornersXY).y).toBeCloseTo(params.connector_length, 6);

    const strap = partNamed(parts, "StrapHandle");
    expect(strap.cornersXY.length).toBeGreaterThan(4);
    expect(span(strap.cornersXY).x).toBeCloseTo(params.strap_length, 6);
    expect(span(strap.cornersXY).y).toBeCloseTo(2 * params.strap_half_width, 6);

    for (const name of [
      "BottomBrace1",
      "BottomBrace2",
      "BottomBrace3",
      "BottomBrace4",
      "TopBrace1",
      "TopBrace2",
    ] as const) {
      const brace = partNamed(parts, name);
      expect(brace.cornersXY).toHaveLength(4);
      expect(signedArea(brace.cornersXY)).toBeGreaterThan(0);
      const edges = brace.cornersXY.map((point, index) => {
        const next = brace.cornersXY[(index + 1) % brace.cornersXY.length];
        if (next === undefined) {
          return 0;
        }
        return Math.hypot(next[0] - point[0], next[1] - point[1]);
      });
      const length = Math.max(...edges);
      const thickness = Math.min(...edges);
      const prefix = name
        .replace("BottomBrace", "bottom_brace")
        .replace("TopBrace", "top_brace");
      const expectedLength = params[`${prefix}_length` as keyof typeof params];
      expect(length).toBeCloseTo(expectedLength, 6);
      expect(thickness).toBeCloseTo(params.brace_thickness, 6);
    }

    const diagonal = partNamed(parts, "BottomBrace4");
    const axisAligned = diagonal.cornersXY.every(
      (point) =>
        Math.abs(point[0] - diagonal.cornersXY[0]![0]) < 1e-9 ||
        Math.abs(point[1] - diagonal.cornersXY[0]![1]) < 1e-9,
    );
    expect(axisAligned).toBe(false);
  });

  it("fits curved body parts from their true footprint, including Z rotation", () => {
    const params = computeParams();
    const usable = usableBed();
    const report = checkPrintability(params);
    const layout = layoutPrintPlates(params);
    for (const name of [
      "SoundboardBottom",
      "SoundboardTop",
      "BowlBottom",
      "BowlTop",
    ] as const) {
      const part = partNamed(estimateParts(params), name);
      const fit = bestFootprint(part.cornersXY, [usable.x, usable.y]);
      const reported = report.parts.find((item) => item.name === name);
      const placed = layout.parts.find((item) => item.name === name);
      expect(fit.fits).toBe(true);
      expect(reported?.width).toBeCloseTo(fit.width, 8);
      expect(reported?.depth).toBeCloseTo(fit.depth, 8);
      expect(reported?.degrees).toBe(fit.degrees);
      expect(placed?.cornersXY.length).toBe(part.cornersXY.length);
      expect(placed?.splitGuide).toHaveLength(2);
    }
  });
});
