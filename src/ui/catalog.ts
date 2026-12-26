/**
 * UI catalog of editable OpenLute parameters. Reads engine rows and limits;
 * does not reimplement formulas or validation.
 */
import {
  COURSES_MAX,
  COURSES_MIN,
  PARAM_ROWS,
  TESTED_RANGES,
  editableNames,
  type ParamKind,
  type TestedRange,
} from "../engine";

export type ParamUnit = "mm" | "courses" | "ratio" | "deg" | "frets";

export interface ParamControlSpec {
  readonly alias: string;
  readonly kind: ParamKind;
  readonly note: string;
  readonly unit: ParamUnit;
  readonly step: number;
  readonly integer: boolean;
  readonly range: TestedRange | undefined;
  readonly sliderMin: number;
  readonly sliderMax: number;
}

export interface ParamGroup {
  readonly id: string;
  readonly title: string;
  readonly aliases: readonly string[];
}

/** Core Instrument group shown in Simple view. */
export const CORE_GROUP_ID = "instrument";

export const PARAM_GROUPS: readonly ParamGroup[] = [
  {
    id: "instrument",
    title: "Instrument",
    aliases: ["courses", "string_length", "body_length", "body_width", "frets_to_body"],
  },
  {
    id: "neck",
    title: "Neck and pegbox",
    aliases: [
      "neck_margin_heel",
      "neck_margin_end",
      "pegbox_depth",
      "pegbox_width_ratio",
      "pegbox_min_width",
      "peg_hole_edge_offset",
      "peg_hole_bottom_offset",
      "peg_hole_pitch",
    ],
  },
  {
    id: "strings",
    title: "Nut, bridge, and rose",
    aliases: [
      "nut_course_pitch",
      "nut_pair_gap",
      "nut_string_offset",
      "bridge_course_pitch",
      "bridge_pair_gap",
      "bridge_string_offset",
      "bridge_end_treble",
      "bridge_end_bass",
      "rose_x_ratio",
      "rose_diameter",
    ],
  },
  {
    id: "body",
    title: "Soundboard, bowl, and strap",
    aliases: [
      "soundboard_split_x_ratio",
      "connector_length_ratio",
      "bowl_split_offset",
      "strap_z",
    ],
  },
  {
    id: "braces",
    title: "Bracing",
    aliases: [
      "bottom_brace1_x_ratio",
      "bottom_brace1_y_ratio",
      "bottom_brace1_angle",
      "bottom_brace1_length_ratio",
      "bottom_brace2_x_ratio",
      "bottom_brace2_y_ratio",
      "bottom_brace2_angle",
      "bottom_brace2_length_ratio",
      "bottom_brace3_x_ratio",
      "bottom_brace3_y_ratio",
      "bottom_brace3_angle",
      "bottom_brace3_length_ratio",
      "bottom_brace4_x_ratio",
      "bottom_brace4_y_ratio",
      "bottom_brace4_angle",
      "bottom_brace4_length_ratio",
      "top_brace1_x_ratio",
      "top_brace1_y_ratio",
      "top_brace1_angle",
      "top_brace1_length_ratio",
      "top_brace2_x_ratio",
      "top_brace2_y_ratio",
      "top_brace2_angle",
      "top_brace2_length_ratio",
    ],
  },
];

const ROW_BY_ALIAS = new Map(PARAM_ROWS.map((row) => [row.alias, row]));

function unitFor(alias: string): ParamUnit {
  if (alias === "courses") {
    return "courses";
  }
  if (alias === "frets_to_body") {
    return "frets";
  }
  if (alias.endsWith("_angle")) {
    return "deg";
  }
  if (alias.endsWith("_ratio")) {
    return "ratio";
  }
  return "mm";
}

function stepFor(
  alias: string,
  unit: ParamUnit,
  range: TestedRange | undefined,
): number {
  if (alias === "courses") {
    return 1;
  }
  if (unit === "deg") {
    return 0.5;
  }
  if (unit === "ratio") {
    return 0.001;
  }
  if (unit === "frets") {
    return 0.01;
  }
  if (range !== undefined) {
    const span = range.high - range.low;
    if (span <= 4) {
      return 0.01;
    }
    if (span <= 40) {
      return 0.1;
    }
  }
  if (alias === "string_length" || alias === "body_length" || alias === "body_width") {
    return 0.5;
  }
  return 0.1;
}

function fallbackRange(alias: string, reference: number): TestedRange {
  if (alias === "courses") {
    return { low: COURSES_MIN, high: COURSES_MAX };
  }
  if (alias === "rose_diameter") {
    return { low: 40, high: 120 };
  }
  const pad = Math.max(Math.abs(reference) * 0.5, 1);
  return { low: reference - pad, high: reference + pad };
}

export function controlSpec(alias: string): ParamControlSpec {
  const row = ROW_BY_ALIAS.get(alias);
  if (row === undefined) {
    throw new Error(`unknown parameter ${alias}`);
  }
  if (row.kind !== "param" && row.kind !== "build") {
    throw new Error(`${alias} is not user-editable`);
  }
  const unit = unitFor(alias);
  const range =
    alias === "courses"
      ? { low: COURSES_MIN, high: COURSES_MAX }
      : TESTED_RANGES[alias];
  const reference = typeof row.value === "number" ? row.value : 0;
  const slider = range ?? fallbackRange(alias, reference);
  const step = stepFor(alias, unit, range);
  return {
    alias,
    kind: row.kind,
    note: row.note,
    unit,
    step,
    integer: alias === "courses",
    range,
    sliderMin: niceBound(slider.low, step, "down"),
    sliderMax: niceBound(slider.high, step, "up"),
  };
}

function niceBound(value: number, step: number, direction: "down" | "up"): number {
  if (step >= 1) {
    return direction === "down" ? Math.floor(value) : Math.ceil(value);
  }
  const scale = 1 / step;
  const scaled = value * scale;
  const rounded =
    direction === "down" ? Math.floor(scaled + 1e-9) : Math.ceil(scaled - 1e-9);
  return rounded / scale;
}

export function allControlSpecs(): ParamControlSpec[] {
  return editableNames().map((alias) => controlSpec(alias));
}

export function groupedAliases(): string[] {
  return PARAM_GROUPS.flatMap((group) => [...group.aliases]);
}

export function isCoreGroup(group: ParamGroup): boolean {
  return group.id === CORE_GROUP_ID;
}

export function coreParamAliases(): readonly string[] {
  const core = PARAM_GROUPS.find((group) => group.id === CORE_GROUP_ID);
  return core?.aliases ?? [];
}

export function advancedParamGroups(): readonly ParamGroup[] {
  return PARAM_GROUPS.filter((group) => !isCoreGroup(group));
}

export function advancedParamAliases(): readonly string[] {
  return advancedParamGroups().flatMap((group) => [...group.aliases]);
}

/** Count overrides that belong to the hidden Advanced groups. */
export function countModifiedAdvanced(
  overrides: Readonly<Record<string, number>>,
): number {
  const advanced = new Set(advancedParamAliases());
  let count = 0;
  for (const alias of Object.keys(overrides)) {
    if (advanced.has(alias)) {
      count += 1;
    }
  }
  return count;
}
