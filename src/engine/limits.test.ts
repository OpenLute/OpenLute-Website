import { describe, expect, it } from "vitest";
import { PARAM_LIMITS, TESTED_RANGES, loadLimits } from "./limits";

describe("param limits", () => {
  it("loads every tested alias from param-limits.json", () => {
    expect(Object.keys(PARAM_LIMITS)).toHaveLength(49);
    expect(TESTED_RANGES.body_length).toEqual({
      low: 389.79900000000004,
      high: 649.665,
    });
    expect(TESTED_RANGES.body_width?.low).toBe(233.28000000000003);
    expect(TESTED_RANGES.body_width?.high).toBe(437.40000000000003);
    expect(PARAM_LIMITS.string_length?.reference).toBe(596.32);
  });

  it("orders swapped low/high bounds", () => {
    const swapped = loadLimits({
      demo: {
        reference: 1,
        down: { last_ok: 2, first_fail: 3, reason: "x" },
        up: { last_ok: 0, first_fail: -1, reason: "y" },
      },
    });
    expect(swapped.demo).toEqual({ low: 0, high: 2 });
  });
});
