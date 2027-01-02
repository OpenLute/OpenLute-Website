/**
 * OL-R1 instrument outline: clamped cubic B-spline and de Boor evaluation.
 * Ported from OpenLute FreeCAD `openlute/outline.py`.
 */

export interface OutlinePoint {
  readonly x: number;
  readonly y: number;
}

/** Pole ratios (x / soundboard_end_x, y / soundboard_half), tail tip to straight end. */
export const OUTLINE_POLES: readonly (readonly [number, number])[] = [
  [0.0, 0.0],
  [0.0, 0.041763],
  [0.011685, 0.519609],
  [0.067704, 0.992147],
  [0.416755, 1.00941],
  [0.685115, 0.953148],
  [0.914033, 0.496488],
  [1.0, 0.263649],
];

export const OUTLINE_KNOTS: readonly number[] = [
  0, 0.089443, 0.252982, 0.464758, 0.715542, 1,
];

export const OUTLINE_MULTS: readonly number[] = [4, 1, 1, 1, 1, 4];

/**
 * The last two poles move out together by `body_end_widen` (mm) where the neck is
 * wider than the body's end: the end keeps its slope, and the outline behind the last
 * two spline spans stays as it is.
 */
export const OUTLINE_END_POLES: readonly number[] = [6, 7];

export const DEGREE = 3;

/** Knot vector with multiplicities expanded: 8 poles, degree 3, 12 knots. */
export const OUTLINE_KNOT_VECTOR: readonly number[] = OUTLINE_KNOTS.flatMap(
  (knot, i) => {
    const mult = OUTLINE_MULTS[i];
    if (mult === undefined) {
      throw new Error("OUTLINE_MULTS is shorter than OUTLINE_KNOTS");
    }
    return Array.from({ length: mult }, () => knot);
  },
);

function poleAt(index: number, endShift: number): readonly [number, number] {
  const pole = OUTLINE_POLES[index];
  if (pole === undefined) {
    throw new Error(`missing outline pole ${index}`);
  }
  return OUTLINE_END_POLES.includes(index) ? [pole[0], pole[1] + endShift] : pole;
}

function knotAt(index: number): number {
  const knot = OUTLINE_KNOT_VECTOR[index];
  if (knot === undefined) {
    throw new Error(`missing outline knot ${index}`);
  }
  return knot;
}

/**
 * Point on the clamped cubic B-spline in ratio space at parameter `u` in 0..1,
 * by de Boor's algorithm. `(x, y)` are ratios of end_x and half. `endShift` moves the
 * end poles out, as a ratio of half.
 */
export function bsplinePoint(u: number, endShift = 0): OutlinePoint {
  const startKnot = knotAt(DEGREE);
  const endKnot = knotAt(OUTLINE_KNOT_VECTOR.length - DEGREE - 1);
  if (u <= startKnot) {
    const pole = poleAt(0, endShift);
    return { x: pole[0], y: pole[1] };
  }
  if (u >= endKnot) {
    const pole = poleAt(OUTLINE_POLES.length - 1, endShift);
    return { x: pole[0], y: pole[1] };
  }

  let s = DEGREE;
  while (u >= knotAt(s + 1)) {
    s += 1;
  }

  const d: [number, number][] = [];
  for (let j = 0; j <= DEGREE; j += 1) {
    const pole = poleAt(s - DEGREE + j, endShift);
    d.push([pole[0], pole[1]]);
  }

  for (let r = 1; r <= DEGREE; r += 1) {
    for (let j = DEGREE; j >= r; j -= 1) {
      const den = knotAt(s + j + 1 - r) - knotAt(s + j - DEGREE);
      const a = den !== 0 ? (u - knotAt(s + j - DEGREE)) / den : 0;
      const prev = d[j - 1];
      const cur = d[j];
      if (prev === undefined || cur === undefined) {
        throw new Error("de Boor working points are incomplete");
      }
      d[j] = [(1 - a) * prev[0] + a * cur[0], (1 - a) * prev[1] + a * cur[1]];
    }
  }

  const point = d[DEGREE];
  if (point === undefined) {
    throw new Error("de Boor evaluation produced no point");
  }
  return { x: point[0], y: point[1] };
}

/**
 * Closed lute outline in mm: `n` samples on the +Y side from tail to neck,
 * then the mirrored −Y side back to the tail. `bodyLength` is the soundboard
 * end X; `bodyWidth` is the maximum outline width; `widen` is the `body_end_widen` in mm.
 */
export function sampleOutline(
  bodyLength: number,
  bodyWidth: number,
  n: number,
  widen = 0,
): OutlinePoint[] {
  if (!Number.isInteger(n) || n < 2) {
    throw new Error("sampleOutline n must be an integer >= 2");
  }
  const half = bodyWidth / 2;
  const side: OutlinePoint[] = [];
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1);
    const ratio = bsplinePoint(u, widen / half);
    side.push({ x: ratio.x * bodyLength, y: ratio.y * half });
  }
  const mirrored: OutlinePoint[] = [];
  for (let i = side.length - 2; i >= 1; i -= 1) {
    const point = side[i];
    if (point === undefined) {
      continue;
    }
    mirrored.push({ x: point.x, y: -point.y });
  }
  return [...side, ...mirrored];
}

/** One side only, matching `reference_outline` in outline.py. */
export function sampleOutlineSide(
  bodyLength: number,
  bodyWidth: number,
  n: number,
  widen = 0,
): OutlinePoint[] {
  if (!Number.isInteger(n) || n < 2) {
    throw new Error("sampleOutlineSide n must be an integer >= 2");
  }
  const half = bodyWidth / 2;
  const pts: OutlinePoint[] = [];
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1);
    const ratio = bsplinePoint(u, widen / half);
    pts.push({ x: ratio.x * bodyLength, y: ratio.y * half });
  }
  return pts;
}
