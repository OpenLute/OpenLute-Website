/**
 * OL-R1 reference defaults, derived formulas, and pure geometry checks.
 * Ported from OpenLute FreeCAD `openlute/params.py`. No DOM, no FreeCAD.
 */
import { evaluateDerived } from "./evaluate";
import { PARAM_KIND, PARAM_ROWS } from "./rows";
import type { LuteParams, MutableLuteParams, ParamOverrides } from "./types";

export type { LuteParams, ParamOverrides };

export class ParamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParamError";
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Numeric values of every row, derived rows evaluated in sheet order.
 *
 * `overrides` replace input rows before derived rows are evaluated. An override
 * naming a derived row or an unknown alias throws: a derived row is always
 * recomputed, so its override would otherwise be dropped.
 */
export function computeParams(overrides: ParamOverrides = {}): LuteParams {
  for (const alias of Object.keys(overrides)) {
    const kind = PARAM_KIND[alias];
    if (kind === undefined) {
      throw new ParamError(`${alias} is not a parameter`);
    }
    if (kind === "derived") {
      throw new ParamError(
        `${alias} is derived; override the rows it is computed from`,
      );
    }
    const value = overrides[alias];
    if (!isFiniteNumber(value)) {
      throw new ParamError(`${alias} is not a finite number`);
    }
  }

  const values = {} as MutableLuteParams;
  for (const row of PARAM_ROWS) {
    if (row.kind === "derived") {
      values[row.alias as keyof LuteParams] = 0;
      continue;
    }
    const override = overrides[row.alias];
    const fallback = row.value;
    if (typeof fallback !== "number") {
      throw new ParamError(`${row.alias} is missing a numeric default`);
    }
    values[row.alias as keyof LuteParams] =
      override !== undefined ? override : fallback;
  }

  evaluateDerived(values);

  for (const row of PARAM_ROWS) {
    const value = values[row.alias as keyof LuteParams];
    if (!Number.isFinite(value)) {
      throw new ParamError(`${row.alias} evaluated to a non-finite number`);
    }
  }
  return values;
}

/** OL-R1 reference values with no overrides. */
export const REFERENCE_PARAMS: LuteParams = computeParams();

/** Inclusive whole-number bounds for `courses`. Not a `param-limits.json` sweep. */
export const COURSES_MIN = 6;
export const COURSES_MAX = 8;

export function isCoursesCount(value: number): boolean {
  return Number.isInteger(value) && value >= COURSES_MIN && value <= COURSES_MAX;
}

export function paramNames(): string[] {
  return PARAM_ROWS.filter((row) => row.kind === "param").map((row) => row.alias);
}

export function editableNames(): string[] {
  return PARAM_ROWS.filter((row) => row.kind === "param" || row.kind === "build").map(
    (row) => row.alias,
  );
}

export function courseY(
  trebleY: number,
  pitch: number,
  gap: number,
  courses: number,
): number[] {
  const n = 2 * Math.trunc(courses) - 1;
  const ys: number[] = [];
  for (let j = 0; j < n; j += 1) {
    ys.push(trebleY - Math.floor(j / 2) * pitch - (j % 2) * (pitch - gap));
  }
  return ys;
}

/** Independent nut positions, matching `nut_expected` in params.py. */
export function nutExpected(p: LuteParams): {
  back_x: number;
  front_x: number;
  base_z: number;
  top_z: number;
  half_back: number;
  half_front: number;
} {
  const heelX = p.neck_heel_x;
  const frontX = heelX + p.neck_length;
  const endX = frontX - p.pegbox_depth;
  const halfHeel = p.neck_width_heel / 2;
  const halfEnd = p.neck_width_end / 2;
  const taper = (halfHeel - halfEnd) / (endX - heelX);
  const backX = frontX - p.nut_length;
  const inset = p.fretboard_inset + p.nut_inset;
  const baseZ = p.neck_base_z - p.fretboard_thickness;
  return {
    back_x: backX,
    front_x: frontX,
    base_z: baseZ,
    top_z: baseZ - p.nut_height,
    half_back: halfHeel - taper * (backX - heelX) - inset,
    half_front: halfHeel - taper * (frontX - heelX) - inset,
  };
}

export interface PegHole {
  y: number;
  z: number;
}

/** Plastic left under a dowel bore in the pegbox, where it runs closest to the tongue. */
const DOWEL_MIN_FLOOR = 1.5;

/** Neck-to-pegbox dowel centres; throws ParamError if the neck is too thin for them. */
export function dowelHoles(p: LuteParams): PegHole[] {
  const floor = p.dowel_z - p.dowel_radius - p.tongue_top_z;
  if (floor < DOWEL_MIN_FLOOR) {
    throw new ParamError(
      `the neck is ${p.neck_width_end.toFixed(2)} wide at the pegbox, too thin for the dowels: they would be ${floor.toFixed(2)} from the pegbox bottom, less than ${DOWEL_MIN_FLOOR.toFixed(1)}; check nut_course_pitch and neck_margin_end`,
    );
  }
  return [
    { y: -p.dowel_y, z: p.dowel_z },
    { y: p.dowel_y, z: p.dowel_z },
  ];
}

