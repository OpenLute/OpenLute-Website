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
  it("parses the baked R7 pack and keeps room for later preset ids", () => {
    const manifest = parsePresetMeshManifest(manifestJson);
    const pack = manifest.presets.r7;
    expect(pack).toBeDefined();
    if (pack === undefined) {
      return;
    }
    expect(pack.presetId).toBe("r7");
    expect(pack.license).toBe("CERN-OHL-S-2.0");
    expect(pack.parts).toHaveLength(16);
    expect(pack.parts.map((part) => part.id)).toEqual([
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
    ]);
    expect(pack.zipFile).toBe("r7/R7_all_stls.zip");
    expect(pack.parts.every((part) => part.sizeBytes > 0)).toBe(true);
    expect(manifest.presets.r8).toBeUndefined();
    expect(bakedPackForPreset(manifest, "R7")?.presetId).toBe("r7");
    expect(bakedPackForPreset(manifest, "R8")).toBeUndefined();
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
