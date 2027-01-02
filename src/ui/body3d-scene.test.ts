import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildLuteBodyMesh } from "../engine/body3d";
import { sampleOutline } from "../engine/outline";
import { computeParams } from "../engine/params";
import { resolvePreset } from "../engine/presets";
import {
  buildGhostThreeGroup,
  buildLuteThreeGroup,
  disposeObject3D,
} from "./body3d-scene";

function meshFor(name: string, centrelineSplit = false) {
  const params = computeParams(resolvePreset(name).overrides);
  const outline = sampleOutline(
    params.body_length,
    params.body_width,
    96,
    params.body_end_widen,
  );
  return buildLuteBodyMesh({ params, outline, centrelineSplit });
}

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      found.push(object);
    }
  });
  return found;
}

function lines(root: THREE.Object3D): Array<THREE.Line | THREE.LineSegments> {
  const found: Array<THREE.Line | THREE.LineSegments> = [];
  root.traverse((object) => {
    if (object instanceof THREE.Line || object instanceof THREE.LineSegments) {
      found.push(object);
    }
  });
  return found;
}

function vertexCount(geometry: THREE.BufferGeometry): number {
  return geometry.getAttribute("position")?.count ?? 0;
}

function indexCount(geometry: THREE.BufferGeometry): number {
  return geometry.getIndex()?.count ?? 0;
}

