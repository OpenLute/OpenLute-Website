/**
 * Deterministic `python3 -m openlute.build` command generator.
 * Flags match openlute-freecad `openlute/build.py`.
 */
import { computeParams } from "./params";
import { resolvePreset } from "./presets";
import type { ParamOverrides } from "./types";

export const DEFAULT_BED = [305, 305, 280] as const;
export const DEFAULT_MARGIN = 3;

export interface BuildCommandOptions {
  readonly preset: string;
  readonly overrides?: ParamOverrides;
  readonly bed?: readonly [number, number, number];
  readonly margin?: number;
  readonly out: string;
}

const SAFE_TOKEN = /^[A-Za-z0-9_./:=+-]+$/;

/** POSIX-safe quoting: leave simple tokens bare, otherwise single-quote. */
export function quoteShell(token: string): string {
  if (token.length > 0 && SAFE_TOKEN.test(token)) {
    return token;
  }
  return `'${token.replace(/'/g, `'\\''`)}'`;
}

function formatNumber(value: number): string {
  if (Object.is(value, -0)) {
    return "0";
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return String(value);
}

function formatBed(bed: readonly [number, number, number]): string {
  return `${formatNumber(bed[0])}x${formatNumber(bed[1])}x${formatNumber(bed[2])}`;
}

function sameNumber(a: number, b: number): boolean {
  return a === b;
}

/**
 * Build the exact CLI invocation. Overrides that already equal the resolved
 * preset values are omitted. Default bed and margin are omitted.
 */
export function generateBuildCommand(options: BuildCommandOptions): string {
  const resolved = resolvePreset(options.preset);
  const presetParams = computeParams(resolved.overrides);
  const extra = options.overrides ?? {};

  const parts = [
    "python3",
    "-m",
    "openlute.build",
    "--preset",
    quoteShell(resolved.preset.name),
  ];

  const keys = Object.keys(extra).sort((a, b) => a.localeCompare(b));
  for (const key of keys) {
    const value = extra[key];
    if (value === undefined) {
      continue;
    }
    const presetValue =
      key in presetParams ? presetParams[key as keyof typeof presetParams] : undefined;
    if (typeof presetValue === "number" && sameNumber(presetValue, value)) {
      continue;
    }
    parts.push("--set", quoteShell(`${key}=${formatNumber(value)}`));
  }

  const bed = options.bed ?? DEFAULT_BED;
  if (
    bed[0] !== DEFAULT_BED[0] ||
    bed[1] !== DEFAULT_BED[1] ||
    bed[2] !== DEFAULT_BED[2]
  ) {
    parts.push("--bed", quoteShell(formatBed(bed)));
  }

  const margin = options.margin ?? DEFAULT_MARGIN;
  if (margin !== DEFAULT_MARGIN) {
    parts.push("--margin", quoteShell(formatNumber(margin)));
  }

  parts.push("--out", quoteShell(options.out));
  return parts.join(" ");
}
