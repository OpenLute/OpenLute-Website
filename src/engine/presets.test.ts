import { describe, expect, it } from "vitest";
import { computeParams } from "./params";
import { checkPrintability } from "./printability";
import { PRESETS, RENAMED, loadPreset, presetNames, resolvePreset } from "./presets";
import { validateOverrides } from "./validate";

const PRESET_NAMES = ["R7", "R8", "R6-travel", "R7-travel", "R7-slim"] as const;

describe("presets", () => {
  it("lists the five real OpenLute presets", () => {
    expect(presetNames()).toEqual(
      ["R6-travel", "R7", "R7-slim", "R7-travel", "R8"].sort((a, b) =>
        a.localeCompare(b),
      ),
    );
    expect(PRESETS).toHaveLength(5);
  });

  it.each(PRESET_NAMES)(
    "%s resolves, validates with 0 errors, and fits the default bed",
    (name) => {
      const resolved = resolvePreset(name);
      expect(resolved.preset.name).toBe(name);
      expect(validateOverrides(resolved.overrides)).toEqual([]);
      const params = computeParams(resolved.overrides);
      expect(params.courses).toBeGreaterThanOrEqual(6);
      expect(params.courses).toBeLessThanOrEqual(8);
      const report = checkPrintability(params);
      expect(report.fits).toBe(true);
      expect(report.needsCentrelineSplit).toBe(false);
      expect(report.problems).toEqual([]);
    },
  );

  it("resolves renamed aliases r6-small and r7-small", () => {
    expect(RENAMED["r6-small"]).toBe("R6-travel");
    expect(RENAMED["r7-small"]).toBe("R7-travel");
    expect(loadPreset("r6-small").name).toBe("R6-travel");
    expect(loadPreset("R7-small").name).toBe("R7-travel");
    expect(resolvePreset("r6-small").renameNote).toMatch(/renamed R6-travel/);
  });

  it("does not treat R7-travel as an alias of R7-slim", () => {
    expect(loadPreset("R7-travel").name).toBe("R7-travel");
    expect(loadPreset("R7-slim").overrides.body_width).toBe(267);
  });

  it("lets caller overrides win over the preset", () => {
    const resolved = resolvePreset("R8", { courses: 7, body_width: 280 });
    expect(resolved.overrides.courses).toBe(7);
    expect(resolved.overrides.body_width).toBe(280);
  });

  it("throws on an unknown preset", () => {
    expect(() => loadPreset("R9")).toThrow(/unknown preset/);
  });
});
