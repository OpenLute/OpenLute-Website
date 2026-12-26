/**
 * Print-bed fit from estimated part bounding boxes, with Z rotation.
 * Bed-fit math matches openlute-freecad `openlute/printability.py`.
 * Part sizes are estimated from derived parameters (no STL / FreeCAD here).
 */
import type { LuteParams } from "./types";

export const DEFAULT_BED = [305, 305, 280] as const;
export const DEFAULT_MARGIN = 3;

export type BedSize = readonly [number, number, number];
export type Point2 = readonly [number, number];
export type Point3 = readonly [number, number, number];

export interface PartBox {
  readonly name: string;
  readonly size: { readonly x: number; readonly y: number; readonly z: number };
  readonly cornersXY: readonly Point2[];
}

export interface PartFit {
  readonly name: string;
  readonly fits: boolean;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly degrees: number;
}

export interface PrintabilityReport {
  readonly fits: boolean;
  readonly needsCentrelineSplit: boolean;
  readonly usable: { readonly x: number; readonly y: number; readonly z: number };
  readonly parts: readonly PartFit[];
  readonly problems: readonly string[];
  readonly warnings: readonly string[];
}

export function usableBed(
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
): { x: number; y: number; z: number } {
  return {
    x: bed[0] - 2 * margin,
    y: bed[1] - 2 * margin,
    z: bed[2] - margin,
  };
}

