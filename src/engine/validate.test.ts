import { describe, expect, it } from "vitest";
import { validateOverrides } from "./validate";

describe("validateOverrides", () => {
  it("accepts an empty override set (OL-R1 defaults)", () => {
    expect(validateOverrides({})).toEqual([]);
  });

  it("rejects unknown, derived, and const keys", () => {
    const issues = validateOverrides({
      not_a_param: 1,
      neck_length: 200,
      nut_length: 5,
    });
    expect(issues.map((i) => i.code).sort()).toEqual(
      ["const_key", "derived_key", "unknown_key"].sort(),
    );
  });

  it("rejects non-finite numbers", () => {
    const issues = validateOverrides({
      string_length: Number.NaN,
      body_width: Number.POSITIVE_INFINITY,
    });
    expect(issues.every((i) => i.code === "non_finite")).toBe(true);
    expect(issues).toHaveLength(2);
  });

  it("accepts courses 6, 7, and 8", () => {
    expect(validateOverrides({ courses: 6 })).toEqual([]);
    expect(validateOverrides({ courses: 7 })).toEqual([]);
    expect(validateOverrides({ courses: 8 })).toEqual([]);
  });

  it("rejects courses outside 6..8 or non-integers", () => {
    expect(validateOverrides({ courses: 5 })[0]?.code).toBe("courses_bounds");
    expect(validateOverrides({ courses: 9 })[0]?.code).toBe("courses_bounds");
    expect(validateOverrides({ courses: 7.5 })[0]?.code).toBe("courses_bounds");
  });

  it("rejects out-of-range params and includes the recorded failure reason", () => {
    const issues = validateOverrides({ body_width: 200 });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe("out_of_range");
    expect(issues[0]?.alias).toBe("body_width");
    expect(issues[0]?.reason).toMatch(/Inlay/);
  });

  it("rejects a rose that leaves the soundboard top half", () => {
    const issues = validateOverrides({ rose_x_ratio: 0.57 });
    expect(issues.some((i) => i.code === "out_of_range" || i.code === "geometry")).toBe(
      true,
    );
  });

  it("reports a geometry failure when nut slots hit the nut side", () => {
    const issues = validateOverrides({
      courses: 7,
      neck_margin_end: 6.0167791853367305,
      nut_string_offset: -1.48,
    });
    expect(issues.some((i) => i.code === "geometry")).toBe(true);
    expect(issues.some((i) => i.message.includes("nut side"))).toBe(true);
  });
});
