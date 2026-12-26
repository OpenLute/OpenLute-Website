import { describe, expect, it } from "vitest";
import { computeParams } from "./params";
import { estimateParts } from "./printability";
import { resolvePreset } from "./presets";
import {
  CENTRELINE_SPLIT_PARTS,
  LARGE_LUTE_STRING_LENGTH_MM,
  analyzeCentrelineSplit,
  minBedWidthUnsplit,
} from "./split";

describe("centreline-split analysis", () => {
  it.each(["R7", "R8", "R6-travel", "R7-travel", "R7-slim"] as const)(
    "%s prints as a single piece on the default bed",
    (name) => {
      const params = computeParams(resolvePreset(name).overrides);
      const analysis = analyzeCentrelineSplit(params);
      expect(analysis.needed).toBe(false);
      expect(analysis.affectedParts).toEqual([]);
      expect(analysis.reasons).toEqual([]);
      expect(analysis.halvesFit).toBe(true);
      expect(analysis.parts).toHaveLength(4);
      expect(analysis.parts.every((part) => part.unsplit.fits)).toBe(true);
    },
  );

  it("flags a 400 mm body and reports half-part fit plus unsplit bed width", () => {
    const params = computeParams({ body_width: 400 });
    const analysis = analyzeCentrelineSplit(params);
    expect(analysis.needed).toBe(true);
    expect(analysis.affectedParts).toEqual([...CENTRELINE_SPLIT_PARTS]);
    expect(analysis.bodyWidthMm).toBe(400);
    expect(analysis.usableWidthMm).toBe(299);
    expect(analysis.overflowMm).toBeCloseTo(101, 10);
    expect(analysis.minBedWidthUnsplitMm).toBeGreaterThanOrEqual(406);
    expect(analysis.reasons[0]).toMatch(/body_width 400 mm exceeds/);

    for (const part of analysis.parts) {
      expect(part.needsSplit).toBe(true);
      expect(part.unsplit.fits).toBe(false);
      expect(part.unsplit.y).toBe(400);
      expect(part.half.y).toBe(200);
      expect(part.half.fits).toBe(true);
      expect(part.half.overflowMm).toBe(0);
      const box = estimateParts(params).find((item) => item.name === part.name);
      expect(box).toBeDefined();
      if (box !== undefined) {
        expect(part.minBedWidthUnsplitMm).toBe(minBedWidthUnsplit(box, 3));
      }
    }
    expect(analysis.halvesFit).toBe(true);
  });

  it("requires a centreline split when the bed shrinks to 220×220 mm", () => {
    const params = computeParams();
    const analysis = analyzeCentrelineSplit(params, [220, 220, 220], 3);
    expect(analysis.needed).toBe(true);
    expect(analysis.usableWidthMm).toBe(214);
    expect(analysis.bodyWidthMm).toBe(291.6);
    expect(analysis.overflowMm).toBeCloseTo(291.6 - 214, 10);
    expect(analysis.affectedParts).toEqual([...CENTRELINE_SPLIT_PARTS]);
    for (const part of analysis.parts) {
      expect(part.half.y).toBeCloseTo(145.8, 10);
      expect(part.minBedWidthUnsplitMm).toBeGreaterThan(220);
    }
  });

  it("does not request a centreline split when only body length overflows", () => {
    const params = computeParams({ body_length: 640 });
    const analysis = analyzeCentrelineSplit(params);
    expect(analysis.needed).toBe(false);
    expect(analysis.affectedParts).toEqual([]);
    expect(analysis.parts.some((part) => !part.unsplit.fits)).toBe(true);
  });

  it("records the 620 mm string-length advisory without splitting a fitting body", () => {
    const params = computeParams({ string_length: 630 });
    const analysis = analyzeCentrelineSplit(params);
    expect(params.string_length).toBe(630);
    expect(analysis.largeScaleHint).toBe(true);
    expect(LARGE_LUTE_STRING_LENGTH_MM).toBe(620);
    expect(analysis.needed).toBe(false);
  });
});
