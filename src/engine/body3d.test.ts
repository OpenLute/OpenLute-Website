import { describe, expect, it } from "vitest";
import {
  bowlDepthMm,
  buildLuteBodyMesh,
  luteRibCount,
  pegboxBendRad,
  type LuteBodyMesh,
  type Point3D,
  type ShadedFace,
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
  const outline = sampleOutline(
    params.body_length,
    params.body_width,
    96,
    params.body_end_widen,
  );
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
  for (const line of mesh.details) {
    points.push(...line.points);
  }
  return points;
}

function faceCentroid(face: ShadedFace): Point3D {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const vertex of face.vertices) {
    x += vertex.x;
    y += vertex.y;
    z += vertex.z;
  }
  const n = Math.max(face.vertices.length, 1);
  return { x: x / n, y: y / n, z: z / n };
}

function dot(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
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
      expect(mesh.bodyBounds.max.x).toBeCloseTo(
        params.body_length + params.bowl_tip_run,
        5,
      );
      expect(mesh.bodyBounds.size.x).toBeCloseTo(
        params.body_length + params.bowl_tip_run,
        5,
      );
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
    const outline = sampleOutline(
      params.body_length,
      params.body_width,
      96,
      params.body_end_widen,
    );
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

  it("keeps the soundboard deck at z = 0 and the vaulted bowl in −Z", () => {
    const { params, mesh } = meshFor("R7");
    for (const face of mesh.faces.filter((item) => item.part === "soundboard")) {
      for (const vertex of face.vertices) {
        expect(vertex.z).toBeCloseTo(0, 10);
      }
      expect(face.normal.z).toBeGreaterThan(0.9);
    }
    const bowlZs = mesh.faces
      .filter((face) => face.part === "bowl")
      .flatMap((face) => face.vertices.map((vertex) => vertex.z));
    expect(Math.min(...bowlZs)).toBeCloseTo(-bowlDepthMm(params), 5);
    expect(Math.max(...bowlZs)).toBeLessThanOrEqual(1e-9);
    expect(mesh.bridge.points.every((point) => point.z > 0)).toBe(true);
    expect(mesh.rose.points.every((point) => point.z > 0)).toBe(true);
  });

  it("places the neck top on the soundboard and the neck back in −Z", () => {
    const { params, mesh } = meshFor("R7");
    const neckVerts = mesh.faces
      .filter((face) => face.part === "neck")
      .flatMap((face) => face.vertices);
    expect(neckVerts.length).toBeGreaterThan(10);
    expect(Math.max(...neckVerts.map((vertex) => vertex.z))).toBeCloseTo(0, 5);
    expect(Math.min(...neckVerts.map((vertex) => vertex.z))).toBeCloseTo(
      -params.neck_height_heel,
      4,
    );
    const heel = neckVerts.filter(
      (vertex) => Math.abs(vertex.x - params.neck_heel_x) < 1e-6,
    );
    const nut = neckVerts.filter(
      (vertex) => Math.abs(vertex.x - params.nut_front_x) < 1e-6,
    );
    expect(Math.min(...heel.map((vertex) => vertex.z))).toBeCloseTo(
      -params.neck_height_heel,
      4,
    );
    expect(Math.min(...nut.map((vertex) => vertex.z))).toBeCloseTo(
      -params.neck_height_end,
      4,
    );
    expect(mesh.faces.some((face) => face.part === "fretboard")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "nut")).toBe(true);
    expect(mesh.details.some((line) => line.part === "string")).toBe(true);
  });

  it("bends a full-length pegbox 90° straight down from the nut toward −Z", () => {
    const { params, mesh } = meshFor("R7");
    expect(pegboxBendRad()).toBeCloseTo(Math.PI / 2, 12);
    expect(mesh.faces.some((face) => face.part === "pegbox")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "peg")).toBe(true);
    const cheek = mesh.details.find((line) => line.part === "pegbox");
    expect(cheek).toBeDefined();
    const root = cheek?.points[0];
    const tip = cheek?.points[cheek.points.length - 1];
    expect(root).toBeDefined();
    expect(tip).toBeDefined();
    if (root === undefined || tip === undefined) {
      return;
    }
    expect(root.x).toBeCloseTo(params.pegbox_front_x, 5);
    expect(root.z).toBeCloseTo(-params.tongue_top_z, 5);
    const dirX = tip.x - root.x;
    const dirZ = tip.z - root.z;
    const along = Math.hypot(dirX, dirZ);
    expect(along).toBeCloseTo(params.pegbox_length, 4);
    expect(tip.x).toBeCloseTo(root.x, 6);
    expect(tip.z).toBeCloseTo(-params.tongue_top_z - params.pegbox_length, 4);
    const angleFromNeck = Math.atan2(-dirZ, dirX);
    expect(angleFromNeck).toBeCloseTo(Math.PI / 2, 6);
    expect(angleFromNeck).toBeCloseTo(pegboxBendRad(), 6);
    const pegboxVerts = mesh.faces
      .filter((face) => face.part === "pegbox")
      .flatMap((face) => face.vertices);
    expect(Math.min(...pegboxVerts.map((vertex) => vertex.x))).toBeCloseTo(
      params.pegbox_back_x,
      5,
    );
    expect(Math.max(...pegboxVerts.map((vertex) => vertex.x))).toBeCloseTo(
      params.pegbox_front_x,
      5,
    );
    for (const point of cheek?.points ?? []) {
      expect(point.x).toBeCloseTo(params.pegbox_front_x, 6);
    }
    expect(mesh.bounds.min.z).toBeLessThan(-params.pegbox_length * 0.85);
    expect(mesh.details.some((line) => line.part === "peg")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "rose")).toBe(true);
    expect(mesh.faces.some((face) => face.part === "bridge")).toBe(true);
  });

  it.each(PRESET_NAMES)("%s bowl meets the neck flush at the body joint", (name) => {
    const { params, mesh } = meshFor(name);
    const jointBowl = mesh.faces
      .filter((face) => face.part === "bowl")
      .flatMap((face) => face.vertices)
      .filter((vertex) => Math.abs(vertex.x - params.body_length) < 1e-6);
    expect(jointBowl.length).toBeGreaterThan(4);
    expect(Math.min(...jointBowl.map((vertex) => vertex.z))).toBeCloseTo(
      -params.neck_height_heel,
      5,
    );
    const bowlHalf = Math.max(...jointBowl.map((vertex) => Math.abs(vertex.y)));
    const jointNeck = mesh.faces
      .filter((face) => face.part === "neck")
      .flatMap((face) => face.vertices)
      .filter((vertex) => Math.abs(vertex.x - params.body_length) < 1e-6);
    expect(jointNeck.length).toBeGreaterThan(4);
    const neckHalf = Math.max(...jointNeck.map((vertex) => Math.abs(vertex.y)));
    expect(bowlHalf).toBeCloseTo(neckHalf, 5);
    expect(Math.min(...jointNeck.map((vertex) => vertex.z))).toBeCloseTo(
      -params.neck_height_heel,
      5,
    );
    const tipBowl = mesh.faces
      .filter((face) => face.part === "bowl")
      .flatMap((face) => face.vertices)
      .filter(
        (vertex) =>
          Math.abs(vertex.x - (params.body_length + params.bowl_tip_run)) < 1e-6,
      );
    expect(tipBowl.length).toBeGreaterThan(0);
    const tipX = params.body_length + params.bowl_tip_run;
    const tipT =
      (tipX - params.body_length) / (params.nut_front_x - params.body_length);
    const tipNeckHeight =
      params.neck_height_heel +
      (params.neck_height_end - params.neck_height_heel) * tipT;
    expect(Math.min(...tipBowl.map((vertex) => vertex.z))).toBeCloseTo(
      -tipNeckHeight,
      4,
    );
    const tipBowlHalf = Math.max(...tipBowl.map((vertex) => Math.abs(vertex.y)));
    const tipNeckHalf =
      params.neck_half_heel +
      ((params.neck_half_end - params.neck_half_heel) * (tipX - params.neck_heel_x)) /
        (params.neck_end_x - params.neck_heel_x);
    expect(tipBowlHalf).toBeCloseTo(tipNeckHalf, 4);
    expect(params.bowl_tip_r).toBeCloseTo(
      params.soundboard_half * 0.198354 + params.body_end_widen,
      8,
    );
  });

  it.each(PRESET_NAMES)("%s pegbox length follows courses", (name) => {
    const { params, mesh } = meshFor(name);
    const pegboxVerts = mesh.faces
      .filter((face) => face.part === "pegbox")
      .flatMap((face) => face.vertices);
    const tipZ = Math.min(...pegboxVerts.map((vertex) => vertex.z));
    expect(-tipZ).toBeGreaterThan(params.tongue_top_z + params.pegbox_length * 0.9);
    expect(mesh.details.filter((line) => line.part === "peg").length).toBe(
      (2 * Math.trunc(params.courses) - 1) * 2,
    );
  });

  it("orients bowl and soundboard faces outward", () => {
    const { params, mesh } = meshFor("R7");
    const bowlInterior = {
      x: params.body_length / 2,
      y: 0,
      z: -bowlDepthMm(params) * 0.25,
    };
    for (const face of mesh.faces.filter((item) => item.part === "bowl")) {
      const outward = {
        x: faceCentroid(face).x - bowlInterior.x,
        y: faceCentroid(face).y - bowlInterior.y,
        z: faceCentroid(face).z - bowlInterior.z,
      };
      expect(dot(face.normal, outward)).toBeGreaterThan(0);
    }
    for (const face of mesh.faces.filter((item) => item.part === "soundboard")) {
      expect(face.normal.z).toBeGreaterThan(0);
    }
    for (const face of mesh.faces.filter((item) => item.part === "neck")) {
      expect(face.normal.x ** 2 + face.normal.y ** 2 + face.normal.z ** 2).toBeCloseTo(
        1,
        5,
      );
    }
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
    expect(mesh.bodyBounds.size.x).toBeCloseTo(
      params.body_length + params.bowl_tip_run,
      5,
    );
  });
});
