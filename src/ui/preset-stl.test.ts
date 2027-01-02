import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPrintability, computeParams } from "../engine";
import {
  bakedPacksForPreset,
  fetchPresetMeshManifest,
  isExactPresetMatch,
  packForLayout,
  packPartBoxes,
  parsePresetMeshManifest,
  presetAssetUrl,
  presetIdFromName,
  presetManifestUrl,
  resetPresetMeshManifestCache,
} from "./preset-stl";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const manifestJson = JSON.parse(
  readFileSync(join(repoRoot, "public/presets/manifest.json"), "utf8"),
) as unknown;

const sourceConfig = JSON.parse(
  readFileSync(join(repoRoot, "openlute-source.json"), "utf8"),
) as { commit: string };

afterEach(() => {
  resetPresetMeshManifestCache();
  vi.unstubAllGlobals();
});

describe("preset STL manifest helpers", () => {
  it("lists each preset's layouts with the recommended one first", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const summary = Object.values(manifest.presets)
      .flat()
      .map((pack) => [
        pack.presetId,
        pack.layoutId,
        pack.zipFile,
        pack.parts.length,
        pack.printed,
      ]);
    expect(summary).toEqual([
      ["r7", "fusion", "r7/fusion/OL-R1_fusion-original_all_stls.zip", 16, true],
      ["r7", "full", "r7/R7_all_stls.zip", 16, false],
      ["r8", "full", "r8/R8_all_stls.zip", 16, false],
      ["r6-travel", "full", "r6-travel/R6-travel_all_stls.zip", 16, false],
      [
        "r6-travel",
        "split",
        "r6-travel/split-220/R6-travel-split-220_all_stls.zip",
        21,
        false,
      ],
      ["r7-travel", "full", "r7-travel/R7-travel_all_stls.zip", 16, false],
      [
        "r7-travel",
        "split",
        "r7-travel/split-220/R7-travel-split-220_all_stls.zip",
        21,
        false,
      ],
      ["r7-slim", "full", "r7-slim/R7-slim_all_stls.zip", 16, false],
    ]);
  });

  it("credits each layout to its own folder at the pinned commit", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const root = `https://github.com/OpenLute/OpenLute/tree/${sourceConfig.commit}/instruments/renaissance/OL-R1`;
    const sources = Object.values(manifest.presets)
      .flat()
      .map((pack) => pack.source);
    expect(sourceConfig.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(sources).toEqual([
      `${root}/7-course/original-fusion/printable`,
      `${root}/7-course/printable/bed-305`,
      `${root}/8-course/printable/bed-305`,
      `${root}/6-course-travel/printable/bed-305`,
      `${root}/6-course-travel/printable/bed-220`,
      `${root}/7-course-travel/printable/bed-305`,
      `${root}/7-course-travel/printable/bed-220`,
      `${root}/7-course-slim/printable/bed-305`,
    ]);
  });

  it("says when a layout has not been printed", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    for (const pack of Object.values(manifest.presets).flat()) {
      expect(pack.license).toBe("CERN-OHL-S-2.0");
      expect(pack.status.startsWith("Not printed yet.")).toBe(!pack.printed);
    }
  });

  it("fits every part on the bed size it states, with a 3 mm margin", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const params = computeParams({});
    for (const pack of Object.values(manifest.presets).flat()) {
      const report = checkPrintability(
        params,
        [pack.bedMm, pack.bedMm, 280],
        3,
        packPartBoxes(pack),
      );
      expect(report.problems, `${pack.presetId}/${pack.layoutId}`).toEqual([]);
      expect(report.parts).toHaveLength(pack.parts.length);
    }
  });

  it("measures the real split parts", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const split = packForLayout(bakedPacksForPreset(manifest, "R7-travel"), "split");
    const boxes = new Map(
      (split === undefined ? [] : packPartBoxes(split)).map((box) => [box.name, box]),
    );
    expect(boxes.get("BowlBottomBass")?.size.x).toBeCloseTo(209.0, 1);
    expect(boxes.get("BowlBottomBass")?.size.y).toBeCloseTo(146.35, 1);
    expect(boxes.get("Neck")?.size.x).toBeCloseTo(221.9, 1);
    expect(boxes.get("Pegbox")?.size.z).toBeCloseTo(185, 1);
  });

  it("traces the real part shapes, with the rosette and the bowl's glue strip", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const split = packForLayout(bakedPacksForPreset(manifest, "R7-travel"), "split");
    const parts = new Map((split?.parts ?? []).map((part) => [part.id, part]));

    // Seam edge at y = 0, with a strip that steps out to y = 12.
    const seam = (parts.get("BowlTopBass")?.shape ?? [])
      .flat()
      .filter(([, y]) => y > -0.3);
    expect(seam).not.toHaveLength(0);
    for (const [, y] of seam) {
      expect(Math.min(Math.abs(y), Math.abs(y - 12))).toBeLessThan(0.3);
    }

    for (const pack of Object.values(manifest.presets).flat()) {
      const rosettes = pack.parts.filter((part) => part.shape.length > 20);
      expect(rosettes.map((part) => part.id)).toEqual([
        pack.layoutId === "split" ? "SoundboardTopMain" : "SoundboardTop",
      ]);
      for (const part of pack.parts) {
        const drawn = part.shape.flat();
        for (const axis of [0, 1] as const) {
          const real = part.outline.map((point) => point[axis]);
          const shown = drawn.map((point) => point[axis]);
          expect(Math.abs(Math.min(...shown) - Math.min(...real))).toBeLessThan(0.3);
          expect(Math.abs(Math.max(...shown) - Math.max(...real))).toBeLessThan(0.3);
        }
      }
    }
  });

  it("falls back to the default layout when a preset lacks the chosen one", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const travel = bakedPacksForPreset(manifest, "R7-travel");
    expect(packForLayout(travel, undefined)?.layoutId).toBe("full");
    expect(packForLayout(travel, "split")?.layoutId).toBe("split");
    const r7 = bakedPacksForPreset(manifest, "R7");
    expect(packForLayout(r7, "split")?.layoutId).toBe("fusion");
    expect(packForLayout(bakedPacksForPreset(manifest, "unknown"), "full")).toBe(
      undefined,
    );
  });

  it("rejects a malformed manifest", () => {
    expect(() => parsePresetMeshManifest({})).toThrow(/presets object/);
    expect(() =>
      parsePresetMeshManifest({ presets: { r7: [{ presetId: "r8" }] } }),
    ).toThrow(/does not match/);
    expect(() => parsePresetMeshManifest({ presets: { r7: [] } })).toThrow(
      /array of layouts/,
    );
  });

  it("maps session preset names onto manifest ids", () => {
    expect(presetIdFromName("R7")).toBe("r7");
    expect(presetIdFromName("R6-travel")).toBe("r6-travel");
    expect(presetIdFromName("r7-small")).toBe("r7-travel");
    expect(presetIdFromName("unknown")).toBeUndefined();
  });

  it("treats an unmodified baked preset as an exact match", () => {
    expect(isExactPresetMatch({ preset: "R7", overrides: {} }, "r7")).toBe(true);
    expect(
      isExactPresetMatch({ preset: "R7", overrides: { body_width: 280 } }, "r7"),
    ).toBe(false);
    expect(isExactPresetMatch({ preset: "R8", overrides: {} }, "r7")).toBe(false);
    expect(isExactPresetMatch({ preset: "R8", overrides: {} }, "r8")).toBe(true);
  });

  it("resolves asset URLs against the Vite base path", () => {
    expect(presetManifestUrl("/")).toBe("/presets/manifest.json");
    expect(presetAssetUrl("r7/R7_BowlBottom.stl", "/")).toBe(
      "/presets/r7/R7_BowlBottom.stl",
    );
    expect(presetAssetUrl("r7/fusion/OL_R1_Strap Handle.stl", "/")).toBe(
      "/presets/r7/fusion/OL_R1_Strap%20Handle.stl",
    );
    expect(presetManifestUrl("/subpath/")).toBe("/subpath/presets/manifest.json");
    expect(presetAssetUrl("r7/R7_all_stls.zip", "/subpath")).toBe(
      "/subpath/presets/r7/R7_all_stls.zip",
    );
  });

  it("fetches and caches the manifest once", async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify(manifestJson), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const first = await fetchPresetMeshManifest(fetchImpl, "/");
    const second = await fetchPresetMeshManifest(fetchImpl, "/");
    expect(first.presets.r7?.[0]?.parts).toHaveLength(16);
    expect(second).toBe(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("/presets/manifest.json");
  });
});
