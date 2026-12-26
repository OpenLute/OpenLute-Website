import { describe, expect, it } from "vitest";
import { compareConfigurations, COMPARE_METRIC_KEYS } from "./compare";
import { computeParams } from "./params";
import { resolvePreset } from "./presets";

function paramsFor(name: string) {
  return computeParams(resolvePreset(name).overrides);
}

describe("preset comparison", () => {
  it("reports zero deltas when both sides are the same R7 configuration", () => {
    const r7 = paramsFor("R7");
    const report = compareConfigurations(r7, r7);
    expect(report.metrics.map((metric) => metric.key)).toEqual([
      ...COMPARE_METRIC_KEYS,
      "plates",
    ]);
    for (const metric of report.metrics) {
      expect(metric.delta).toBe(0);
      expect(metric.current).toBe(metric.baseline);
    }
    expect(report.status.currentFits).toBe(true);
    expect(report.status.baselineFits).toBe(true);
    expect(report.status.currentNeedsCentrelineSplit).toBe(false);
    expect(report.status.baselineNeedsCentrelineSplit).toBe(false);
  });

  it("computes signed R7 minus R6-travel deltas for size and course metrics", () => {
    const current = paramsFor("R7");
    const baseline = paramsFor("R6-travel");
    const report = compareConfigurations(current, baseline);
    const byKey = Object.fromEntries(
      report.metrics.map((metric) => [metric.key, metric]),
    );

    expect(byKey.courses?.current).toBe(7);
    expect(byKey.courses?.baseline).toBe(6);
    expect(byKey.courses?.delta).toBe(1);

    expect(byKey.string_length?.current).toBe(596.32);
    expect(byKey.string_length?.baseline).toBe(550);
    expect(byKey.string_length?.delta).toBeCloseTo(46.32, 10);

    expect(byKey.body_length?.current).toBe(433.11);
    expect(byKey.body_length?.baseline).toBe(399.47);
    expect(byKey.body_length?.delta).toBeCloseTo(33.64, 10);

    expect(byKey.body_width?.current).toBe(291.6);
    expect(byKey.body_width?.baseline).toBe(268.95);
    expect(byKey.body_width?.delta).toBeCloseTo(22.65, 10);

    expect(byKey.neck_length?.delta).toBeCloseTo(
      current.neck_length - baseline.neck_length,
      10,
    );
    expect(byKey.pegbox_length?.current).toBeCloseTo(185, 10);
    expect(byKey.pegbox_length?.baseline).toBeCloseTo(161.69, 2);
    expect(byKey.string_spread_nut?.delta).toBeCloseTo(
      current.string_spread_nut - baseline.string_spread_nut,
      10,
    );
    expect(byKey.string_spread_bridge?.delta).toBeCloseTo(
      current.string_spread_bridge - baseline.string_spread_bridge,
      10,
    );
    expect(byKey.plates?.unit).toBe("plates");
    expect(report.status.currentFits).toBe(true);
    expect(report.status.baselineFits).toBe(true);
  });

  it("flips bed-fit and centreline-split status when the current body is too wide", () => {
    const current = computeParams({ body_width: 400 });
    const baseline = paramsFor("R7");
    const report = compareConfigurations(current, baseline);
    expect(report.status.currentFits).toBe(false);
    expect(report.status.baselineFits).toBe(true);
    expect(report.status.currentNeedsCentrelineSplit).toBe(true);
    expect(report.status.baselineNeedsCentrelineSplit).toBe(false);
    const width = report.metrics.find((metric) => metric.key === "body_width");
    expect(width?.delta).toBeCloseTo(400 - 291.6, 10);
  });
});