function cross(o: Point2, a: Point2, b: Point2): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/** Convex hull of 2D points (Andrew's monotone chain), counter-clockwise. */
export function hull(pointsXY: readonly Point2[]): Point2[] {
  const pts = [...new Map(pointsXY.map((p) => [`${p[0]},${p[1]}`, p])).values()].sort(
    (a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]),
  );
  if (pts.length <= 2) {
    return pts;
  }

  const lower: Point2[] = [];
  for (const p of pts) {
    while (lower.length >= 2) {
      const a = lower[lower.length - 2];
      const b = lower[lower.length - 1];
      if (a === undefined || b === undefined || cross(a, b, p) > 0) {
        break;
      }
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point2[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    if (p === undefined) {
      continue;
    }
    while (upper.length >= 2) {
      const a = upper[upper.length - 2];
      const b = upper[upper.length - 1];
      if (a === undefined || b === undefined || cross(a, b, p) > 0) {
        break;
      }
      upper.pop();
    }
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Axis-aligned (width, depth) after rotating by `degrees` about Z. */
export function footprint(
  pointsXY: readonly Point2[],
  degrees: number,
): { width: number; depth: number } {
  const rad = (degrees * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pointsXY) {
    const xr = x * c - y * s;
    const yr = x * s + y * c;
    minX = Math.min(minX, xr);
    maxX = Math.max(maxX, xr);
    minY = Math.min(minY, yr);
    maxY = Math.max(maxY, yr);
  }
  return { width: maxX - minX, depth: maxY - minY };
}

export interface BestFootprint {
  readonly fits: boolean;
  readonly width: number;
  readonly depth: number;
  readonly degrees: number;
}

/**
 * Best whole-degree Z rotation. The first rotation that fits wins; if none
 * fits, the one with the smallest overshoot is reported.
 */
export function bestFootprint(
  pointsXY: readonly Point2[],
  usableXY: readonly [number, number],
): BestFootprint {
  const pts = hull(pointsXY);
  const ux = usableXY[0];
  const uy = usableXY[1];
  let best: { over: number; width: number; depth: number; degrees: number } | undefined;
  for (let degrees = 0; degrees < 180; degrees += 1) {
    const { width, depth } = footprint(pts, degrees);
    const over = Math.max(width - ux, 0) + Math.max(depth - uy, 0);
    if (over === 0) {
      return { fits: true, width, depth, degrees };
    }
    if (best === undefined || over < best.over) {
      best = { over, width, depth, degrees };
    }
  }
  if (best === undefined) {
    return { fits: false, width: 0, depth: 0, degrees: 0 };
  }
  return {
    fits: false,
    width: best.width,
    depth: best.depth,
    degrees: best.degrees,
  };
}

function box(name: string, x: number, y: number, z: number): PartBox {
  return {
    name,
    size: { x, y, z },
    cornersXY: [
      [0, 0],
      [x, 0],
      [x, y],
      [0, y],
    ],
  };
}

function braceBox(p: LuteParams, prefix: string, name: string): PartBox {
  const cx = p[`${prefix}_x` as keyof LuteParams];
  const cy = p[`${prefix}_y` as keyof LuteParams];
  const angle = p[`${prefix}_angle` as keyof LuteParams];
  const length = p[`${prefix}_length` as keyof LuteParams];
  const a = (angle * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const nx = -uy;
  const ny = ux;
  const hl = length / 2;
  const ht = p.brace_thickness / 2;
  const corners: Point2[] = [];
  for (const s of [-hl, hl]) {
    for (const t of [ht, -ht]) {
      corners.push([cx + ux * s + nx * t, cy + uy * s + ny * t]);
    }
  }
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    name,
    size: { x: maxX - minX, y: maxY - minY, z: p.brace_height },
    cornersXY: corners,
  };
}

/**
 * Conservative AABB estimates for the 16 printed parts, in the as-built
 * orientation (Z rotation is applied later by the bed-fit check).
 */
export function estimateParts(p: LuteParams): PartBox[] {
  const boardZ = p.soundboard_thickness + p.brace_height;
  const bowlZ = p.body_width / 2 + p.bowl_wall;
  const neckZ = p.neck_base_z + Math.max(p.neck_height_heel, p.neck_height_end);
  const nut = {
    x: p.nut_length,
    y: 2 * Math.max(p.nut_half_back, p.nut_half_front),
    z: p.nut_height + p.fretboard_thickness,
  };

  return [
    box("SoundboardBottom", p.soundboard_split_x, p.body_width, boardZ),
    box(
      "SoundboardTop",
      p.body_length - p.soundboard_split_x,
      p.body_width,
      boardZ + p.bridge_height,
    ),
    box("BowlBottom", p.bowl_split_x, p.body_width, bowlZ),
    box(
      "BowlTop",
      p.body_length + p.bowl_tip_run - p.bowl_split_x,
      p.body_width,
      bowlZ,
    ),
    box("Neck", p.neck_length, p.neck_width_heel, neckZ),
    box("Pegbox", p.pegbox_depth, p.pegbox_width, p.pegbox_length),
    box(
      "Fretboard",
      p.fretboard_end_x - p.fretboard_start_x,
      2 * Math.max(p.fretboard_half_start, p.fretboard_half_end),
      p.fretboard_thickness,
    ),
    box("Nut", nut.x, nut.y, nut.z),
    braceBox(p, "bottom_brace1", "BottomBrace1"),
    braceBox(p, "bottom_brace2", "BottomBrace2"),
    braceBox(p, "bottom_brace3", "BottomBrace3"),
    braceBox(p, "bottom_brace4", "BottomBrace4"),
    braceBox(p, "top_brace1", "TopBrace1"),
    braceBox(p, "top_brace2", "TopBrace2"),
    box(
      "SoundboardConnector",
      p.connector_width,
      p.connector_length,
      p.connector_height,
    ),
    box("StrapHandle", p.strap_length, 2 * p.strap_half_width, 2 * p.strap_half_height),
  ];
}

function formatMm(value: number): string {
  return value.toFixed(1);
}

/** One line per part that doesn't fit; `parts` is `{name: [(x, y, z), ...]}`. */
export function bedProblems(
  parts: Readonly<Record<string, readonly Point3[]>>,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
): string[] {
  const usable = usableBed(bed, margin);
  const problems: string[] = [];
  for (const [name, points] of Object.entries(parts)) {
    if (points.length === 0) {
      problems.push(`${name} has no points to measure`);
      continue;
    }
    const zs = points.map((pt) => pt[2]);
    const height = Math.max(...zs) - Math.min(...zs);
    const fit = bestFootprint(
      points.map((pt) => [pt[0], pt[1]] as Point2),
      [usable.x, usable.y],
    );
    if (fit.fits && height <= usable.z) {
      continue;
    }
    problems.push(
      `${name} doesn't fit the bed: ${formatMm(fit.width)} × ${formatMm(fit.depth)} × ${formatMm(height)} mm (best Z rotation ${fit.degrees}°), usable ${formatMm(usable.x)} × ${formatMm(usable.y)} × ${formatMm(usable.z)} (bed ${bed[0]} × ${bed[1]} × ${bed[2]}, margin ${margin})`,
    );
  }
  return problems;
}

/**
 * True when the unsplit soundboard/bowl width cannot fit the usable bed even
 * after a Z rotation, so a centreline split would be required.
 */
export function needsCentrelineSplit(
  bodyWidth: number,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
): boolean {
  const usable = usableBed(bed, margin);
  return bodyWidth > Math.max(usable.x, usable.y);
}

export interface PlacedPart {
  readonly name: string;
  readonly fits: boolean;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly degrees: number;
  readonly plate: number;
  readonly x: number;
  readonly y: number;
  readonly cornersXY: readonly Point2[];
}

export interface PrintPlateLayout {
  readonly plates: number;
  readonly gap: number;
  readonly usable: { readonly x: number; readonly y: number; readonly z: number };
  readonly parts: readonly PlacedPart[];
}

function rotatePoint(point: Point2, degrees: number): Point2 {
  const rad = (degrees * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [point[0] * c - point[1] * s, point[0] * s + point[1] * c];
}

function boundsOf(points: readonly Point2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Rotate each estimated part by its best Z fit, then shelf-pack the rotated
 * AABBs onto as many printer plates as needed. Pure geometry: no DOM.
 */
export function layoutPrintPlates(
  p: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
  gap: number = 4,
): PrintPlateLayout {
  const usable = usableBed(bed, margin);
  const boxes = estimateParts(p);
  const prepared = boxes.map((part) => {
    const fit = bestFootprint(part.cornersXY, [usable.x, usable.y]);
    const height = part.size.z;
    const fits = fit.fits && height <= usable.z;
    const rotated = part.cornersXY.map((corner) => rotatePoint(corner, fit.degrees));
    const bounds = boundsOf(rotated);
    const local = rotated.map(
      (corner) => [corner[0] - bounds.minX, corner[1] - bounds.minY] as Point2,
    );
    return {
      name: part.name,
      fits,
      width: fit.width,
      depth: fit.depth,
      height,
      degrees: fit.degrees,
      local,
      area: fit.width * fit.depth,
    };
  });

  prepared.sort((a, b) => b.area - a.area || a.name.localeCompare(b.name));

  const placed: PlacedPart[] = [];
  let plate = 0;
  let cursorX = margin;
  let cursorY = margin;
  let rowDepth = 0;
  const right = bed[0] - margin;
  const bottom = bed[1] - margin;

  const startPlate = (): void => {
    plate += 1;
    cursorX = margin;
    cursorY = margin;
    rowDepth = 0;
  };

  for (const part of prepared) {
    const fitsRow = cursorX === margin || cursorX + part.width <= right + 1e-9;
    if (!fitsRow) {
      cursorX = margin;
      cursorY += rowDepth + gap;
      rowDepth = 0;
    }
    const fitsPlate = cursorY === margin || cursorY + part.depth <= bottom + 1e-9;
    if (!fitsPlate) {
      startPlate();
    }
    const originX = cursorX;
    const originY = cursorY;
    placed.push({
      name: part.name,
      fits: part.fits,
      width: part.width,
      depth: part.depth,
      height: part.height,
      degrees: part.degrees,
      plate,
      x: originX,
      y: originY,
      cornersXY: part.local.map(
        (corner) => [corner[0] + originX, corner[1] + originY] as Point2,
      ),
    });
    cursorX += part.width + gap;
    rowDepth = Math.max(rowDepth, part.depth);
  }

  placed.sort((a, b) => a.plate - b.plate || a.name.localeCompare(b.name));
  return {
    plates: prepared.length === 0 ? 0 : plate + 1,
    gap,
    usable,
    parts: placed,
  };
}

export function checkPrintability(
  p: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
): PrintabilityReport {
  const usable = usableBed(bed, margin);
  const boxes = estimateParts(p);
  const parts: PartFit[] = [];
  const problems: string[] = [];

  for (const part of boxes) {
    const fit = bestFootprint(part.cornersXY, [usable.x, usable.y]);
    const height = part.size.z;
    const fits = fit.fits && height <= usable.z;
    parts.push({
      name: part.name,
      fits,
      width: fit.width,
      depth: fit.depth,
      height,
      degrees: fit.degrees,
    });
    if (!fits) {
      problems.push(
        `${part.name} doesn't fit the bed: ${formatMm(fit.width)} × ${formatMm(fit.depth)} × ${formatMm(height)} mm (best Z rotation ${fit.degrees}°), usable ${formatMm(usable.x)} × ${formatMm(usable.y)} × ${formatMm(usable.z)} (bed ${bed[0]} × ${bed[1]} × ${bed[2]}, margin ${margin})`,
      );
    }
  }

  const split = needsCentrelineSplit(p.body_width, bed, margin);
  const warnings: string[] = [];
  if (split) {
    warnings.push(
      `body_width ${p.body_width} mm is wider than the usable bed (${Math.max(usable.x, usable.y)} mm); a centreline split of the bowl and soundboard is required`,
    );
  }

  return {
    fits: problems.length === 0,
    needsCentrelineSplit: split,
    usable,
    parts,
    problems,
    warnings,
  };
}
