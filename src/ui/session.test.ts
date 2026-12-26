import { describe, expect, it } from "vitest";
import {
  defaultSession,
  evaluateSession,
  resetOverrides,
  withOverride,
  withPreset,
} from "./session";

describe("configurator session", () => {
  it("starts on R7 with the default bed and a bare CLI command", () => {
    const view = evaluateSession(defaultSession());
    expect(view.params?.courses).toBe(7);
    expect(view.params?.string_length).toBe(596.32);
    expect(view.command).toBe("python3 -m openlute.build --preset R7 --out out");
    expect(view.issues).toEqual([]);
    expect(view.printability?.fits).toBe(true);
    expect(view.outline.length).toBeGreaterThan(10);
    expect(view.geometry.every((check) => check.ok)).toBe(true);
  });

  it("updates derived metrics and the CLI when switching presets", () => {
    const r6 = evaluateSession(withPreset(defaultSession(), "R6-travel"));
    expect(r6.params?.courses).toBe(6);
    expect(r6.params?.string_length).toBe(550);
    expect(r6.params?.body_width).toBe(268.95);
    expect(r6.params?.pegbox_length).toBeCloseTo(161.69, 2);
    expect(r6.command).toContain("--preset R6-travel");

    const r8 = evaluateSession(withPreset(defaultSession(), "R8"));
    expect(r8.params?.courses).toBe(8);
    expect(r8.params?.pegbox_length).toBeCloseTo(208.31, 2);
    expect(r8.command).toContain("--preset R8");
  });

  it("emits --set flags and range warnings for user overrides", () => {
    const overridden = withOverride(defaultSession(), "string_length", 550, 596.32);
    const view = evaluateSession(overridden);
    expect(view.hasOverrides).toBe(true);
    expect(view.command).toContain("--set string_length=550");
    expect(view.params?.string_length).toBe(550);

    const wide = evaluateSession(
      withOverride(defaultSession(), "body_width", 200, 291.6),
    );
    expect(wide.issues.some((issue) => issue.code === "out_of_range")).toBe(true);
    expect(wide.issues[0]?.reason).toBeTruthy();
    expect(wide.command).toContain("--set body_width=200");
  });

  it("clears overrides on reset and omits values that match the preset", () => {
    const changed = withOverride(defaultSession(), "body_width", 280, 291.6);
    const restored = evaluateSession(withOverride(changed, "body_width", 291.6, 291.6));
    expect(restored.hasOverrides).toBe(false);
    expect(evaluateSession(resetOverrides(changed)).hasOverrides).toBe(false);
  });

  it("compares the current R7 build against the R6-travel baseline", () => {
    const view = evaluateSession({
      ...defaultSession(),
      compareEnabled: true,
      comparePreset: "R6-travel",
    });
    expect(view.compareParams?.courses).toBe(6);
    expect(view.compareOutline.length).toBeGreaterThan(10);
    const courses = view.comparison?.metrics.find((metric) => metric.key === "courses");
    expect(courses?.delta).toBe(1);
    expect(view.split?.needed).toBe(false);
  });

  it("flags a centreline split when body_width exceeds the usable bed", () => {
    const view = evaluateSession(
      withOverride(defaultSession(), "body_width", 400, 291.6),
    );
    expect(view.split?.needed).toBe(true);
    expect(view.split?.affectedParts).toContain("SoundboardBottom");
    expect(view.split?.halvesFit).toBe(true);
  });
});
