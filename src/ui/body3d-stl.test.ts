import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  FREECAD_TO_WORKSHOP_ROTATION_X,
  assemblePresetStlGroup,
  clearPresetStlCache,
  loadPresetStlGroup,
  materialForPartTag,
  materialForPresetPart,
  parseStlGeometry,
  stlGroupBounds,
} from "./body3d-stl";
import { parsePresetMeshManifest, type PresetMeshPack } from "./preset-stl";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = parsePresetMeshManifest(
  JSON.parse(readFileSync(join(repoRoot, "public/presets/manifest.json"), "utf8")),
);

function packFor(presetId: keyof typeof manifest.presets): PresetMeshPack {
  const pack = manifest.presets[presetId];
  if (pack === undefined) {
    throw new Error(`missing ${presetId} pack`);
  }
  return pack;
}

function r7Pack(): PresetMeshPack {
  return packFor("r7");
}

function binaryStlAt(z: number): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + 50);
  const view = new DataView(buffer);
  view.setUint32(80, 1, true);
  const verts = [
    [0, 0, z],
    [10, 0, z],
    [0, 10, z],
  ];
  let offset = 84;
  view.setFloat32(offset, 0, true);
  view.setFloat32(offset + 4, 0, true);
  view.setFloat32(offset + 8, 1, true);
  offset += 12;
  for (const vert of verts) {
    view.setFloat32(offset, vert[0] ?? 0, true);
    view.setFloat32(offset + 4, vert[1] ?? 0, true);
    view.setFloat32(offset + 8, vert[2] ?? 0, true);
    offset += 12;
  }
  view.setUint16(offset, 0, true);
  return buffer;
}

afterEach(() => {
  clearPresetStlCache();
});

describe("FreeCAD STL assembly", () => {
  it("maps printed parts onto the workshop MeshStandardMaterial palette", () => {
    const pack = r7Pack();
    const byId = new Map(pack.parts.map((part) => [part.id, part]));
    const bowl = byId.get("BowlBottom");
    const neck = byId.get("Neck");
    const board = byId.get("SoundboardTop");
    const nut = byId.get("Nut");
    const fretboard = byId.get("Fretboard");
    expect(bowl).toBeDefined();
    expect(neck).toBeDefined();
    expect(board).toBeDefined();
    expect(nut).toBeDefined();
    expect(fretboard).toBeDefined();
    if (
      bowl === undefined ||
      neck === undefined ||
      board === undefined ||
      nut === undefined ||
      fretboard === undefined
    ) {
      return;
    }

    const bowlMat = materialForPresetPart(bowl);
    const neckMat = materialForPresetPart(neck);
    const boardMat = materialForPresetPart(board);
    const nutMat = materialForPresetPart(nut);
    const fretMat = materialForPresetPart(fretboard);
    expect(bowlMat).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(bowlMat.color.getHex()).toBe(0x6b3f24);
    expect(neckMat.color.getHex()).toBe(0x8a5530);
    expect(boardMat.color.getHex()).toBe(0xd2ae78);
    expect(boardMat.side).toBe(THREE.DoubleSide);
    expect(nutMat.color.getHex()).toBe(0xefe4cc);
    expect(fretMat.color.getHex()).toBe(0x2c1c14);
    expect(materialForPartTag("pegbox").color.getHex()).toBe(0x8a5530);
    bowlMat.dispose();
    neckMat.dispose();
    boardMat.dispose();
    nutMat.dispose();
    fretMat.dispose();
  });

  it("rotates the assembled group by π about X into the workshop frame", () => {
    const pack = r7Pack();
    const bowl = pack.parts.find((part) => part.id === "BowlBottom");
    expect(bowl).toBeDefined();
    if (bowl === undefined) {
      return;
    }
    const geometry = parseStlGeometry(binaryStlAt(12));
    const group = assemblePresetStlGroup(pack, [{ asset: bowl, geometry }]);
    expect(group.rotation.x).toBe(FREECAD_TO_WORKSHOP_ROTATION_X);
    expect(group.rotation.x).toBe(Math.PI);
    const bounds = stlGroupBounds(group);
    expect(bounds.max.z).toBeLessThan(0);
    expect(bounds.min.z).toBeCloseTo(-12, 5);
    const mesh = group.children[0];
    expect(mesh).toBeInstanceOf(THREE.Mesh);
    if (mesh instanceof THREE.Mesh) {
      expect(mesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(mesh.userData.partId).toBe("BowlBottom");
    }
  });

  it("matches on-disk STL and zip sizes for every baked pack", () => {
    for (const presetId of ["r7", "r8", "r6-travel", "r7-travel", "r7-slim"] as const) {
      const pack = packFor(presetId);
      const zipPath = join(repoRoot, "public/presets", pack.zipFile);
      expect(statSync(zipPath).size).toBe(pack.zipSizeBytes);
      for (const part of pack.parts) {
        const partPath = join(repoRoot, "public/presets", part.file);
        expect(statSync(partPath).size).toBe(part.sizeBytes);
      }
    }
  });

  it("pins the R7 0.1 mm pack to the baked FreeCAD byte totals", () => {
    const pack = r7Pack();
    expect(pack.zipFile).toBe("r7/R7_all_stls.zip");
    expect(pack.zipSizeBytes).toBe(1_479_232);
    expect(pack.parts.reduce((sum, part) => sum + part.sizeBytes, 0)).toBe(4_020_744);
  });

  it.each(["r7", "r8", "r6-travel", "r7-travel", "r7-slim"] as const)(
    "loads the real 16-part %s pack and lands the bowl in −Z",
    async (presetId) => {
      const pack = packFor(presetId);
      const fetchImpl: typeof fetch = async (input) => {
        const url = String(input);
        const relative = url.replace(/^.*\/presets\//, "");
        const bytes = readFileSync(join(repoRoot, "public/presets", relative));
        return new Response(bytes, { status: 200 });
      };
      const group = await loadPresetStlGroup(pack, fetchImpl, "/");
      expect(group.rotation.x).toBe(Math.PI);
      expect(group.children).toHaveLength(16);
      const bounds = stlGroupBounds(group);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThan(450);
      expect(bounds.min.z).toBeLessThan(-100);
      expect(bounds.max.z).toBeGreaterThan(-1);
      const bowl = group.getObjectByName("BowlBottom");
      expect(bowl).toBeInstanceOf(THREE.Mesh);
      const cached = await loadPresetStlGroup(pack, fetchImpl, "/");
      expect(cached).toBe(group);
    },
  );
});
