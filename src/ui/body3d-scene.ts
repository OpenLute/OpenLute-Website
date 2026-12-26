/**
 * Three.js scene adapter for the pure `LuteBodyMesh`.
 *
 * Workshop coordinates stay right-handed Z-up. A future FreeCAD STL/GLB loader
 * can parent its `THREE.Group` beside `buildLuteThreeGroup` with no viewer
 * rewrite: both groups share the same scene graph, lighting, and disposal.
 */
import * as THREE from "three";
import type {
  BodyPartTag,
  LuteBodyMesh,
  Point3D,
  Polyline3D,
  ShadedFace,
} from "../engine";

const LINE_LIFT_MM = 0.18;

const LINE_COLOR: Record<BodyPartTag, number> = {
  soundboard: 0xf0d7b0,
  bowl: 0xe6c79a,
  rib: 0xf0d7b0,
  neck: 0xe6c79a,
  fretboard: 0xf0d7b0,
  nut: 0xf3e6c8,
  pegbox: 0xe6c79a,
  peg: 0xd7b48a,
  string: 0xece2c4,
  rose: 0xf0c98a,
  bridge: 0xe8c99a,
  split: 0xe08a6d,
};

interface MeshBucket {
  readonly key: string;
  readonly part: BodyPartTag;
  readonly positions: number[];
  readonly normals: number[];
  readonly indices: number[];
}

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

