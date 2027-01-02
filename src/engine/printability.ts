/**
 * Print-bed fit from estimated part footprints, with Z rotation.
 * Bed-fit math matches OpenLute FreeCAD `openlute/printability.py`.
 * Part silhouettes are derived from LuteParams and the body B-spline
 * (no STL / FreeCAD here).
 */
import { sampleOutlineSide } from "./outline";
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
  /** Real shape for drawing: loops for the edge and holes, same frame. */
  readonly shapeXY?: readonly (readonly Point2[])[];
  /** Body / taper centreline in the same XY frame as `cornersXY`. */
  readonly centreline?: readonly [Point2, Point2];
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

const OUTLINE_SAMPLES = 65;
const TIP_CAP_SAMPLES = 10;
const ROUND_SAMPLES = 6;

function almostEqual(a: number, b: number, eps: number = 1e-9): boolean {
  return Math.abs(a - b) <= eps;
}

function samePoint(a: Point2, b: Point2): boolean {
  return almostEqual(a[0], b[0]) && almostEqual(a[1], b[1]);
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

function dedupePolygon(points: readonly Point2[]): Point2[] {
  const cleaned: Point2[] = [];
  for (const point of points) {
    const prev = cleaned[cleaned.length - 1];
    if (prev !== undefined && samePoint(prev, point)) {
      continue;
    }
    cleaned.push(point);
  }
  if (cleaned.length >= 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (first !== undefined && last !== undefined && samePoint(first, last)) {
      cleaned.pop();
    }
  }
  return cleaned;
}

/** Drop consecutive duplicates and force counter-clockwise winding. */
function cleanPolygon(points: readonly Point2[]): Point2[] {
  const cleaned = dedupePolygon(points);
  if (cleaned.length >= 3 && signedArea(cleaned) < 0) {
    cleaned.reverse();
  }
  return cleaned;
}

function boundsSize(points: readonly Point2[]): { x: number; y: number } {
  const bounds = boundsOf(points);
  return { x: bounds.maxX - bounds.minX, y: bounds.maxY - bounds.minY };
}

function partFromPolygon(
  name: string,
  cornersXY: readonly Point2[],
  z: number,
  size?: { readonly x: number; readonly y: number; readonly z: number },
  centreline?: readonly [Point2, Point2],
): PartBox {
  const cleaned = cleanPolygon(cornersXY);
  const span = boundsSize(cleaned);
  return {
    name,
    size: size ?? { x: span.x, y: span.y, z },
    cornersXY: cleaned,
    centreline,
  };
}

function box(name: string, x: number, y: number, z: number): PartBox {
  return partFromPolygon(
    name,
    [
      [0, 0],
      [x, 0],
      [x, y],
      [0, y],
    ],
    z,
    { x, y, z },
    [
      [0, y / 2],
      [x, y / 2],
    ],
  );
}

function trapezoid(
  name: string,
  length: number,
  halfStart: number,
  halfEnd: number,
  z: number,
): PartBox {
  return partFromPolygon(
    name,
    [
      [0, -halfStart],
      [length, -halfEnd],
      [length, halfEnd],
      [0, halfStart],
    ],
    z,
    undefined,
    [
      [0, 0],
      [length, 0],
    ],
  );
}

function outlineSideXY(p: LuteParams): Point2[] {
  return sampleOutlineSide(
    p.body_length,
    p.body_width,
    OUTLINE_SAMPLES,
    p.body_end_widen,
  ).map((point) => [point.x, point.y] as Point2);
}

function interpolateSideY(side: readonly Point2[], x: number): number {
  const first = side[0];
  const last = side[side.length - 1];
  if (first === undefined || last === undefined) {
    return 0;
  }
  if (x <= first[0]) {
    return first[1];
  }
  if (x >= last[0]) {
    return last[1];
  }
  for (let i = 1; i < side.length; i += 1) {
    const a = side[i - 1];
    const b = side[i];
    if (a === undefined || b === undefined) {
      continue;
    }
    if (x >= a[0] && x <= b[0]) {
      const span = b[0] - a[0];
      const t = span === 0 ? 0 : (x - a[0]) / span;
      return a[1] + t * (b[1] - a[1]);
    }
  }
  return last[1];
}

/**
 * Closed body contour clipped to `x ∈ [x0, x1]`. When `x1` extends past
 * `body_length`, a cosine cap continues the outline through `bowl_tip_run`.
 */
function clipBodyContour(
  p: LuteParams,
  x0: number,
  x1: number,
  extendTip: boolean,
): Point2[] {
  const side = outlineSideXY(p);
  const bodyEnd = p.body_length;
  const clipEnd = Math.min(x1, bodyEnd);
  const y0 = interpolateSideY(side, x0);
  const y1 = interpolateSideY(side, clipEnd);
  const plus: Point2[] = [[x0, y0]];
  for (const point of side) {
    if (point[0] > x0 + 1e-9 && point[0] < clipEnd - 1e-9) {
      plus.push(point);
    }
  }
  plus.push([clipEnd, y1]);

  const tipRun = extendTip ? Math.max(x1 - bodyEnd, 0) : 0;
  const outline: Point2[] = [[x0, -y0]];
  for (let i = 1; i < plus.length - 1; i += 1) {
    const point = plus[i];
    if (point === undefined) {
      continue;
    }
    outline.push([point[0], -point[1]]);
  }
  outline.push([clipEnd, -y1]);
  if (tipRun > 1e-9) {
    for (let i = 1; i <= TIP_CAP_SAMPLES; i += 1) {
      const t = i / TIP_CAP_SAMPLES;
      outline.push([bodyEnd + t * tipRun, -y1 * Math.cos((t * Math.PI) / 2)]);
    }
    for (let i = TIP_CAP_SAMPLES - 1; i >= 1; i -= 1) {
      const t = i / TIP_CAP_SAMPLES;
      outline.push([bodyEnd + t * tipRun, y1 * Math.cos((t * Math.PI) / 2)]);
    }
  }
  outline.push([clipEnd, y1]);
  for (let i = plus.length - 2; i >= 1; i -= 1) {
    const point = plus[i];
    if (point === undefined) {
      continue;
    }
    outline.push(point);
  }
  outline.push([x0, y0]);
  return cleanPolygon(outline);
}

function bodyPart(
  name: string,
  p: LuteParams,
  x0: number,
  x1: number,
  z: number,
  sizeX: number,
  extendTip: boolean,
): PartBox {
  return partFromPolygon(
    name,
    clipBodyContour(p, x0, x1, extendTip),
    z,
    { x: sizeX, y: p.body_width, z },
    [
      [x0, 0],
      [x1, 0],
    ],
  );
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
  const strip: Point2[] = [
    [cx + ux * -hl + nx * ht, cy + uy * -hl + ny * ht],
    [cx + ux * hl + nx * ht, cy + uy * hl + ny * ht],
    [cx + ux * hl + nx * -ht, cy + uy * hl + ny * -ht],
    [cx + ux * -hl + nx * -ht, cy + uy * -hl + ny * -ht],
  ];
  const span = boundsSize(strip);
  return partFromPolygon(
    name,
    strip,
    p.brace_height,
    {
      x: span.x,
      y: span.y,
      z: p.brace_height,
    },
    [
      [cx + ux * -hl, cy + uy * -hl],
      [cx + ux * hl, cy + uy * hl],
    ],
  );
}

function strapHandlePolygon(p: LuteParams): PartBox {
  const length = p.strap_length;
  const half = p.strap_half_width;
  const post = Math.min(p.strap_post_half_w, half);
  const radius = Math.min(p.strap_end_r, post, length / 3);
  const plate = Math.min(p.strap_plate_t, length / 3);
  const y0 = 0;
  const y1 = 2 * half;
  const mid = half;
  const corners: Point2[] = [];

  const addArc = (
    cx: number,
    cy: number,
    r: number,
    start: number,
    sweep: number,
  ): void => {
    for (let i = 0; i <= ROUND_SAMPLES; i += 1) {
      const t = start + (i / ROUND_SAMPLES) * sweep;
      corners.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  };

  corners.push([0, y0]);
  corners.push([plate, y0]);
  corners.push([plate, mid - post]);
  corners.push([length - radius, mid - post]);
  addArc(length - radius, mid - post + radius, radius, -Math.PI / 2, Math.PI / 2);
  corners.push([length, mid + post - radius]);
  addArc(length - radius, mid + post - radius, radius, 0, Math.PI / 2);
  corners.push([plate, mid + post]);
  corners.push([plate, y1]);
  corners.push([0, y1]);

  return partFromPolygon(
    "StrapHandle",
    corners,
    2 * p.strap_half_height,
    { x: length, y: 2 * half, z: 2 * p.strap_half_height },
    [
      [0, mid],
      [length, mid],
    ],
  );
}

function pegboxPolygon(p: LuteParams): PartBox {
  // The pegbox is printed on its bottom face. Side walls taper in Z from
  // pegbox_half_bottom to pegbox_half_top, so the bed silhouette is the
  // widest section: a depth × width rectangle with a front-plate rebate.
  const depth = p.pegbox_depth;
  const halfBottom = p.pegbox_half_bottom;
  const halfTop = p.pegbox_half_top;
  const plate = Math.min(Math.max(depth * p.pegbox_plate_ratio, 0), depth);
  const back = Math.max(depth - plate, 0);
  return partFromPolygon(
    "Pegbox",
    [
      [0, -halfBottom],
      [back, -halfBottom],
      [back, -halfTop],
      [depth, -halfTop],
      [depth, halfTop],
      [back, halfTop],
      [back, halfBottom],
      [0, halfBottom],
    ],
    p.pegbox_length,
    { x: depth, y: p.pegbox_width, z: p.pegbox_length },
    [
      [0, 0],
      [depth, 0],
    ],
  );
}

/**
 * 2D print-bed silhouettes for the 16 printed parts, in the as-built
 * orientation (Z rotation is applied later by the bed-fit check).
 */
export function estimateParts(p: LuteParams): PartBox[] {
  const boardZ = p.soundboard_thickness + p.brace_height;
  const bowlZ = p.body_width / 2 + p.bowl_wall;
  const neckZ = p.neck_base_z + Math.max(p.neck_height_heel, p.neck_height_end);
  const bowlEnd = p.body_length + Math.max(p.bowl_tip_run, 0);

  return [
    bodyPart(
      "SoundboardBottom",
      p,
      0,
      p.soundboard_split_x,
      boardZ,
      p.soundboard_split_x,
      false,
    ),
    bodyPart(
      "SoundboardTop",
      p,
      p.soundboard_split_x,
      p.body_length,
      boardZ + p.bridge_height,
      p.body_length - p.soundboard_split_x,
      false,
    ),
    bodyPart("BowlBottom", p, 0, p.bowl_split_x, bowlZ, p.bowl_split_x, false),
    bodyPart(
      "BowlTop",
      p,
      p.bowl_split_x,
      bowlEnd,
      bowlZ,
      bowlEnd - p.bowl_split_x,
      true,
    ),
    trapezoid(
      "Neck",
      p.neck_length,
      p.neck_width_heel / 2,
      p.neck_width_end / 2,
      neckZ,
    ),
    pegboxPolygon(p),
    trapezoid(
      "Fretboard",
      p.fretboard_end_x - p.fretboard_start_x,
      p.fretboard_half_start,
      p.fretboard_half_end,
      p.fretboard_thickness,
    ),
    trapezoid(
      "Nut",
      p.nut_length,
      p.nut_half_back,
      p.nut_half_front,
      p.nut_height + p.fretboard_thickness,
    ),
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
    strapHandlePolygon(p),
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
  readonly shapeXY?: readonly (readonly Point2[])[];
  readonly splitGuide?: readonly [Point2, Point2];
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
 * Rotate each part by its best Z fit, then shelf-pack the rotated AABBs onto as
 * many printer plates as needed. Parts are estimated from `p` unless `boxes`
 * is given. Pure geometry: no DOM.
 */
export function layoutPrintPlates(
  p: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
  gap: number = 4,
  boxes: readonly PartBox[] = estimateParts(p),
): PrintPlateLayout {
  const usable = usableBed(bed, margin);
  const prepared = boxes.map((part) => {
    const fit = bestFootprint(part.cornersXY, [usable.x, usable.y]);
    const height = part.size.z;
    const fits = fit.fits && height <= usable.z;
    const rotated = part.cornersXY.map((corner) => rotatePoint(corner, fit.degrees));
    const bounds = boundsOf(rotated);
    const local = rotated.map(
      (corner) => [corner[0] - bounds.minX, corner[1] - bounds.minY] as Point2,
    );
    const localShape = part.shapeXY?.map((loop) =>
      loop.map((point) => {
        const [x, y] = rotatePoint(point, fit.degrees);
        return [x - bounds.minX, y - bounds.minY] as Point2;
      }),
    );
    const localGuide =
      part.centreline === undefined
        ? undefined
        : (part.centreline.map((point) => {
            const rotatedPoint = rotatePoint(point, fit.degrees);
            return [
              rotatedPoint[0] - bounds.minX,
              rotatedPoint[1] - bounds.minY,
            ] as Point2;
          }) as [Point2, Point2]);
    return {
      name: part.name,
      fits,
      width: fit.width,
      depth: fit.depth,
      height,
      degrees: fit.degrees,
      local,
      localShape,
      localGuide,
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
      shapeXY: part.localShape?.map((loop) =>
        loop.map(([x, y]) => [x + originX, y + originY] as Point2),
      ),
      splitGuide:
        part.localGuide === undefined
          ? undefined
          : [
              [part.localGuide[0][0] + originX, part.localGuide[0][1] + originY],
              [part.localGuide[1][0] + originX, part.localGuide[1][1] + originY],
            ],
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

/**
 * Bed fit of every part, estimated from `p` unless `boxes` is given.
 * `cutToSize` marks a layout that is already split, so it needs no further cut.
 */
export function checkPrintability(
  p: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
  boxes: readonly PartBox[] = estimateParts(p),
  cutToSize: boolean = false,
): PrintabilityReport {
  const usable = usableBed(bed, margin);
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

  const split = !cutToSize && needsCentrelineSplit(p.body_width, bed, margin);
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
