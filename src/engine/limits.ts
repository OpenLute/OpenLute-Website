/**
 * Tested parameter ranges from OpenLute FreeCAD `docs/param-limits.json`.
 * `last_ok` is the farthest value that still built clean; past it the geometry
 * is known to break or was never tested.
 */
import limitsJson from "./data/param-limits.json";

export interface LimitDirection {
  readonly last_ok: number | null;
  readonly first_fail: number | null;
  readonly reason: string | null;
}

export interface ParamLimit {
  readonly reference: number;
  readonly down: LimitDirection;
  readonly up: LimitDirection;
}

export type ParamLimitsFile = Readonly<Record<string, ParamLimit>>;

export const PARAM_LIMITS: ParamLimitsFile = limitsJson as ParamLimitsFile;

export interface TestedRange {
  readonly low: number;
  readonly high: number;
}

/** `{alias: {low, high}}` using `down.last_ok` and `up.last_ok`. */
export function loadLimits(
  data: ParamLimitsFile = PARAM_LIMITS,
): Readonly<Record<string, TestedRange>> {
  const limits: Record<string, TestedRange> = {};
  for (const [alias, entry] of Object.entries(data)) {
    let low = entry.down.last_ok;
    let high = entry.up.last_ok;
    if (low !== null && high !== null && low > high) {
      const swapped = low;
      low = high;
      high = swapped;
    }
    if (low !== null && high !== null) {
      limits[alias] = { low, high };
    }
  }
  return limits;
}

export const TESTED_RANGES = loadLimits();

export function limitFor(alias: string): ParamLimit | undefined {
  return PARAM_LIMITS[alias];
}

/** Failure reason recorded at `first_fail` in the direction the value left. */
export function outOfRangeReason(alias: string, value: number): string | undefined {
  const entry = PARAM_LIMITS[alias];
  if (entry === undefined) {
    return undefined;
  }
  const range = TESTED_RANGES[alias];
  if (range === undefined) {
    return undefined;
  }
  if (value < range.low) {
    return entry.down.reason ?? "never tested below the last OK value";
  }
  if (value > range.high) {
    return entry.up.reason ?? "never tested above the last OK value";
  }
  return undefined;
}