/** Peg-hole centres in order; throws ParamError if they don't fit. */
export function pegHoles(p: LuteParams): PegHole[] {
  const courses = Math.trunc(p.courses);
  const n = 2 * courses - 1;
  const bottomZ = p.tongue_top_z;
  const halfBottom = p.pegbox_width / 2;
  const slope = (halfBottom * (1 - p.pegbox_top_ratio)) / p.pegbox_length;
  const holes: PegHole[] = [];
  for (let i = 0; i < n; i += 1) {
    const z = bottomZ + p.peg_hole_bottom_offset + i * p.peg_hole_pitch;
    const side = i % 2 === 0 ? -1 : 1;
    const y = side * (halfBottom - slope * (z - bottomZ) - p.peg_hole_edge_offset);
    holes.push({ y, z });
  }
  const last = holes[n - 1];
  if (last === undefined) {
    throw new ParamError(`courses ${courses} gives no peg holes`);
  }
  if (last.z > bottomZ + p.pegbox_length - p.peg_hole_top_margin + 1e-6) {
    const minLength =
      p.peg_hole_bottom_offset + (n - 1) * p.peg_hole_pitch + p.peg_hole_top_margin;
    throw new ParamError(
      `courses ${courses} gives ${n} holes; they need pegbox_length >= ${minLength.toFixed(2)}, got ${p.pegbox_length}`,
    );
  }
  return holes;
}

/** Nut slot centres; throws ParamError if they don't fit. */
export function nutStrings(p: LuteParams): number[] {
  const courses = Math.trunc(p.courses);
  const trebleY = p.nut_string_offset + ((courses - 1) * p.nut_course_pitch) / 2;
  const ys = courseY(trebleY, p.nut_course_pitch, p.nut_pair_gap, courses);
  const halfBack = nutExpected(p).half_back;
  for (let j = 0; j < ys.length; j += 1) {
    const y = ys[j];
    if (y === undefined) {
      continue;
    }
    const wall = Math.abs(y) + p.nut_slot_width / 2;
    if (wall >= halfBack - 0.5) {
      throw new ParamError(
        `slot ${j} (y=${y.toFixed(2)}) has its outer wall at ${wall.toFixed(2)}, within 0.5 of the nut side ${halfBack.toFixed(2)}; check nut_course_pitch`,
      );
    }
  }
  return ys;
}

export interface BridgeHole {
  y: number;
  z: number;
}

/** Bridge hole centres; throws ParamError if they don't fit. */
export function bridgeHoles(p: LuteParams): BridgeHole[] {
  const courses = Math.trunc(p.courses);
  const trebleY = p.bridge_string_offset + ((courses - 1) * p.bridge_course_pitch) / 2;
  const ys = courseY(trebleY, p.bridge_course_pitch, p.bridge_pair_gap, courses);
  const faceZ = -p.soundboard_thickness;
  const holes: BridgeHole[] = ys.map((y) => {
    const z =
      faceZ -
      p.bridge_height -
      p.bridge_height_slope * (p.bridge_y - y) +
      p.bridge_hole_drop;
    return { y, z };
  });
  const halfLength = p.bridge_length / 2;
  const r = p.bridge_hole_radius;
  for (let j = 0; j < holes.length; j += 1) {
    const hole = holes[j];
    if (hole === undefined) {
      continue;
    }
    const y = hole.y;
    if (p.bridge_y + halfLength - (y + r) < 1.0) {
      throw new ParamError(
        `hole ${j} (y=${y.toFixed(2)}) has its treble edge at ${(y + r).toFixed(2)}, within 1.0 of the bridge end ${(p.bridge_y + halfLength).toFixed(2)}; check bridge_course_pitch`,
      );
    }
    if (y - r - (p.bridge_y - halfLength) < 1.0) {
      throw new ParamError(
        `hole ${j} (y=${y.toFixed(2)}) has its bass edge at ${(y - r).toFixed(2)}, within 1.0 of the bridge end ${(p.bridge_y - halfLength).toFixed(2)}; check bridge_course_pitch`,
      );
    }
  }
  return holes;
}

/** Rose circle X span; throws ParamError unless it lies on the top half. */
export function roseSpan(p: LuteParams): { lo: number; hi: number } {
  const lo = p.rose_x - p.rose_diameter / 2;
  const hi = p.rose_x + p.rose_diameter / 2;
  if (lo < p.soundboard_split_x + 5 || hi > p.fretboard_start_x - 5) {
    throw new ParamError(
      `rose x ${lo.toFixed(1)} → ${hi.toFixed(1)} is off the top half (${p.soundboard_split_x.toFixed(1)} → ${p.fretboard_start_x.toFixed(1)})`,
    );
  }
  return { lo, hi };
}

export const GEOMETRY_CHECKS = [
  { name: "dowel_holes", check: dowelHoles },
  { name: "peg_holes", check: pegHoles },
  { name: "nut_strings", check: nutStrings },
  { name: "bridge_holes", check: bridgeHoles },
  { name: "rose_span", check: roseSpan },
] as const;
