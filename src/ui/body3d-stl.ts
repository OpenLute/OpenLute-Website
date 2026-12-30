/**
 * Load a baked OpenLute STL pack into a Three.js group.
 *
 * Upstream STLs are millimetres, X tail→nut, Y centreline, Z = 0 on the
 * soundboard, playing side facing −Z (bowl / neck / pegbox in +Z). The
 * workshop viewer is the opposite handedness in Z, so the assembled group
 * is rotated by π about X: (x, y, z) → (x, −y, −z).
 */
import * as THREE from "three";
import { unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import type { BodyPartTag } from "../engine";
import { disposeObject3D } from "./body3d-scene";
import {
  presetAssetUrl,
  viteBaseUrl,
  type PresetMeshPack,
  type PresetPartAsset,
} from "./preset-stl";

/** Maps FreeCAD playing-side −Z onto the workshop playing-side +Z frame. */
export const FREECAD_TO_WORKSHOP_ROTATION_X = Math.PI;

const groupCache = new Map<string, Promise<THREE.Group>>();

function colorMaterial(
  color: number,
  roughness: number,
  extras: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.04,
    flatShading: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    ...extras,
  });
}

/**
 * Warm workshop MeshStandardMaterials matching `body3d-scene.ts`.
 * Bowl halves use walnut; braces reuse the spruce soundboard finish.
 */
export function materialForPartTag(part: BodyPartTag): THREE.MeshStandardMaterial {
  switch (part) {
    case "soundboard":
      return colorMaterial(0xd2ae78, 0.68, { side: THREE.DoubleSide });
    case "bowl":
    case "rib":
      return colorMaterial(0x6b3f24, 0.58);
    case "neck":
    case "pegbox":
      return colorMaterial(0x8a5530, 0.62);
    case "fretboard":
      return colorMaterial(0x2c1c14, 0.52, { side: THREE.DoubleSide });
    case "bridge":
      return colorMaterial(0x3a2418, 0.52, { side: THREE.DoubleSide });
    case "nut":
      return colorMaterial(0xefe4cc, 0.42);
    case "peg":
      return colorMaterial(0x3b2818, 0.48);
    case "rose":
      return colorMaterial(0xb07a28, 0.46, { side: THREE.DoubleSide });
    case "split":
      return colorMaterial(0xe08a6d, 0.45, {
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    default:
      return colorMaterial(0xa56b32, 0.6);
  }
}

export function materialForPresetPart(
  part: PresetPartAsset,
): THREE.MeshStandardMaterial {
  return materialForPartTag(part.partTag);
}

export function parseStlGeometry(data: ArrayBuffer | string): THREE.BufferGeometry {
  const geometry = new STLLoader().parse(data);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function presetPackKey(pack: PresetMeshPack): string {
  return `${pack.presetId}/${pack.layoutId}`;
}

export interface LoadedStlPart {
  readonly asset: PresetPartAsset;
  readonly geometry: THREE.BufferGeometry;
}

/**
 * Assemble parsed part geometries into one workshop-frame group.
 * Does not fetch; used by the loader and by unit tests.
 */
export function assemblePresetStlGroup(
  pack: PresetMeshPack,
  parts: readonly LoadedStlPart[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = `cad-stl:${pack.presetId}`;
  group.userData.kind = "cad-stl";
  group.userData.presetId = pack.presetId;
  group.userData.partCount = parts.length;
  group.rotation.x = FREECAD_TO_WORKSHOP_ROTATION_X;

  for (const part of parts) {
    const mesh = new THREE.Mesh(part.geometry, materialForPresetPart(part.asset));
    mesh.name = part.asset.id;
    mesh.userData.part = part.asset.partTag;
    mesh.userData.partId = part.asset.id;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
  }

  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  group.userData.bounds = bounds;
  return group;
}

export function stlGroupBounds(group: THREE.Object3D): THREE.Box3 {
  group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(group);
}

/**
 * The viewer reads the same zip that the page offers for download: the raw
 * STLs of one pack are about 14 MB, and the zip is about a third of that.
 */
async function loadPackUncached(
  pack: PresetMeshPack,
  fetchImpl: typeof fetch,
  baseUrl: string,
): Promise<THREE.Group> {
  const response = await fetchImpl(presetAssetUrl(pack.zipFile, baseUrl));
  if (!response.ok) {
    throw new Error(`failed to load ${pack.zipFile} (${response.status})`);
  }
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const loaded = pack.parts.map((asset): LoadedStlPart => {
    const bytes = files[asset.file.split("/").pop() ?? ""];
    if (bytes === undefined) {
      throw new Error(`${pack.zipFile} has no ${asset.file}`);
    }
    return { asset, geometry: parseStlGeometry(bytes.slice().buffer) };
  });
  return assemblePresetStlGroup(pack, loaded);
}

export function loadPresetStlGroup(
  pack: PresetMeshPack,
  fetchImpl: typeof fetch = fetch,
  baseUrl: string = viteBaseUrl(),
): Promise<THREE.Group> {
  const cacheKey = presetPackKey(pack);
  const cached = groupCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const pending = loadPackUncached(pack, fetchImpl, baseUrl).catch((error) => {
    groupCache.delete(cacheKey);
    throw error;
  });
  groupCache.set(cacheKey, pending);
  return pending;
}

export function disposeStlGroup(group: THREE.Group): void {
  disposeObject3D(group);
}

export function clearPresetStlCache(): void {
  for (const pending of groupCache.values()) {
    void pending.then(
      (group) => {
        disposeStlGroup(group);
      },
      () => undefined,
    );
  }
  groupCache.clear();
}
