/**
 * Named OpenLute presets, alias resolution, and override merging.
 * Ported from OpenLute FreeCAD `presets/*.json` and `openlute/presets.py`.
 */
import type { ParamOverrides } from "./types";

export interface Preset {
  readonly name: string;
  readonly description: string;
  readonly overrides: ParamOverrides;
}

/**
 * Old preset name (lower case) → current name, so `--preset OLD` keeps working.
 * Renamed 2026-11-13. `R7-travel` is the shorter R7, not an alias of `R7-slim`.
 */
export const RENAMED: Readonly<Record<string, string>> = {
  "r6-small": "R6-travel",
  "r7-small": "R7-travel",
};

export const PRESETS: readonly Preset[] = [
  {
    name: "R7",
    description: "OpenLute OL-R1: 7 courses, 596.32 mm string length.",
    overrides: {},
  },
  {
    name: "R8",
    description:
      "OL-R1 body with 8 courses; the neck, nut, bridge and pegbox widen and lengthen to fit.",
    overrides: { courses: 8 },
  },
  {
    name: "R6-travel",
    description:
      "Travel size: 6 courses at 550 mm string length; the body is scaled to x0.922 (550 / 596.32) in length and width.",
    overrides: {
      courses: 6,
      string_length: 550.0,
      body_length: 399.47,
      body_width: 268.95,
    },
  },
  {
    name: "R7-travel",
    description:
      "Travel size: the R6-travel body and 550 mm string length with 7 courses.",
    overrides: {
      courses: 7,
      string_length: 550.0,
      body_length: 399.47,
      body_width: 268.95,
    },
  },
  {
    name: "R7-slim",
    description:
      "7 courses at OL-R1's 596.32 mm string length on a slimmer body: 267 mm wide, and shallower with it (the bowl depth is half the width). The same length as R7; R7-travel is the shorter one.",
    overrides: {
      courses: 7,
      body_width: 267.0,
    },
  },
];

const PRESET_BY_LOWER = new Map(
  PRESETS.map((preset) => [preset.name.toLowerCase(), preset]),
);

export function presetNames(): string[] {
  return PRESETS.map((preset) => preset.name).sort((a, b) => a.localeCompare(b));
}

export class UnknownPresetError extends Error {
  constructor(name: string) {
    super(
      `unknown preset ${JSON.stringify(name)}; known presets: ${presetNames().join(", ")}`,
    );
    this.name = "UnknownPresetError";
  }
}

/** Canonical preset name after applying `RENAMED`. */
export function canonicalPresetName(name: string): string {
  const renamed = RENAMED[name.toLowerCase()];
  return renamed ?? name;
}

export function renameNote(name: string): string | undefined {
  const next = RENAMED[name.toLowerCase()];
  return next === undefined ? undefined : `preset ${name} was renamed ${next}`;
}

export function loadPreset(name: string): Preset {
  const canonical = canonicalPresetName(name);
  const preset = PRESET_BY_LOWER.get(canonical.toLowerCase());
  if (preset === undefined) {
    throw new UnknownPresetError(name);
  }
  return preset;
}

export interface ResolvedPreset {
  readonly preset: Preset;
  readonly requestedName: string;
  readonly renameNote: string | undefined;
  /** Preset overrides, then caller overrides on top (later wins). */
  readonly overrides: ParamOverrides;
}

/**
 * Merge a preset's overrides with caller overrides. Does not validate.
 */
export function resolvePreset(
  presetName: string,
  overrides: ParamOverrides = {},
): ResolvedPreset {
  const preset = loadPreset(presetName);
  return {
    preset,
    requestedName: presetName,
    renameNote: renameNote(presetName),
    overrides: { ...preset.overrides, ...overrides },
  };
}
