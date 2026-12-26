/**
 * Pure 3D lute-body mesh from evaluated OL-R1 parameters and the clamped
 * cubic B-spline outline. No DOM, canvas, or WebGL.
 *
 * Coordinates match the rest of the engine: X runs tail → pegbox, Y is
 * across the body, Z is up. The soundboard deck sits at z = 0 and the
 * vaulted bowl lofts down to −bowlDepth.
 */
import { sampleOutlineSide, type OutlinePoint } from "./outline";
import type { LuteParams } from "./types";

export interface Point3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type BodyPartTag =
  "soundboard" | "bowl" | "rib" | "neck" | "pegbox" | "rose" | "bridge" | "split";

export interface ShadedFace {
  readonly vertices: readonly Point3D[];
  readonly normal: Point3D;
  readonly part: BodyPartTag;
  readonly ribIndex?: number;
}

export interface Polyline3D {
  readonly points: readonly Point3D[];
  readonly part: BodyPartTag;
  readonly ribIndex?: number;
  readonly closed?: boolean;
}

export interface BoundingBox3D {
  readonly min: Point3D;
  readonly max: Point3D;
  readonly size: Point3D;
}

/**
 * Evaluated configurator snapshot consumed by the mesh builder.
 * `outline` is optional; when omitted the builder samples the B-spline.
 */
export interface EvaluationResult {
  readonly params: LuteParams;
  readonly outline?: readonly OutlinePoint[];
  readonly centrelineSplit?: boolean;
}

export interface Body3dOptions {
  readonly outlineSamples?: number;
  readonly stationCount?: number;
  readonly roseSegments?: number;
}

export interface LuteBodyMesh {
  readonly faces: readonly ShadedFace[];
  readonly ribs: readonly Polyline3D[];
  readonly outline: Polyline3D;
  readonly rose: Polyline3D;
  readonly bridge: Polyline3D;
  readonly splitPlane: readonly ShadedFace[];
  readonly ribCount: number;
  readonly bowlDepthMm: number;
  readonly bounds: BoundingBox3D;
  readonly bodyBounds: BoundingBox3D;
}

const DEFAULT_OUTLINE_SAMPLES = 96;
const DEFAULT_STATION_COUNT = 36;
const DEFAULT_ROSE_SEGMENTS = 48;

/** Bowl vault depth: half the soundboard width, matching the R7-slim note. */
export function bowlDepthMm(params: LuteParams): number {
  return params.body_width / 2;
}

/**
 * Odd rib count derived from courses. Renaissance bowls use an odd stave
 * count so a centre rib sits on the keel; 6 / 7 / 8 courses map to 9 / 11 / 13.
 */
export function luteRibCount(params: LuteParams): number {
  const courses = Math.trunc(params.courses);
  return 2 * courses - 3;
}

function point(x: number, y: number, z: number): Point3D {
  return { x, y, z };
}

function sub(a: Point3D, b: Point3D): Point3D {
  return point(a.x - b.x, a.y - b.y, a.z - b.z);
}

