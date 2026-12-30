import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { strFromU8, unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FREECAD_TO_WORKSHOP_ROTATION_X,
  assemblePresetStlGroup,
  clearPresetStlCache,
  loadPresetStlGroup,
  materialForPartTag,
  materialForPresetPart,
  parseStlGeometry,
  presetPackKey,
  stlGroupBounds,
} from "./body3d-stl";
import { parsePresetMeshManifest, type PresetMeshPack } from "./preset-stl";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const manifest = parsePresetMeshManifest(
  JSON.parse(readFileSync(join(repoRoot, "public/presets/manifest.json"), "utf8")),
);

const allPacks = Object.values(manifest.presets).flat();

function r7Pack(): PresetMeshPack {
  const pack = manifest.presets.r7?.[0];
  if (pack === undefined) {
    throw new Error("missing r7 pack");
  }
  return pack;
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

  it("matches on-disk STL and zip sizes for every pack", () => {
    for (const pack of allPacks) {
      const zipPath = join(repoRoot, "public/presets", pack.zipFile);
      expect(statSync(zipPath).size).toBe(pack.zipSizeBytes);
      for (const part of pack.parts) {
        const partPath = join(repoRoot, "public/presets", part.file);
        expect(statSync(partPath).size).toBe(part.sizeBytes);
      }
    }
  });

  it("zips the same bytes it serves, plus a note on source and status", () => {
    for (const pack of allPacks) {
      const files = unzipSync(
        readFileSync(join(repoRoot, "public/presets", pack.zipFile)),
      );
      expect(Object.keys(files)).toHaveLength(pack.parts.length + 1);
      const readme = strFromU8(files["README.txt"] ?? new Uint8Array());
      expect(readme).toContain(pack.source);
      expect(readme).toContain(pack.status);
      expect(readme).toContain("CERN-OHL-S-2.0");
      for (const part of pack.parts) {
        const served = readFileSync(join(repoRoot, "public/presets", part.file));
        const zipped = files[part.file.split("/").pop() ?? ""];
        expect(zipped !== undefined && served.equals(zipped), part.file).toBe(true);
      }
    }
  });

  it.each(allPacks.map((pack) => [presetPackKey(pack), pack] as const))(
    "loads the real %s pack, with the bowl in −Z",
    async (_key, pack) => {
      const fetchImpl = vi.fn<typeof fetch>(async (input) => {
        const relative = String(input).replace(/^.*\/presets\//, "");
        const bytes = readFileSync(join(repoRoot, "public/presets", relative));
        return new Response(bytes, { status: 200 });
      });
      const group = await loadPresetStlGroup(pack, fetchImpl, "/");
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(group.rotation.x).toBe(Math.PI);
      expect(group.children.map((child) => child.name)).toEqual(
        pack.parts.map((part) => part.id),
      );
      const bounds = stlGroupBounds(group);
      expect(bounds.max.x - bounds.min.x).toBeGreaterThan(450);
      expect(bounds.min.z).toBeLessThan(-100);
      expect(bounds.max.z).toBeGreaterThan(-1);
      const cached = await loadPresetStlGroup(pack, fetchImpl, "/");
      expect(cached).toBe(group);
    },
  );
});
