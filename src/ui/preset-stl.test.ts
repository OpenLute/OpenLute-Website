import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bakedPackForPreset,
  fetchPresetMeshManifest,
  isExactPresetMatch,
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

afterEach(() => {
  resetPresetMeshManifestCache();
  vi.unstubAllGlobals();
});

describe("preset STL manifest helpers", () => {
  it("parses baked 16-part packs for all five presets", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const expected = [
      ["r7", "R7 (OL-R1 7-course)", "r7/R7_all_stls.zip"],
      ["r8", "R8 (8-course)", "r8/R8_all_stls.zip"],
      ["r6-travel", "R6-travel (6-course travel)", "r6-travel/R6-travel_all_stls.zip"],
      ["r7-travel", "R7-travel (7-course travel)", "r7-travel/R7-travel_all_stls.zip"],
      ["r7-slim", "R7-slim (7-course slim)", "r7-slim/R7-slim_all_stls.zip"],
    ] as const;
    const partIds = [
      "Neck",
      "Pegbox",
      "Fretboard",
      "Nut",
      "SoundboardBottom",
      "SoundboardTop",
      "BottomBrace1",
      "BottomBrace2",
      "BottomBrace3",
      "BottomBrace4",
      "TopBrace1",
      "TopBrace2",
      "SoundboardConnector",
      "BowlBottom",
      "BowlTop",
      "StrapHandle",
    ];
    for (const [presetId, label, zipFile] of expected) {
      const pack = manifest.presets[presetId];
      expect(pack).toBeDefined();
      if (pack === undefined) {
        continue;
      }
      expect(pack.presetId).toBe(presetId);
      expect(pack.label).toBe(label);
      expect(pack.license).toBe("CERN-OHL-S-2.0");
      expect(pack.parts).toHaveLength(16);
      expect(pack.parts.map((part) => part.id)).toEqual(partIds);
      expect(pack.zipFile).toBe(zipFile);
      expect(pack.zipSizeBytes).toBeGreaterThan(0);
      expect(pack.parts.every((part) => part.sizeBytes > 0)).toBe(true);
    }
    expect(bakedPackForPreset(manifest, "R7")?.presetId).toBe("r7");
    expect(bakedPackForPreset(manifest, "R8")?.presetId).toBe("r8");
    expect(bakedPackForPreset(manifest, "R6-travel")?.presetId).toBe("r6-travel");
    expect(bakedPackForPreset(manifest, "R7-travel")?.presetId).toBe("r7-travel");
    expect(bakedPackForPreset(manifest, "R7-slim")?.presetId).toBe("r7-slim");
  });

  it("rejects a malformed manifest", () => {
    expect(() => parsePresetMeshManifest({})).toThrow(/presets object/);
    expect(() =>
      parsePresetMeshManifest({ presets: { r7: { presetId: "r8" } } }),
    ).toThrow(/does not match/);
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
    expect(presetManifestUrl("/openlute-config-params/")).toBe(
      "/openlute-config-params/presets/manifest.json",
    );
    expect(presetAssetUrl("r7/R7_all_stls.zip", "/openlute-config-params")).toBe(
      "/openlute-config-params/presets/r7/R7_all_stls.zip",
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
    expect(first.presets.r7?.parts).toHaveLength(16);
    expect(second).toBe(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("/presets/manifest.json");
  });
});
