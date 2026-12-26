import { describe, expect, it } from "vitest";
import { generateBuildCommand, quoteShell } from "./cli";

describe("generateBuildCommand", () => {
  it("emits the default R7 build command", () => {
    expect(generateBuildCommand({ preset: "R7", out: "out" })).toBe(
      "python3 -m openlute.build --preset R7 --out out",
    );
  });

  it("omits overrides that already equal the preset values", () => {
    expect(
      generateBuildCommand({
        preset: "R8",
        overrides: { courses: 8 },
        out: "out",
      }),
    ).toBe("python3 -m openlute.build --preset R8 --out out");

    expect(
      generateBuildCommand({
        preset: "R7",
        overrides: { courses: 7, string_length: 596.32 },
        out: "out",
      }),
    ).toBe("python3 -m openlute.build --preset R7 --out out");
  });

  it("emits --set for real overrides, sorted by key", () => {
    expect(
      generateBuildCommand({
        preset: "R7",
        overrides: { string_length: 550, courses: 6 },
        out: "DIR",
      }),
    ).toBe(
      "python3 -m openlute.build --preset R7 --set courses=6 --set string_length=550 --out DIR",
    );
  });

  it("emits --bed and --margin only when they differ from the defaults", () => {
    expect(
      generateBuildCommand({
        preset: "R7",
        bed: [220, 220, 250],
        margin: 4,
        out: "out",
      }),
    ).toBe(
      "python3 -m openlute.build --preset R7 --bed 220x220x250 --margin 4 --out out",
    );
  });

  it("canonicalizes renamed presets and quotes unsafe paths", () => {
    expect(generateBuildCommand({ preset: "r6-small", out: "out dir" })).toBe(
      "python3 -m openlute.build --preset R6-travel --out 'out dir'",
    );
  });

  it("quotes shell tokens that contain a single quote", () => {
    expect(quoteShell("it's")).toBe(`'it'\\''s'`);
  });
});
