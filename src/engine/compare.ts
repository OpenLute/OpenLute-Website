/**
 * Side-by-side comparison of two evaluated lute configurations.
 * Pure TypeScript: no DOM. Deltas are current − baseline.
 */
import {
  DEFAULT_BED,
  DEFAULT_MARGIN,
  checkPrintability,
  layoutPrintPlates,
  type BedSize,
  type PartBox,
} from "./printability";
import { analyzeCentrelineSplit } from "./split";
import type { LuteParams } from "./types";

export const COMPARE_METRIC_KEYS = [
  "courses",
  "string_length",
  "body_length",
  "body_width",
  "neck_length",
  "pegbox_length",
  "string_spread_nut",
  "string_spread_bridge",
] as const;

export type CompareMetricKey = (typeof COMPARE_METRIC_KEYS)[number];

export type CompareUnit = "mm" | "courses" | "plates" | "status";

export interface CompareMetric {
  readonly key: string;
  readonly label: string;
  readonly unit: CompareUnit;
  readonly current: number;
  readonly baseline: number;
  readonly delta: number;
}

export interface CompareStatus {
  readonly currentFits: boolean;
  readonly baselineFits: boolean;
  readonly currentNeedsCentrelineSplit: boolean;
  readonly baselineNeedsCentrelineSplit: boolean;
  readonly currentPlates: number;
  readonly baselinePlates: number;
}

export interface ComparisonReport {
  readonly metrics: readonly CompareMetric[];
  readonly status: CompareStatus;
}

const METRIC_LABELS: Readonly<Record<CompareMetricKey, string>> = {
  courses: "Courses",
  string_length: "String length",
  body_length: "Body length",
  body_width: "Body width",
  neck_length: "Neck length",
  pegbox_length: "Pegbox length",
  string_spread_nut: "String spread, nut",
  string_spread_bridge: "String spread, bridge",
};

function metricUnit(key: CompareMetricKey): CompareUnit {
  return key === "courses" ? "courses" : "mm";
}

function metricValue(params: LuteParams, key: CompareMetricKey): number {
  const value = params[key];
  return key === "courses" ? Math.trunc(value) : value;
}

/**
 * Exact parameter and derived-metric deltas between the current configuration
 * and a comparison baseline, plus plate count and bed-fit / split status.
 * `currentParts` replaces the estimated parts of the current configuration, and
 * `currentCutToSize` marks them as already split.
 */
export function compareConfigurations(
  current: LuteParams,
  baseline: LuteParams,
  bed: BedSize = DEFAULT_BED,
  margin: number = DEFAULT_MARGIN,
  currentParts?: readonly PartBox[],
  currentCutToSize: boolean = false,
): ComparisonReport {
  const metrics: CompareMetric[] = COMPARE_METRIC_KEYS.map((key) => {
    const currentValue = metricValue(current, key);
    const baselineValue = metricValue(baseline, key);
    return {
      key,
      label: METRIC_LABELS[key],
      unit: metricUnit(key),
      current: currentValue,
      baseline: baselineValue,
      delta: currentValue - baselineValue,
    };
  });

  const currentPrint = checkPrintability(
    current,
    bed,
    margin,
    currentParts,
    currentCutToSize,
  );
  const baselinePrint = checkPrintability(baseline, bed, margin);
  const currentSplit = analyzeCentrelineSplit(current, bed, margin);
  const baselineSplit = analyzeCentrelineSplit(baseline, bed, margin);
  const currentLayout = layoutPrintPlates(
    current,
    bed,
    margin,
    undefined,
    currentParts,
  );
  const baselineLayout = layoutPrintPlates(baseline, bed, margin);

  metrics.push({
    key: "plates",
    label: "Print plates",
    unit: "plates",
    current: currentLayout.plates,
    baseline: baselineLayout.plates,
    delta: currentLayout.plates - baselineLayout.plates,
  });

  return {
    metrics,
    status: {
      currentFits: currentPrint.fits,
      baselineFits: baselinePrint.fits,
      currentNeedsCentrelineSplit: !currentCutToSize && currentSplit.needed,
      baselineNeedsCentrelineSplit: baselineSplit.needed,
      currentPlates: currentLayout.plates,
      baselinePlates: baselineLayout.plates,
    },
  };
}