function materialsForPart(
  part: BodyPartTag,
  ribParity: 0 | 1 | undefined,
): THREE.MeshStandardMaterial {
  if (part === "bowl") {
    return ribParity === 1
      ? colorMaterial(0xc4a574, 0.58)
      : colorMaterial(0x6b3f24, 0.58);
  }
  switch (part) {
    case "soundboard":
      return colorMaterial(0xd2ae78, 0.68, { side: THREE.DoubleSide });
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

function bucketKey(face: ShadedFace): string {
  if (face.part === "bowl" && face.ribIndex !== undefined) {
    return `bowl:${face.ribIndex % 2}`;
  }
  return face.part;
}

function ensureBucket(buckets: Map<string, MeshBucket>, face: ShadedFace): MeshBucket {
  const key = bucketKey(face);
  const existing = buckets.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const created: MeshBucket = {
    key,
    part: face.part,
    positions: [],
    normals: [],
    indices: [],
  };
  buckets.set(key, created);
  return created;
}

function pushVertex(bucket: MeshBucket, point: Point3D, normal: Point3D): number {
  const index = bucket.positions.length / 3;
  bucket.positions.push(point.x, point.y, point.z);
  bucket.normals.push(normal.x, normal.y, normal.z);
  return index;
}

function faceBasis(normal: Point3D): { u: Point3D; v: Point3D } {
  const helper = Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const ux = helper.y * normal.z - helper.z * normal.y;
  const uy = helper.z * normal.x - helper.x * normal.z;
  const uz = helper.x * normal.y - helper.y * normal.x;
  const ulen = Math.hypot(ux, uy, uz) || 1;
  const u = { x: ux / ulen, y: uy / ulen, z: uz / ulen };
  const vx = normal.y * u.z - normal.z * u.y;
  const vy = normal.z * u.x - normal.x * u.z;
  const vz = normal.x * u.y - normal.y * u.x;
  return { u, v: { x: vx, y: vy, z: vz } };
}

function triangulateFace(face: ShadedFace): number[][] {
  const verts = face.vertices;
  if (verts.length < 3) {
    return [];
  }
  if (verts.length === 3) {
    return [[0, 1, 2]];
  }
  if (verts.length === 4) {
    return [
      [0, 1, 2],
      [0, 2, 3],
    ];
  }
  const { u, v } = faceBasis(face.normal);
  const contour = verts.map(
    (point) =>
      new THREE.Vector2(
        point.x * u.x + point.y * u.y + point.z * u.z,
        point.x * v.x + point.y * v.y + point.z * v.z,
      ),
  );
  return THREE.ShapeUtils.triangulateShape(contour, []);
}

function appendFace(bucket: MeshBucket, face: ShadedFace): void {
  const triangles = triangulateFace(face);
  if (triangles.length === 0) {
    return;
  }
  const base = bucket.positions.length / 3;
  for (const vertex of face.vertices) {
    pushVertex(bucket, vertex, face.normal);
  }
  for (const tri of triangles) {
    const a = tri[0];
    const b = tri[1];
    const c = tri[2];
    if (a === undefined || b === undefined || c === undefined) {
      continue;
    }
    bucket.indices.push(base + a, base + b, base + c);
  }
}

function outlineContour(points: readonly Point3D[]): Point3D[] {
  const contour: Point3D[] = [];
  for (const point of points) {
    const prev = contour[contour.length - 1];
    if (
      prev !== undefined &&
      Math.hypot(prev.x - point.x, prev.y - point.y, prev.z - point.z) < 1e-9
    ) {
      continue;
    }
    contour.push(point);
  }
  const first = contour[0];
  const last = contour[contour.length - 1];
  if (
    first !== undefined &&
    last !== undefined &&
    contour.length > 2 &&
    Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) < 1e-9
  ) {
    contour.pop();
  }
  return contour;
}

function appendPlanarRing(
  bucket: MeshBucket,
  outerPoints: readonly Point3D[],
  innerPoints: readonly Point3D[] | undefined,
  z: number,
): void {
  const outer = outlineContour(outerPoints);
  if (outer.length < 3) {
    return;
  }
  const outerXy = outer.map((point) => new THREE.Vector2(point.x, point.y));
  if (THREE.ShapeUtils.isClockWise(outerXy)) {
    outer.reverse();
    outerXy.reverse();
  }
  const holes: THREE.Vector2[][] = [];
  const inner = innerPoints === undefined ? [] : outlineContour(innerPoints);
  if (inner.length >= 3) {
    const innerXy = inner.map((point) => new THREE.Vector2(point.x, point.y));
    if (!THREE.ShapeUtils.isClockWise(innerXy)) {
      inner.reverse();
      innerXy.reverse();
    }
    holes.push(innerXy);
  }
  const triangles = THREE.ShapeUtils.triangulateShape(outerXy, holes);
  const ring = inner.length >= 3 ? [...outer, ...inner] : outer;
  const normal = { x: 0, y: 0, z: 1 };
  const base = bucket.positions.length / 3;
  for (const point of ring) {
    pushVertex(bucket, { x: point.x, y: point.y, z }, normal);
  }
  for (const tri of triangles) {
    const a = tri[0];
    const b = tri[1];
    const c = tri[2];
    if (a === undefined || b === undefined || c === undefined) {
      continue;
    }
    bucket.indices.push(base + a, base + b, base + c);
  }
}

function appendClosedPrism(
  bucket: MeshBucket,
  topPoints: readonly Point3D[],
  thickness: number,
): void {
  const top = outlineContour(topPoints);
  if (top.length < 3) {
    return;
  }
  const zTop = top[0]?.z ?? 0;
  const zBot = zTop - thickness;
  const bottom = top.map((point) => ({ x: point.x, y: point.y, z: zBot }));
  const topFace: ShadedFace = {
    vertices: top,
    normal: { x: 0, y: 0, z: 1 },
    part: bucket.part,
  };
  const botFace: ShadedFace = {
    vertices: [...bottom].reverse(),
    normal: { x: 0, y: 0, z: -1 },
    part: bucket.part,
  };
  appendFace(bucket, topFace);
  appendFace(bucket, botFace);
  for (let i = 0; i < top.length; i += 1) {
    const a = top[i];
    const b = top[(i + 1) % top.length];
    const c = bottom[(i + 1) % bottom.length];
    const d = bottom[i];
    if (a === undefined || b === undefined || c === undefined || d === undefined) {
      continue;
    }
    const normal = {
      x: (b.y - a.y) * (zTop - zBot),
      y: (a.x - b.x) * (zTop - zBot),
      z: 0,
    };
    const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
    appendFace(bucket, {
      vertices: [a, b, c, d],
      normal: { x: normal.x / len, y: normal.y / len, z: 0 },
      part: bucket.part,
    });
  }
}

function appendSoundboardDeck(bucket: MeshBucket, outline: readonly Point3D[]): void {
  const contour = outlineContour(outline);
  if (contour.length < 3) {
    return;
  }
  const xy = contour.map((point) => new THREE.Vector2(point.x, point.y));
  if (THREE.ShapeUtils.isClockWise(xy)) {
    contour.reverse();
    xy.reverse();
  }
  const triangles = THREE.ShapeUtils.triangulateShape(xy, []);
  const normal = { x: 0, y: 0, z: 1 };
  const base = bucket.positions.length / 3;
  for (const point of contour) {
    pushVertex(bucket, point, normal);
  }
  for (const tri of triangles) {
    const a = tri[0];
    const b = tri[1];
    const c = tri[2];
    if (a === undefined || b === undefined || c === undefined) {
      continue;
    }
    bucket.indices.push(base + a, base + b, base + c);
  }
}

function geometryFromBucket(bucket: MeshBucket): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(bucket.positions, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(bucket.normals, 3));
  geometry.setIndex(bucket.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function lineMaterial(
  color: number,
  extras: THREE.LineBasicMaterialParameters = {},
): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    ...extras,
  });
}

