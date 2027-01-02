import { describe, expect, it } from "vitest";
import {
  defaultSession,
  evaluateSession,
  resetOverrides,
  withOverride,
  withPreset,
} from "./session";

describe("configurator session", () => {
  it("starts on R7 with the default bed", () => {
    const view = evaluateSession(defaultSession());
    expect(view.params?.courses).toBe(7);
    expect(view.params?.string_length).toBe(596.32);
    expect(view.issues).toEqual([]);
    expect(view.printability?.fits).toBe(true);
    expect(view.outline.length).toBeGreaterThan(10);
    expect(view.geometry.every((check) => check.ok)).toBe(true);
  });

  it("updates derived metrics when switching presets", () => {
    const r6 = evaluateSession(withPreset(defaultSession(), "R6-travel"));
    expect(r6.params?.courses).toBe(6);
    expect(r6.params?.string_length).toBe(550);
    expect(r6.params?.body_width).toBe(268.95);
    expect(r6.params?.pegbox_length).toBeCloseTo(161.69, 2);

    const r8 = evaluateSession(withPreset(defaultSession(), "R8"));
    expect(r8.params?.courses).toBe(8);
    expect(r8.params?.pegbox_length).toBeCloseTo(208.31, 2);
  });

  it("applies values and range warnings for user overrides", () => {
    const overridden = withOverride(defaultSession(), "string_length", 550, 596.32);
    const view = evaluateSession(overridden);
    expect(view.hasOverrides).toBe(true);
    expect(view.params?.string_length).toBe(550);

    const wide = evaluateSession(
      withOverride(defaultSession(), "body_width", 200, 291.6),
    );
    expect(wide.issues.some((issue) => issue.code === "out_of_range")).toBe(true);
    expect(wide.issues[0]?.reason).toBeTruthy();
  });

  it("lets R7 courses move across the valid 6 to 8 range", () => {
    const six = evaluateSession(withOverride(defaultSession(), "courses", 6, 7));
    expect(six.params?.courses).toBe(6);
    expect(six.params?.pegbox_length).toBeCloseTo(161.69, 2);
    expect(six.params?.string_spread_nut).toBeCloseTo(45.6, 2);
    expect(six.issues).toEqual([]);
    expect(six.outline.length).toBeGreaterThan(10);

    const eight = evaluateSession(withOverride(defaultSession(), "courses", 8, 7));
    expect(eight.params?.courses).toBe(8);
    expect(eight.params?.pegbox_length).toBeCloseTo(208.31, 2);
    expect(eight.issues).toEqual([]);
  });

  it("draws the body's end as wide as an 8-course neck", () => {
    const state = { ...defaultSession(), comparePreset: "R8" };
    const view = evaluateSession(withOverride(state, "courses", 8, 7));
    const outlines = [
      [view.params, view.outline],
      [view.compareParams, view.compareOutline],
    ] as const;
    for (const [p, outline] of outlines) {
      if (p === undefined) {
        throw new Error("8 courses should evaluate");
      }
      const end = outline.reduce((a, b) => (b.x > a.x ? b : a));
      const neck = p.fretboard_half_start + p.fretboard_inset;
      expect(end.y).toBeCloseTo(neck + p.body_end_lip, 9);
    }
  });

  it("lets other presets change courses without snapping back", () => {
    const r8 = evaluateSession(
      withOverride(withPreset(defaultSession(), "R8"), "courses", 6, 8),
    );
    expect(r8.params?.courses).toBe(6);

    const travel = evaluateSession(
      withOverride(withPreset(defaultSession(), "R6-travel"), "courses", 8, 6),
    );
    expect(travel.params?.courses).toBe(8);

    const slim = evaluateSession(
      withOverride(withPreset(defaultSession(), "R7-slim"), "courses", 6, 7),
    );
    expect(slim.params?.courses).toBe(6);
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
