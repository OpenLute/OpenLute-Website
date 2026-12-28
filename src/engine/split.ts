/**
 * Centreline-split analysis for wide soundboard and bowl parts.
 * Grounded in the OpenLute FreeCAD bed-fit rules: usable XY is bed minus 2×margin,
 * parts may rotate about Z, and a body wider than the usable bed needs a
 * centreline split of SoundboardBottom/Top and BowlBottom/Top.
 * Pure TypeScript: no DOM.
 */
import type { LuteParams } from "./types";
import {
  DEFAULT_BED,
  DEFAULT_MARGIN,
  bestFootprint,
  estimateParts,
  needsCentrelineSplit,
  usableBed,
  type BedSize,
  type PartBox,
} from "./printability";

export const CENTRELINE_SPLIT_PARTS = [
  "SoundboardBottom",
  "SoundboardTop",
  "BowlBottom",
  "BowlTop",
] as const;

export type CentrelineSplitPartName = (typeof CENTRELINE_SPLIT_PARTS)[number];

/** Advisory threshold: larger lutes around this speaking length often outgrow a 305 mm bed. */
export const LARGE_LUTE_STRING_LENGTH_MM = 620;

export interface PartFitSnapshot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly fits: boolean;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly degrees: number;
  readonly overflowMm: number;
}

export interface SplitPartAnalysis {
  readonly name: CentrelineSplitPartName;
  readonly needsSplit: boolean;
  readonly unsplit: PartFitSnapshot;
  readonly half: PartFitSnapshot;
  readonly minBedWidthUnsplitMm: number;
}

export interface CentrelineSplitAnalysis {
  readonly needed: boolean;
  readonly reasons: readonly string[];
  readonly usable: { readonly x: number; readonly y: number; readonly z: number };
  readonly usableWidthMm: number;
  readonly bodyWidthMm: number;
  readonly stringLengthMm: number;
  readonly largeScaleHint: boolean;
  readonly overflowMm: number;
  readonly minBedWidthUnsplitMm: number;
  readonly halvesFit: boolean;
  readonly affectedParts: readonly CentrelineSplitPartName[];
  readonly parts: readonly SplitPartAnalysis[];
}

function isSplitPart(name: string): name is CentrelineSplitPartName {
  return (CENTRELINE_SPLIT_PARTS as readonly string[]).includes(name);
}

function overflowMm(
  fit: { readonly fits: boolean; readonly width: number; readonly depth: number },
  height: number,
  usable: { readonly x: number; readonly y: number; readonly z: number },
): number {
  if (fit.fits && height <= usable.z) {
    return 0;
  }
  return Math.max(fit.width - usable.x, fit.depth - usable.y, height - usable.z, 0);
}

function snapshot(
  size: { readonly x: number; readonly y: number; readonly z: number },
  cornersXY: PartBox["cornersXY"],
  usable: { readonly x: number; readonly y: number; readonly z: number },
): PartFitSnapshot {
  const fit = bestFootprint(cornersXY, [usable.x, usable.y]);
  const fits = fit.fits && size.z <= usable.z;
  return {
    x: size.x,
    y: size.y,
    z: size.z,
    fits,
    width: fit.width,
    depth: fit.depth,
    height: size.z,
    degrees: fit.degrees,
    overflowMm: overflowMm(fit, size.z, usable),
  };
}

function halfBox(part: PartBox): PartBox {
  const y = part.size.y / 2;
  return {
    name: part.name,
    size: { x: part.size.x, y, z: part.size.z },
    cornersXY: [
      [0, 0],
      [part.size.x, 0],
      [part.size.x, y],
      [0, y],
    ],
  };
}

/**
 * Smallest square bed edge that prints `part` unsplit, including margin on
 * both sides. The part may rotate about Z, so the limiting XY size is the
 * longer of the two footprint edges.
 */
export function minBedWidthUnsplit(part: PartBox, margin: number): number {
  return Math.max(part.size.x, part.size.y) + 2 * margin;
}

