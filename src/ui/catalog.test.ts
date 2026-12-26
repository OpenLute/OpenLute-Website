import { describe, expect, it } from "vitest";
import { editableNames } from "../engine";
import { PARAM_GROUPS, allControlSpecs, controlSpec, groupedAliases } from "./catalog";

describe("parameter catalog", () => {
  it("covers every editable engine alias exactly once", () => {
    const grouped = groupedAliases();
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...editableNames()].sort());
    expect(PARAM_GROUPS).toHaveLength(5);
  });

  it("exposes tested last_ok ranges for key instrument params", () => {
    const stringLength = controlSpec("string_length");
    expect(stringLength.range?.low).toBeCloseTo(357.792, 3);
    expect(stringLength.range?.high).toBeCloseTo(655.952, 3);
    expect(stringLength.unit).toBe("mm");
    expect(stringLength.sliderMin).toBeLessThanOrEqual(stringLength.range?.low ?? 0);
    expect(stringLength.sliderMax).toBeGreaterThanOrEqual(
      stringLength.range?.high ?? 0,
    );
    const courses = controlSpec("courses");
    expect(courses.integer).toBe(true);
    expect(courses.step).toBe(1);
    expect(courses.range).toEqual({ low: 6, high: 8 });
    expect(courses.sliderMin).toBe(6);
    expect(courses.sliderMax).toBe(8);
    expect(courses.sliderMin).toBeLessThan(courses.sliderMax);
  });

  it("builds a control spec for every editable name", () => {
    expect(allControlSpecs()).toHaveLength(editableNames().length);
  });
});