function lifted(point: Point3D, lift: Point3D): Point3D {
  return { x: point.x + lift.x, y: point.y + lift.y, z: point.z + lift.z };
}

function lineLift(part: BodyPartTag): Point3D {
  if (part === "soundboard" || part === "rose" || part === "bridge") {
    return { x: 0, y: 0, z: LINE_LIFT_MM };
  }
  if (part === "rib" || part === "bowl") {
    return { x: 0, y: 0, z: -LINE_LIFT_MM * 0.35 };
  }
  return { x: 0, y: 0, z: LINE_LIFT_MM * 0.4 };
}

function polylinePositions(line: Polyline3D, lift: Point3D): number[] {
  const positions: number[] = [];
  const points = line.points;
  if (points.length < 2) {
    return positions;
  }
  const last = line.closed === true ? points.length : points.length - 1;
  for (let i = 0; i < last; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a === undefined || b === undefined) {
      continue;
    }
    const pa = lifted(a, lift);
    const pb = lifted(b, lift);
    positions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
  }
  return positions;
}

function addLineSegments(
  group: THREE.Group,
  positions: number[],
  material: THREE.Material,
  name: string,
): void {
  if (positions.length < 6) {
    material.dispose();
    return;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(geometry, material);
  lines.name = name;
  lines.renderOrder = 2;
  group.add(lines);
}

function addMeshBucket(group: THREE.Group, bucket: MeshBucket): void {
  if (bucket.indices.length < 3) {
    return;
  }
  const ribParity =
    bucket.key === "bowl:0" ? 0 : bucket.key === "bowl:1" ? 1 : undefined;
  const mesh = new THREE.Mesh(
    geometryFromBucket(bucket),
    materialsForPart(bucket.part, ribParity),
  );
  mesh.name = bucket.key;
  mesh.userData.part = bucket.part;
  mesh.userData.ribParity = ribParity;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  if (bucket.part === "split") {
    mesh.renderOrder = 1;
  }
  group.add(mesh);
}

function addWorkshopLines(group: THREE.Group, mesh: LuteBodyMesh): void {
  addLineSegments(
    group,
    polylinePositions({ ...mesh.outline, closed: true }, lineLift("soundboard")),
    lineMaterial(LINE_COLOR.soundboard),
    "outline",
  );
  const ribPositions: number[] = [];
  for (const rib of mesh.ribs) {
    ribPositions.push(...polylinePositions(rib, lineLift("rib")));
  }
  addLineSegments(group, ribPositions, lineMaterial(LINE_COLOR.rib), "ribs");
  addLineSegments(
    group,
    polylinePositions({ ...mesh.rose, closed: true }, lineLift("rose")),
    lineMaterial(LINE_COLOR.rose),
    "rose",
  );
  addLineSegments(
    group,
    polylinePositions({ ...mesh.bridge, closed: true }, lineLift("bridge")),
    lineMaterial(LINE_COLOR.bridge),
    "bridge",
  );

  const byPart = new Map<BodyPartTag, number[]>();
  for (const line of mesh.details) {
    const bucket = byPart.get(line.part) ?? [];
    bucket.push(...polylinePositions(line, lineLift(line.part)));
    byPart.set(line.part, bucket);
  }
  for (const [part, positions] of byPart) {
    addLineSegments(
      group,
      positions,
      lineMaterial(LINE_COLOR[part], {
        transparent: part === "string",
        opacity: part === "string" ? 0.94 : 1,
      }),
      `detail:${part}`,
    );
  }

  const splitPositions: number[] = [];
  for (const face of mesh.splitPlane) {
    splitPositions.push(
      ...polylinePositions(
        { points: face.vertices, part: "split", closed: true },
        { x: 0, y: 0, z: 0 },
      ),
    );
  }
  addLineSegments(
    group,
    splitPositions,
    lineMaterial(LINE_COLOR.split, { transparent: true, opacity: 0.9 }),
    "split",
  );
}

/**
 * Build a lit workshop group from a pure lute mesh.
 * Surfaces are grouped by `BodyPartTag`; bowl staves alternate walnut/maple.
 */
export function buildLuteThreeGroup(mesh: LuteBodyMesh): THREE.Group {
  const group = new THREE.Group();
  group.name = "lute-body";
  group.userData.kind = "lute-body";
  group.userData.ribCount = mesh.ribCount;
  group.userData.bowlDepthMm = mesh.bowlDepthMm;

  const buckets = new Map<string, MeshBucket>();
  const soundboard: MeshBucket = {
    key: "soundboard",
    part: "soundboard",
    positions: [],
    normals: [],
    indices: [],
  };
  appendSoundboardDeck(soundboard, mesh.outline.points);
  buckets.set("soundboard", soundboard);

  const roseInner = mesh.details.find((line) => line.part === "rose");
  const rose: MeshBucket = {
    key: "rose",
    part: "rose",
    positions: [],
    normals: [],
    indices: [],
  };
  appendPlanarRing(
    rose,
    mesh.rose.points,
    roseInner?.points,
    mesh.rose.points[0]?.z ?? 0.45,
  );
  buckets.set("rose", rose);

  const bridge: MeshBucket = {
    key: "bridge",
    part: "bridge",
    positions: [],
    normals: [],
    indices: [],
  };
  appendClosedPrism(bridge, mesh.bridge.points, 2.4);
  buckets.set("bridge", bridge);

  for (const face of mesh.faces) {
    if (face.part === "soundboard" || face.part === "rose" || face.part === "bridge") {
      continue;
    }
    appendFace(ensureBucket(buckets, face), face);
  }

  for (const bucket of buckets.values()) {
    addMeshBucket(group, bucket);
  }
  addWorkshopLines(group, mesh);
  return group;
}

function ghostLineMaterial(): THREE.LineDashedMaterial {
  return new THREE.LineDashedMaterial({
    color: 0xf0c98a,
    dashSize: 7,
    gapSize: 4.5,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}

function addDashedPolyline(
  group: THREE.Group,
  line: Polyline3D,
  opacity: number,
): void {
  const positions = polylinePositions(line, lineLift(line.part));
  if (positions.length < 6) {
    return;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = ghostLineMaterial();
  material.opacity = opacity;
  const segments = new THREE.LineSegments(geometry, material);
  segments.computeLineDistances();
  segments.name = `ghost:${line.part}`;
  segments.renderOrder = 3;
  group.add(segments);
}

/**
 * Semi-transparent dashed overlay used when Compare is active.
 * Tracks the same Z-up workshop frame as `buildLuteThreeGroup`.
 */
export function buildGhostThreeGroup(mesh: LuteBodyMesh): THREE.Group {
  const group = new THREE.Group();
  group.name = "lute-ghost";
  group.userData.kind = "lute-ghost";
  addDashedPolyline(group, { ...mesh.outline, closed: true }, 0.92);
  for (const rib of mesh.ribs) {
    addDashedPolyline(group, rib, 0.48);
  }
  addDashedPolyline(group, { ...mesh.rose, closed: true }, 0.7);
  addDashedPolyline(group, { ...mesh.bridge, closed: true }, 0.7);
  return group;
}

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    for (const entry of material) {
      entry.dispose();
    }
    return;
  }
  material.dispose();
}

/**
 * Dispose every geometry and material under `root`.
 * Call this before dropping a group so slider drags cannot leak GPU memory.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry !== undefined) {
      mesh.geometry.dispose();
    }
    if (mesh.material !== undefined) {
      disposeMaterial(mesh.material);
    }
  });
}