function partNeedsSplit(
  unsplit: PartFitSnapshot,
  half: PartFitSnapshot,
  bodyWidth: number,
  usableWidth: number,
): boolean {
  if (unsplit.fits) {
    return false;
  }
  if (bodyWidth > usableWidth) {
    return true;
  }
  return half.overflowMm + 1e-9 < unsplit.overflowMm;
}

/**
 * Detect whether the bowl and soundboard need a centreline split, then report
 * half-part dimensions, bed fit after the split, overflow, and the minimum
 * bed width that would print each part unsplit.
 */
export function analyzeCentrelineSplit(
  p: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
): CentrelineSplitAnalysis {
  const usable = usableBed(bed, margin);
  const usableWidthMm = Math.max(usable.x, usable.y);
  const boxes = estimateParts(p).filter((part) => isSplitPart(part.name));
  const parts: SplitPartAnalysis[] = [];

  for (const box of boxes) {
    if (!isSplitPart(box.name)) {
      continue;
    }
    const halved = halfBox(box);
    const unsplit = snapshot(box.size, box.cornersXY, usable);
    const half = snapshot(halved.size, halved.cornersXY, usable);
    parts.push({
      name: box.name,
      needsSplit: partNeedsSplit(unsplit, half, p.body_width, usableWidthMm),
      unsplit,
      half,
      minBedWidthUnsplitMm: minBedWidthUnsplit(box, margin),
    });
  }

  const affectedParts = parts
    .filter((part) => part.needsSplit)
    .map((part) => part.name);
  const widthSplit = needsCentrelineSplit(p.body_width, bed, margin);
  const needed = widthSplit || affectedParts.length > 0;
  const largeScaleHint = p.string_length > LARGE_LUTE_STRING_LENGTH_MM;
  const overflowMmValue = needed
    ? Math.max(
        p.body_width - usableWidthMm,
        0,
        ...parts.map((part) => part.unsplit.overflowMm),
      )
    : 0;
  const minBed = parts.reduce(
    (max, part) => Math.max(max, part.minBedWidthUnsplitMm),
    p.body_width + 2 * margin,
  );
  const halvesFit = parts.every((part) => part.half.fits);

  const reasons: string[] = [];
  if (needed) {
    if (p.body_width > usableWidthMm) {
      reasons.push(
        `body_width ${p.body_width} mm exceeds the usable bed width ${usableWidthMm} mm by ${(p.body_width - usableWidthMm).toFixed(1)} mm`,
      );
    }
    if (largeScaleHint) {
      reasons.push(
        `string_length ${p.string_length} mm is above the ${LARGE_LUTE_STRING_LENGTH_MM} mm large-lute advisory`,
      );
    }
    for (const part of parts) {
      if (!part.needsSplit) {
        continue;
      }
      reasons.push(
        `${part.name} unsplit ${part.unsplit.x.toFixed(1)} × ${part.unsplit.y.toFixed(1)} mm overflows by ${part.unsplit.overflowMm.toFixed(1)} mm; half ${part.half.x.toFixed(1)} × ${part.half.y.toFixed(1)} mm ${part.half.fits ? "fits" : `still overflows by ${part.half.overflowMm.toFixed(1)} mm`}`,
      );
    }
    reasons.push(
      `minimum bed width to print unsplit: ${minBed.toFixed(1)} mm (current bed ${bed[0]} mm, margin ${margin} mm)`,
    );
  }

  return {
    needed,
    reasons,
    usable,
    usableWidthMm,
    bodyWidthMm: p.body_width,
    stringLengthMm: p.string_length,
    largeScaleHint,
    overflowMm: overflowMmValue,
    minBedWidthUnsplitMm: minBed,
    halvesFit,
    affectedParts: needed
      ? affectedParts.length > 0
        ? affectedParts
        : [...CENTRELINE_SPLIT_PARTS]
      : [],
    parts,
  };
}
