import { describe, expect, it } from "vitest";
import {
  bowlDepthMm,
  buildLuteBodyMesh,
  luteRibCount,
  type LuteBodyMesh,
  type Point3D,
} from "./body3d";
import { sampleOutline } from "./outline";
import { computeParams } from "./params";
import { PRESETS, resolvePreset } from "./presets";

const PRESET_NAMES = PRESETS.map((preset) => preset.name);

function meshFor(
  name: string,
  extra: { centrelineSplit?: boolean } = {},
): {
  params: ReturnType<typeof computeParams>;
  mesh: LuteBodyMesh;
} {
  const params = computeParams(resolvePreset(name).overrides);
  const outline = sampleOutline(params.body_length, params.body_width, 96);
  const mesh = buildLuteBodyMesh({
    params,
    outline,
    centrelineSplit: extra.centrelineSplit,
  });
  return { params, mesh };
}

function allPoints(mesh: LuteBodyMesh): Point3D[] {
  const points: Point3D[] = [];
  for (const face of mesh.faces) {
    points.push(...face.vertices);
  }
  for (const rib of mesh.ribs) {
    points.push(...rib.points);
  }
  points.push(...mesh.outline.points, ...mesh.rose.points, ...mesh.bridge.points);
  return points;
}

function isFinitePoint(p: Point3D): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

describe("lute body 3D mesh", () => {
  it.each(PRESET_NAMES)("%s produces finite 3D coordinates", (name) => {
    const { mesh } = meshFor(name);
    expect(mesh.faces.length).toBeGreaterThan(20);
    expect(allPoints(mesh).every(isFinitePoint)).toBe(true);
    expect(mesh.faces.every((face) => isFinitePoint(face.normal))).toBe(true);
  });

  it.each(PRESET_NAMES)(
    "%s body bounds match length, width, and bowl depth",
    (name) => {
      const { params, mesh } = meshFor(name);
      expect(mesh.bodyBounds.min.x).toBeCloseTo(0, 5);
      expect(mesh.bodyBounds.max.x).toBeCloseTo(params.body_length, 5);
      expect(mesh.bodyBounds.size.x).toBeCloseTo(params.body_length, 5);
      expect(mesh.bodyBounds.size.y).toBeCloseTo(params.body_width, 0);
      expect(mesh.bodyBounds.size.z).toBeCloseTo(bowlDepthMm(params), 5);
      expect(mesh.bowlDepthMm).toBeCloseTo(params.body_width / 2, 10);
      expect(mesh.bodyBounds.min.z).toBeCloseTo(-bowlDepthMm(params), 5);
      expect(mesh.bodyBounds.max.z).toBeCloseTo(0, 5);
    },
  );

  it.each(PRESET_NAMES)("%s rib count matches courses", (name) => {
    const { params, mesh } = meshFor(name);
    expect(mesh.ribCount).toBe(luteRibCount(params));
    expect(mesh.ribCount).toBe(2 * Math.trunc(params.courses) - 3);
    expect(mesh.ribs).toHaveLength(mesh.ribCount + 1);
    const bowlRibs = new Set(
      mesh.faces
        .filter((face) => face.part === "bowl" && face.ribIndex !== undefined)
        .map((face) => face.ribIndex),
    );
    expect(bowlRibs.size).toBe(mesh.ribCount);
  });

  it.each(PRESET_NAMES)("%s is left/right symmetric about Y", (name) => {
    const { mesh } = meshFor(name);
    const bodyPoints = [
      ...mesh.outline.points,
      ...mesh.ribs.flatMap((rib) => rib.points),
      ...mesh.faces
        .filter(
          (face) =>
            face.part === "soundboard" ||
            face.part === "bowl" ||
            face.part === "neck" ||
            face.part === "pegbox" ||
            face.part === "rose",
        )
        .flatMap((face) => face.vertices),
    ];
    for (const p of bodyPoints) {
      const match = bodyPoints.some(
        (q) =>
          Math.abs(q.x - p.x) < 1e-6 &&
          Math.abs(q.y + p.y) < 1e-6 &&
          Math.abs(q.z - p.z) < 1e-6,
      );
      expect(match).toBe(true);
    }
    expect(mesh.bodyBounds.min.y).toBeCloseTo(-mesh.bodyBounds.max.y, 5);
  });

  it("lofts the soundboard on the B-spline outline at z = 0", () => {
    const { params, mesh } = meshFor("R7");
    const outline = sampleOutline(params.body_length, params.body_width, 96);
    expect(mesh.outline.points.length).toBeGreaterThan(outline.length - 2);
    for (const src of outline) {
      const match = mesh.outline.points.some(
        (dst) =>
          Math.abs(dst.x - src.x) < 1e-9 &&
          Math.abs(Math.abs(dst.y) - Math.abs(src.y)) < 1e-9 &&
          dst.z === 0,
      );
      expect(match).toBe(true);
    }
    for (const dst of mesh.outline.points) {
      expect(dst.z).toBe(0);
    }
  });

  it("extends the neck and pegbox along the body axis", () => {
    const { params, mesh } = meshFor("R7");
    expect(mesh.bounds.max.x).toBeCloseTo(params.pegbox_front_x, 5);
    expect(mesh.bounds.max.x).toBeGreaterThan(params.body_length);
    expect(mesh.faces.some((face) => face.part === "neck")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "pegbox")).toBe(true);
    const pegboxZs = mesh.faces
      .filter((face) => face.part === "pegbox")
      .flatMap((face) => face.vertices.map((vertex) => vertex.z));
    expect(Math.max(...pegboxZs)).toBeCloseTo(
      params.neck_base_z + params.neck_height_end,
      5,
    );
    expect(mesh.faces.some((face) => face.part === "rose")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "bridge")).toBe(true);
  });

  it("adds a centreline split plane only when the split warning is active", () => {
    const plain = meshFor("R7");
    expect(plain.mesh.splitPlane).toHaveLength(0);
    const split = meshFor("R7", { centrelineSplit: true });
    expect(split.mesh.splitPlane.length).toBeGreaterThan(0);
    expect(split.mesh.splitPlane.every((face) => face.part === "split")).toBe(true);
    for (const face of split.mesh.splitPlane) {
      for (const vertex of face.vertices) {
        expect(vertex.y).toBeCloseTo(0, 10);
      }
    }
  });

  it("samples the outline itself when the evaluation omits it", () => {
    const params = computeParams();
    const mesh = buildLuteBodyMesh({ params });
    expect(mesh.outline.points.length).toBeGreaterThan(10);
    expect(mesh.bodyBounds.size.x).toBeCloseTo(params.body_length, 5);
  });
});