describe("Three.js lute scene adapter", () => {
  it("builds grouped BufferGeometry for every major lute part", () => {
    const mesh = meshFor("R7");
    const group = buildLuteThreeGroup(mesh);
    expect(group).toBeInstanceOf(THREE.Group);
    expect(group.name).toBe("lute-body");
    expect(group.userData.ribCount).toBe(mesh.ribCount);

    const parts = new Set(meshes(group).map((entry) => entry.userData.part));
    expect(parts.has("soundboard")).toBe(true);
    expect(parts.has("bowl")).toBe(true);
    expect(parts.has("neck")).toBe(true);
    expect(parts.has("pegbox")).toBe(true);
    expect(parts.has("fretboard")).toBe(true);
    expect(parts.has("nut")).toBe(true);
    expect(parts.has("peg")).toBe(true);
    expect(parts.has("rose")).toBe(true);
    expect(parts.has("bridge")).toBe(true);

    for (const entry of meshes(group)) {
      expect(vertexCount(entry.geometry)).toBeGreaterThan(2);
      expect(indexCount(entry.geometry)).toBeGreaterThan(2);
      expect(indexCount(entry.geometry) % 3).toBe(0);
      expect(entry.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    }

    const lineNames = new Set(lines(group).map((entry) => entry.name));
    expect(lineNames.has("outline")).toBe(true);
    expect(lineNames.has("ribs")).toBe(true);
    expect(lineNames.has("rose")).toBe(true);
    expect(lineNames.has("bridge")).toBe(true);
    expect(lineNames.has("detail:string")).toBe(true);
    expect(lineNames.has("detail:peg")).toBe(true);
  });

  it("triangulates the soundboard outline into a deck with +Z normals", () => {
    const mesh = meshFor("R7");
    const group = buildLuteThreeGroup(mesh);
    const deck = meshes(group).find((entry) => entry.userData.part === "soundboard");
    expect(deck).toBeDefined();
    if (deck === undefined) {
      return;
    }
    const contour = mesh.outline.points;
    expect(vertexCount(deck.geometry)).toBe(contour.length);
    expect(indexCount(deck.geometry)).toBe((contour.length - 2) * 3);
    const normals = deck.geometry.getAttribute("normal");
    expect(normals).toBeDefined();
    if (normals === undefined) {
      return;
    }
    for (let i = 0; i < normals.count; i += 1) {
      expect(normals.getZ(i)).toBeGreaterThan(0.9);
    }
  });

  it("alternates walnut and maple bowl stave materials by rib parity", () => {
    const mesh = meshFor("R7");
    const group = buildLuteThreeGroup(mesh);
    const even = meshes(group).find((entry) => entry.name === "bowl:0");
    const odd = meshes(group).find((entry) => entry.name === "bowl:1");
    expect(even).toBeDefined();
    expect(odd).toBeDefined();
    if (even === undefined || odd === undefined) {
      return;
    }
    const evenMat = even.material as THREE.MeshStandardMaterial;
    const oddMat = odd.material as THREE.MeshStandardMaterial;
    expect(evenMat.color.getHex()).not.toBe(oddMat.color.getHex());
    expect(evenMat.roughness).toBeCloseTo(0.58, 5);
    expect(oddMat.roughness).toBeCloseTo(0.58, 5);
    expect(vertexCount(even.geometry)).toBeGreaterThan(20);
    expect(vertexCount(odd.geometry)).toBeGreaterThan(20);
  });

  it("uses the specified workshop roughness and split-plane transparency", () => {
    const mesh = meshFor("R7", true);
    const group = buildLuteThreeGroup(mesh);
    const byPart = new Map(
      meshes(group).map((entry) => [String(entry.userData.part), entry]),
    );
    const soundboard = byPart.get("soundboard")?.material as THREE.MeshStandardMaterial;
    const neck = byPart.get("neck")?.material as THREE.MeshStandardMaterial;
    const fretboard = byPart.get("fretboard")?.material as THREE.MeshStandardMaterial;
    const nut = byPart.get("nut")?.material as THREE.MeshStandardMaterial;
    const peg = byPart.get("peg")?.material as THREE.MeshStandardMaterial;
    const split = meshes(group).find((entry) => entry.userData.part === "split");
    expect(soundboard.roughness).toBeCloseTo(0.68, 5);
    expect(neck.roughness).toBeCloseTo(0.62, 5);
    expect(fretboard.roughness).toBeCloseTo(0.52, 5);
    expect(nut.roughness).toBeCloseTo(0.42, 5);
    expect(peg.roughness).toBeCloseTo(0.48, 5);
    expect(split).toBeDefined();
    if (split === undefined) {
      return;
    }
    const splitMat = split.material as THREE.MeshStandardMaterial;
    expect(splitMat.transparent).toBe(true);
    expect(splitMat.opacity).toBeCloseTo(0.28, 5);
    expect(splitMat.side).toBe(THREE.DoubleSide);
    expect(splitMat.depthWrite).toBe(false);
  });

  it("builds a dashed ghost overlay in the same Z-up frame", () => {
    const current = meshFor("R7");
    const baseline = meshFor("R8");
    const ghost = buildGhostThreeGroup(baseline);
    expect(ghost.name).toBe("lute-ghost");
    const ghostLines = lines(ghost);
    expect(ghostLines.length).toBeGreaterThan(baseline.ribs.length);
    for (const line of ghostLines) {
      expect(line.material).toBeInstanceOf(THREE.LineDashedMaterial);
      const material = line.material as THREE.LineDashedMaterial;
      expect(material.transparent).toBe(true);
      expect(vertexCount(line.geometry)).toBeGreaterThan(1);
    }
    const outline = ghostLines.find((entry) => entry.name === "ghost:soundboard");
    expect(outline).toBeDefined();
    if (outline === undefined) {
      return;
    }
    outline.geometry.computeBoundingBox();
    const box = outline.geometry.boundingBox;
    expect(box).not.toBeNull();
    expect(box?.max.z ?? 0).toBeGreaterThan(0);
    const ghostSpanX = (box?.max.x ?? 0) - (box?.min.x ?? 0);
    expect(ghostSpanX).toBeGreaterThan(baseline.bodyBounds.size.x * 0.9);
    expect(ghostSpanX).toBeGreaterThan(current.bodyBounds.size.x * 0.9);
  });

  it("disposes every geometry and material on the group", () => {
    const group = buildLuteThreeGroup(meshFor("R7"));
    const ghost = buildGhostThreeGroup(meshFor("R8"));
    let disposed = 0;
    const watch = (root: THREE.Object3D) => {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry !== undefined) {
          mesh.geometry.addEventListener("dispose", () => {
            disposed += 1;
          });
        }
        const material = mesh.material;
        if (material !== undefined && !Array.isArray(material)) {
          material.addEventListener("dispose", () => {
            disposed += 1;
          });
        }
      });
    };
    watch(group);
    watch(ghost);
    const expected =
      meshes(group).length * 2 + lines(group).length * 2 + lines(ghost).length * 2;
    disposeObject3D(group);
    disposeObject3D(ghost);
    expect(disposed).toBe(expected);
  });
});