function cross(a: Point3D, b: Point3D): Point3D {
  return point(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

function lengthOf(v: Point3D): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Point3D): Point3D {
  const len = lengthOf(v);
  if (len < 1e-12) {
    return point(0, 0, 1);
  }
  return point(v.x / len, v.y / len, v.z / len);
}

function faceNormal(vertices: readonly Point3D[]): Point3D {
  const a = vertices[0];
  const b = vertices[1];
  const c = vertices[2];
  if (a === undefined || b === undefined || c === undefined) {
    return point(0, 0, 1);
  }
  return normalize(cross(sub(b, a), sub(c, a)));
}

function addFace(
  faces: ShadedFace[],
  vertices: readonly Point3D[],
  part: BodyPartTag,
  ribIndex?: number,
): void {
  if (vertices.length < 3) {
    return;
  }
  const face: ShadedFace =
    ribIndex === undefined
      ? { vertices, normal: faceNormal(vertices), part }
      : { vertices, normal: faceNormal(vertices), part, ribIndex };
  faces.push(face);
}

function emptyBounds(): BoundingBox3D {
  return {
    min: point(0, 0, 0),
    max: point(0, 0, 0),
    size: point(0, 0, 0),
  };
}

function boundsOf(points: readonly Point3D[]): BoundingBox3D {
  if (points.length === 0) {
    return emptyBounds();
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
  }
  return {
    min: point(minX, minY, minZ),
    max: point(maxX, maxY, maxZ),
    size: point(maxX - minX, maxY - minY, maxZ - minZ),
  };
}

function collectFacePoints(faces: readonly ShadedFace[]): Point3D[] {
  const points: Point3D[] = [];
  for (const face of faces) {
    for (const vertex of face.vertices) {
      points.push(vertex);
    }
  }
  return points;
}

function sideFromClosed(closed: readonly OutlinePoint[]): OutlinePoint[] {
  const side: OutlinePoint[] = [];
  for (const p of closed) {
    if (p.y >= -1e-9) {
      side.push({ x: p.x, y: Math.max(p.y, 0) });
    }
  }
  return side;
}

function closeSymmetric(side: readonly OutlinePoint[]): OutlinePoint[] {
  const closed: OutlinePoint[] = side.map((p) => ({ x: p.x, y: p.y }));
  for (let i = side.length - 1; i >= 0; i -= 1) {
    const p = side[i];
    if (p === undefined) {
      continue;
    }
    if (p.y === 0) {
      continue;
    }
    closed.push({ x: p.x, y: -p.y });
  }
  return closed;
}

function bodyOutline(
  params: LuteParams,
  provided: readonly OutlinePoint[] | undefined,
  samples: number,
): { closed: OutlinePoint[]; side: OutlinePoint[] } {
  if (provided !== undefined && provided.length >= 3) {
    const side = sideFromClosed(provided);
    if (side.length >= 2) {
      return { closed: closeSymmetric(side), side };
    }
  }
  const side = sampleOutlineSide(params.body_length, params.body_width, samples);
  return { closed: closeSymmetric(side), side };
}

function halfWidthAt(side: readonly OutlinePoint[], x: number): number {
  const first = side[0];
  const last = side[side.length - 1];
  if (first === undefined || last === undefined) {
    return 0;
  }
  if (x <= first.x) {
    return Math.max(first.y, 0);
  }
  if (x >= last.x) {
    return Math.max(last.y, 0);
  }
  for (let i = 1; i < side.length; i += 1) {
    const a = side[i - 1];
    const b = side[i];
    if (a === undefined || b === undefined) {
      continue;
    }
    if (x <= b.x) {
      const span = b.x - a.x;
      const t = span === 0 ? 0 : (x - a.x) / span;
      return Math.max(a.y + (b.y - a.y) * t, 0);
    }
  }
  return Math.max(last.y, 0);
}

function maxHalfWidth(side: readonly OutlinePoint[]): number {
  let max = 0;
  for (const p of side) {
    max = Math.max(max, p.y);
  }
  return max;
}

function snapZero(value: number): number {
  return Math.abs(value) < 1e-12 ? 0 : value;
}

function bowlPoint(
  x: number,
  halfWidth: number,
  depth: number,
  theta: number,
): Point3D {
  return point(
    x,
    snapZero(halfWidth * Math.cos(theta)),
    snapZero(-depth * Math.sin(theta)),
  );
}

function addBox(
  faces: ShadedFace[],
  corners: readonly [
    Point3D,
    Point3D,
    Point3D,
    Point3D,
    Point3D,
    Point3D,
    Point3D,
    Point3D,
  ],
  part: BodyPartTag,
): void {
  const [a, b, c, d, e, f, g, h] = corners;
  addFace(faces, [a, b, c, d], part);
  addFace(faces, [e, h, g, f], part);
  addFace(faces, [a, e, f, b], part);
  addFace(faces, [d, c, g, h], part);
  addFace(faces, [a, d, h, e], part);
  addFace(faces, [b, f, g, c], part);
}

function taperedPrism(
  x0: number,
  x1: number,
  half0: number,
  half1: number,
  z0: number,
  z1: number,
): readonly [Point3D, Point3D, Point3D, Point3D, Point3D, Point3D, Point3D, Point3D] {
  return [
    point(x0, -half0, z0),
    point(x1, -half1, z0),
    point(x1, half1, z0),
    point(x0, half0, z0),
    point(x0, -half0, z1),
    point(x1, -half1, z1),
    point(x1, half1, z1),
    point(x0, half0, z1),
  ];
}

function ringPolyline(
  cx: number,
  cy: number,
  z: number,
  radius: number,
  segments: number,
  part: BodyPartTag,
): Polyline3D {
  const points: Point3D[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = (i / segments) * Math.PI * 2;
    points.push(point(cx + radius * Math.cos(t), cy + radius * Math.sin(t), z));
  }
  return { points, part, closed: true };
}

/**
 * Build a shaded lute-body mesh from evaluated parameters.
 * The soundboard follows `sampleOutline`; the bowl is a ribbed vault whose
 * depth is half the body width and whose plan matches the same outline.
 */
export function buildLuteBodyMesh(
  evaluation: EvaluationResult,
  options: Body3dOptions = {},
): LuteBodyMesh {
  const params = evaluation.params;
  const outlineSamples = options.outlineSamples ?? DEFAULT_OUTLINE_SAMPLES;
  const stationCount = options.stationCount ?? DEFAULT_STATION_COUNT;
  const roseSegments = options.roseSegments ?? DEFAULT_ROSE_SEGMENTS;
  if (!Number.isInteger(outlineSamples) || outlineSamples < 2) {
    throw new Error("outlineSamples must be an integer >= 2");
  }
  if (!Number.isInteger(stationCount) || stationCount < 2) {
    throw new Error("stationCount must be an integer >= 2");
  }

  const { closed: outline2d, side } = bodyOutline(
    params,
    evaluation.outline,
    outlineSamples,
  );
  const ribCount = luteRibCount(params);
  const depth = bowlDepthMm(params);
  const widest = Math.max(maxHalfWidth(side), 1e-9);

  const faces: ShadedFace[] = [];
  const bodyFaces: ShadedFace[] = [];

  const deck: Point3D[] = outline2d.map((p) => point(p.x, p.y, 0));
  const centroid = point(params.body_length / 2, 0, 0);
  for (let i = 0; i < deck.length; i += 1) {
    const a = deck[i];
    const b = deck[(i + 1) % deck.length];
    if (a === undefined || b === undefined) {
      continue;
    }
    addFace(bodyFaces, [centroid, a, b], "soundboard");
    addFace(bodyFaces, [centroid, b, a], "soundboard");
  }

  const stations: { x: number; half: number; depth: number }[] = [];
  const stationSource =
    side.length >= stationCount
      ? side
      : Array.from({ length: stationCount }, (_, i) => {
          const first = side[0];
          const last = side[side.length - 1];
          const x0 = first?.x ?? 0;
          const x1 = last?.x ?? params.body_length;
          const x = x0 + ((x1 - x0) * i) / (stationCount - 1);
          return { x, y: halfWidthAt(side, x) };
        });
  for (const sample of stationSource) {
    const half = Math.max(sample.y, 0);
    stations.push({
      x: sample.x,
      half,
      depth: depth * (half / widest),
    });
  }

  const keel = Math.PI / 2;
  const ribs: Polyline3D[] = [];
  for (let rib = 0; rib <= ribCount; rib += 1) {
    const theta = (rib / ribCount) * Math.PI;
    const points: Point3D[] = [];
    for (const station of stations) {
      points.push(bowlPoint(station.x, station.half, station.depth, theta));
    }
    ribs.push({ points, part: "rib", ribIndex: rib });
  }

  for (let rib = 0; rib < ribCount; rib += 1) {
    const theta0 = (rib / ribCount) * Math.PI;
    const theta1 = ((rib + 1) / ribCount) * Math.PI;
    const splits =
      keel > theta0 + 1e-12 && keel < theta1 - 1e-12
        ? [theta0, keel, theta1]
        : [theta0, theta1];
    for (let band = 0; band < splits.length - 1; band += 1) {
      const aTheta = splits[band];
      const bTheta = splits[band + 1];
      if (aTheta === undefined || bTheta === undefined) {
        continue;
      }
      for (let s = 0; s < stations.length - 1; s += 1) {
        const a = stations[s];
        const b = stations[s + 1];
        if (a === undefined || b === undefined) {
          continue;
        }
        const p00 = bowlPoint(a.x, a.half, a.depth, aTheta);
        const p01 = bowlPoint(a.x, a.half, a.depth, bTheta);
        const p10 = bowlPoint(b.x, b.half, b.depth, aTheta);
        const p11 = bowlPoint(b.x, b.half, b.depth, bTheta);
        addFace(bodyFaces, [p00, p10, p11, p01], "bowl", rib);
      }
    }
  }

  const lastStation = stations[stations.length - 1];
  if (lastStation !== undefined && lastStation.half > 1e-6) {
    const cap: Point3D[] = [point(lastStation.x, 0, 0)];
    for (let rib = 0; rib <= ribCount; rib += 1) {
      const theta = (rib / ribCount) * Math.PI;
      cap.push(bowlPoint(lastStation.x, lastStation.half, lastStation.depth, theta));
      const next = ((rib + 1) / ribCount) * Math.PI;
      if (rib < ribCount && keel > theta + 1e-12 && keel < next - 1e-12) {
        cap.push(bowlPoint(lastStation.x, lastStation.half, lastStation.depth, keel));
      }
    }
    for (let i = 1; i < cap.length - 1; i += 1) {
      const a = cap[0];
      const b = cap[i];
      const c = cap[i + 1];
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      addFace(bodyFaces, [a, b, c], "bowl");
    }
  }

  faces.push(...bodyFaces);

  const neckHalf0 = params.neck_half_heel;
  const neckHalf1 = params.neck_half_end;
  const neckZ0 = params.neck_base_z;
  addBox(
    faces,
    taperedPrism(
      params.neck_heel_x,
      params.neck_end_x,
      neckHalf0,
      neckHalf1,
      neckZ0,
      neckZ0 + params.neck_height_heel,
    ),
    "neck",
  );

  // The parameter sheet stores the unbent pegbox height as pegbox_length
  // along Z. The assembled workshop view keeps the 2D plan silhouette:
  // the pegbox continues along the body axis by pegbox_depth.
  const pegboxZ0 = params.neck_base_z;
  const pegboxZ1 = params.neck_base_z + params.neck_height_end;
  addBox(
    faces,
    taperedPrism(
      params.pegbox_back_x,
      params.pegbox_front_x,
      params.pegbox_half_bottom,
      params.pegbox_half_top,
      pegboxZ0,
      pegboxZ1,
    ),
    "pegbox",
  );

  const roseZ = 0.35;
  const rose = ringPolyline(
    params.rose_x,
    0,
    roseZ,
    params.rose_diameter / 2,
    roseSegments,
    "rose",
  );
  const roseInner = ringPolyline(
    params.rose_x,
    0,
    roseZ,
    params.rose_diameter / 2 - 3,
    roseSegments,
    "rose",
  );
  for (let i = 0; i < roseSegments; i += 1) {
    const a = rose.points[i];
    const b = rose.points[i + 1];
    const c = roseInner.points[i + 1];
    const d = roseInner.points[i];
    if (a === undefined || b === undefined || c === undefined || d === undefined) {
      continue;
    }
    addFace(faces, [a, b, c, d], "rose");
  }

  const bridgeZ = 0.4;
  const bridgeVerts: Point3D[] = [
    point(params.bridge_tail_x, params.bridge_bass_y, bridgeZ),
    point(params.bridge_neck_x, params.bridge_bass_y, bridgeZ),
    point(params.bridge_neck_x, params.bridge_treble_end_y, bridgeZ),
    point(params.bridge_tail_x, params.bridge_treble_end_y, bridgeZ),
  ];
  addFace(faces, bridgeVerts, "bridge");
  const bridge: Polyline3D = {
    points: [...bridgeVerts, bridgeVerts[0] ?? point(0, 0, 0)],
    part: "bridge",
    closed: true,
  };

  const splitPlane: ShadedFace[] = [];
  if (evaluation.centrelineSplit === true) {
    const splitVerts: Point3D[] = [
      point(0, 0, 0.6),
      point(params.body_length, 0, 0.6),
      point(params.body_length, 0, -depth),
      point(0, 0, -depth),
    ];
    addFace(splitPlane, splitVerts, "split");
    addFace(splitPlane, [...splitVerts].reverse(), "split");
    faces.push(...splitPlane);
  }

  const outline: Polyline3D = {
    points: deck,
    part: "soundboard",
    closed: true,
  };

  return {
    faces,
    ribs,
    outline,
    rose,
    bridge,
    splitPlane,
    ribCount,
    bowlDepthMm: depth,
    bounds: boundsOf(collectFacePoints(faces)),
    bodyBounds: boundsOf(collectFacePoints(bodyFaces)),
  };
}
