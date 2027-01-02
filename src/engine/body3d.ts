/**
 * Pure 3D lute-body mesh from evaluated OL-R1 parameters and the clamped
 * cubic B-spline outline. No DOM, canvas, or WebGL.
 *
 * Right-handed Z-up workshop coordinates:
 * +X runs tail → body → neck → nut, Y is across the soundboard (symmetric
 * about y = 0), and Z is up. The soundboard deck sits at z = 0, the vaulted
 * ribbed bowl curves down into −Z, the neck back hangs below the deck, and
 * the Renaissance pegbox bends 90° from the nut straight down −Z.
 */
import { sampleOutlineSide, type OutlinePoint } from "./outline";
import { bridgeHoles, nutStrings, pegHoles } from "./params";
import type { LuteParams } from "./types";

export interface Point3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type BodyPartTag =
  | "soundboard"
  | "bowl"
  | "rib"
  | "neck"
  | "fretboard"
  | "nut"
  | "pegbox"
  | "peg"
  | "string"
  | "rose"
  | "bridge"
  | "split";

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
  readonly details: readonly Polyline3D[];
  readonly splitPlane: readonly ShadedFace[];
  readonly ribCount: number;
  readonly bowlDepthMm: number;
  readonly bounds: BoundingBox3D;
  readonly bodyBounds: BoundingBox3D;
}

const DEFAULT_OUTLINE_SAMPLES = 96;
const DEFAULT_STATION_COUNT = 36;
const DEFAULT_ROSE_SEGMENTS = 48;
const NECK_STATIONS = 10;
const NECK_ARC = 8;
const PEGBOX_STATIONS = 16;
const PEGBOX_BEND_RAD = Math.PI / 2;
const STRING_LIFT_MM = 1.15;
const DETAIL_LIFT_MM = 0.45;
const FRET_COUNT = 8;
const BOWL_TIP_STATIONS = 10;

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

/** Downward pegbox bend from the neck axis, in radians (90° toward −Z). */
export function pegboxBendRad(): number {
  return PEGBOX_BEND_RAD;
}

function point(x: number, y: number, z: number): Point3D {
  return { x, y, z };
}

function add(a: Point3D, b: Point3D): Point3D {
  return point(a.x + b.x, a.y + b.y, a.z + b.z);
}

function sub(a: Point3D, b: Point3D): Point3D {
  return point(a.x - b.x, a.y - b.y, a.z - b.z);
}

function scale(v: Point3D, k: number): Point3D {
  return point(v.x * k, v.y * k, v.z * k);
}

function cross(a: Point3D, b: Point3D): Point3D {
  return point(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

function dot(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const u = Math.min(Math.max(t, 0), 1);
  return u * u * (3 - 2 * u);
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

function centroidOf(vertices: readonly Point3D[]): Point3D {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const vertex of vertices) {
    x += vertex.x;
    y += vertex.y;
    z += vertex.z;
  }
  const n = Math.max(vertices.length, 1);
  return point(x / n, y / n, z / n);
}

function addFace(
  faces: ShadedFace[],
  vertices: readonly Point3D[],
  part: BodyPartTag,
  ribIndex?: number,
  interior?: Point3D,
): void {
  if (vertices.length < 3) {
    return;
  }
  let wound = vertices;
  let normal = faceNormal(wound);
  if (interior !== undefined) {
    const outward = sub(centroidOf(wound), interior);
    if (dot(normal, outward) < 0) {
      wound = [...vertices].reverse();
      normal = faceNormal(wound);
    }
  }
  const face: ShadedFace =
    ribIndex === undefined
      ? { vertices: wound, normal, part }
      : { vertices: wound, normal, part, ribIndex };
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

function collectPolylinePoints(lines: readonly Polyline3D[]): Point3D[] {
  const points: Point3D[] = [];
  for (const line of lines) {
    points.push(...line.points);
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
  const side = sampleOutlineSide(
    params.body_length,
    params.body_width,
    samples,
    params.body_end_widen,
  );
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

function neckHalfAt(params: LuteParams, x: number): number {
  const span = params.neck_end_x - params.neck_heel_x;
  const t = span === 0 ? 0 : (x - params.neck_heel_x) / span;
  return lerp(params.neck_half_heel, params.neck_half_end, Math.min(Math.max(t, 0), 1));
}

function neckHeightAt(params: LuteParams, x: number): number {
  if (x <= params.body_length) {
    return params.neck_height_heel;
  }
  const span = params.nut_front_x - params.body_length;
  const t = span === 0 ? 0 : (x - params.body_length) / span;
  return lerp(
    params.neck_height_heel,
    params.neck_height_end,
    Math.min(Math.max(t, 0), 1),
  );
}

function neckSection(x: number, half: number, height: number): Point3D[] {
  const ring: Point3D[] = [point(x, half, 0)];
  for (let i = 1; i < NECK_ARC; i += 1) {
    const theta = (i / NECK_ARC) * Math.PI;
    ring.push(point(x, snapZero(half * Math.cos(theta)), -height * Math.sin(theta)));
  }
  ring.push(point(x, -half, 0));
  return ring;
}

function pegboxFrame(): { length: Point3D; width: Point3D; depth: Point3D } {
  const bend = PEGBOX_BEND_RAD;
  return {
    length: point(Math.cos(bend), 0, -Math.sin(bend)),
    width: point(0, 1, 0),
    depth: point(Math.sin(bend), 0, Math.cos(bend)),
  };
}

function bowlJointHalf(params: LuteParams): number {
  return neckHalfAt(params, params.body_length);
}

function bowlStationDepth(
  params: LuteParams,
  x: number,
  half: number,
  widest: number,
  maxDepth: number,
): number {
  const vault = maxDepth * (half / Math.max(widest, 1e-9));
  const jointDepth = params.neck_height_heel;
  const blendStart = params.bowl_block_x;
  if (x <= blendStart) {
    return vault;
  }
  const span = Math.max(params.body_length - blendStart, 1e-9);
  const w = smoothstep((x - blendStart) / span);
  return lerp(vault, jointDepth, w);
}

function pegboxPoint(
  origin: Point3D,
  frame: { length: Point3D; width: Point3D; depth: Point3D },
  along: number,
  across: number,
  through: number,
): Point3D {
  return add(
    origin,
    add(
      scale(frame.length, along),
      add(scale(frame.width, across), scale(frame.depth, through)),
    ),
  );
}

function pegboxHalfAt(params: LuteParams, along: number): number {
  const t =
    params.pegbox_length === 0
      ? 0
      : Math.min(Math.max(along / params.pegbox_length, 0), 1);
  return lerp(params.pegbox_half_bottom, params.pegbox_half_top, t);
}

function addLoft(
  faces: ShadedFace[],
  rings: readonly (readonly Point3D[])[],
  part: BodyPartTag,
  interiors: readonly Point3D[],
): void {
  for (let s = 0; s < rings.length - 1; s += 1) {
    const a = rings[s];
    const b = rings[s + 1];
    const interior = interiors[s];
    if (a === undefined || b === undefined || interior === undefined) {
      continue;
    }
    const count = Math.min(a.length, b.length);
    for (let i = 0; i < count - 1; i += 1) {
      const p00 = a[i];
      const p01 = a[i + 1];
      const p10 = b[i];
      const p11 = b[i + 1];
      if (
        p00 === undefined ||
        p01 === undefined ||
        p10 === undefined ||
        p11 === undefined
      ) {
        continue;
      }
      addFace(faces, [p00, p10, p11, p01], part, undefined, interior);
    }
  }
}

function addCap(
  faces: ShadedFace[],
  ring: readonly Point3D[],
  part: BodyPartTag,
  interior: Point3D,
): void {
  const hub = centroidOf(ring);
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a === undefined || b === undefined) {
      continue;
    }
    addFace(faces, [hub, a, b], part, undefined, interior);
  }
}

function edgeLoop(
  points: readonly Point3D[],
  part: BodyPartTag,
  closed = false,
): Polyline3D {
  return { points, part, closed };
}

function safeNutStrings(params: LuteParams): number[] {
  try {
    return nutStrings(params);
  } catch {
    const courses = Math.max(Math.trunc(params.courses), 1);
    const ys: number[] = [];
    for (let i = 0; i < courses; i += 1) {
      const t = courses === 1 ? 0.5 : i / (courses - 1);
      ys.push(-params.string_spread_nut / 2 + t * params.string_spread_nut);
    }
    return ys;
  }
}

function safeBridgeYs(params: LuteParams): number[] {
  try {
    return bridgeHoles(params).map((hole) => hole.y);
  } catch {
    const courses = Math.max(Math.trunc(params.courses), 1);
    const ys: number[] = [];
    for (let i = 0; i < courses; i += 1) {
      const t = courses === 1 ? 0.5 : i / (courses - 1);
      ys.push(-params.string_spread_bridge / 2 + t * params.string_spread_bridge);
    }
    return ys;
  }
}

function safePegHoles(params: LuteParams): { y: number; z: number }[] {
  try {
    return pegHoles(params);
  } catch {
    const courses = Math.max(Math.trunc(params.courses), 1);
    const n = 2 * courses - 1;
    const holes: { y: number; z: number }[] = [];
    for (let i = 0; i < n; i += 1) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const along =
        params.peg_hole_bottom_offset +
        t * Math.max(params.pegbox_length - params.peg_hole_bottom_offset - 8, 1);
      const side = i % 2 === 0 ? -1 : 1;
      holes.push({
        y: side * pegboxHalfAt(params, along) * 0.55,
        z: params.tongue_top_z + along,
      });
    }
    return holes;
  }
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
  const details: Polyline3D[] = [];

  const deck: Point3D[] = outline2d.map((p) => point(p.x, p.y, 0));
  const centroid = point(params.body_length / 2, 0, 0);
  const deckInterior = point(params.body_length / 2, 0, -Math.max(depth * 0.25, 1));
  for (let i = 0; i < deck.length; i += 1) {
    const a = deck[i];
    const b = deck[(i + 1) % deck.length];
    if (a === undefined || b === undefined) {
      continue;
    }
    addFace(bodyFaces, [centroid, a, b], "soundboard", undefined, deckInterior);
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
  const jointHalf = bowlJointHalf(params);
  const jointDepth = params.neck_height_heel;
  for (const sample of stationSource) {
    const x = sample.x;
    let half = Math.max(sample.y, 0);
    if (x > params.bowl_block_x) {
      const span = Math.max(params.body_length - params.bowl_block_x, 1e-9);
      const w = smoothstep((x - params.bowl_block_x) / span);
      half = lerp(half, jointHalf, w);
    }
    stations.push({
      x,
      half,
      depth: bowlStationDepth(params, x, half, widest, depth),
    });
  }
  const lastBody = stations[stations.length - 1];
  if (lastBody !== undefined) {
    lastBody.x = params.body_length;
    lastBody.half = jointHalf;
    lastBody.depth = jointDepth;
  }
  const tipRun = Math.max(params.bowl_tip_run, 0);
  if (tipRun > 1e-9) {
    for (let i = 1; i <= BOWL_TIP_STATIONS; i += 1) {
      const t = i / BOWL_TIP_STATIONS;
      const x = params.body_length + t * tipRun;
      stations.push({
        x,
        half: neckHalfAt(params, x),
        depth: neckHeightAt(params, x),
      });
    }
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
        const interior = point(
          (a.x + b.x) / 2,
          0,
          -Math.max((a.depth + b.depth) * 0.2, 0.5),
        );
        addFace(bodyFaces, [p00, p10, p11, p01], "bowl", rib, interior);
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
    const capInterior = point(lastStation.x - 4, 0, -lastStation.depth * 0.3);
    for (let i = 1; i < cap.length - 1; i += 1) {
      const a = cap[0];
      const b = cap[i];
      const c = cap[i + 1];
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      addFace(bodyFaces, [a, b, c], "bowl", undefined, capInterior);
    }
  }

  faces.push(...bodyFaces);

  const neckXs: number[] = [];
  for (let i = 0; i < NECK_STATIONS; i += 1) {
    neckXs.push(lerp(params.neck_heel_x, params.nut_front_x, i / (NECK_STATIONS - 1)));
  }
  if (
    params.body_length > params.neck_heel_x + 1e-9 &&
    params.body_length < params.nut_front_x - 1e-9 &&
    !neckXs.some((x) => Math.abs(x - params.body_length) < 1e-9)
  ) {
    neckXs.push(params.body_length);
    neckXs.sort((a, b) => a - b);
  }
  const neckRings: Point3D[][] = [];
  const neckInteriors: Point3D[] = [];
  for (const x of neckXs) {
    const half = neckHalfAt(params, Math.min(x, params.neck_end_x));
    const height = neckHeightAt(params, x);
    neckRings.push(neckSection(x, half, height));
    neckInteriors.push(point(x, 0, -height * 0.45));
  }
  addLoft(faces, neckRings, "neck", neckInteriors);
  for (let s = 0; s < neckRings.length - 1; s += 1) {
    const a = neckRings[s];
    const b = neckRings[s + 1];
    const interior = neckInteriors[s];
    if (a === undefined || b === undefined || interior === undefined) {
      continue;
    }
    const a0 = a[0];
    const a1 = a[a.length - 1];
    const b0 = b[0];
    const b1 = b[b.length - 1];
    if (a0 === undefined || a1 === undefined || b0 === undefined || b1 === undefined) {
      continue;
    }
    addFace(faces, [a0, b0, b1, a1], "neck", undefined, interior);
  }
  const heelRing = neckRings[0];
  const nutRing = neckRings[neckRings.length - 1];
  if (heelRing !== undefined) {
    addCap(
      faces,
      heelRing,
      "neck",
      point(params.neck_heel_x + 6, 0, -params.neck_height_heel * 0.4),
    );
  }
  if (nutRing !== undefined) {
    addCap(
      faces,
      nutRing,
      "neck",
      point(params.nut_front_x - 6, 0, -params.neck_height_end * 0.4),
    );
  }

  const fretHalf0 = params.fretboard_half_start;
  const fretHalf1 = params.fretboard_half_end;
  const fretZ = DETAIL_LIFT_MM;
  const fretboard: Point3D[] = [
    point(params.fretboard_start_x, -fretHalf0, fretZ),
    point(params.fretboard_end_x, -fretHalf1, fretZ),
    point(params.fretboard_end_x, fretHalf1, fretZ),
    point(params.fretboard_start_x, fretHalf0, fretZ),
  ];
  addFace(
    faces,
    fretboard,
    "fretboard",
    undefined,
    point((params.fretboard_start_x + params.fretboard_end_x) / 2, 0, -1),
  );
  details.push(
    edgeLoop([...fretboard, fretboard[0] ?? point(0, 0, 0)], "fretboard", true),
  );

  for (let i = 1; i <= FRET_COUNT; i += 1) {
    const t = i / (FRET_COUNT + 1);
    const x = lerp(params.fretboard_start_x, params.nut_back_x, t);
    const half = lerp(fretHalf0, fretHalf1, t) * 0.96;
    details.push(
      edgeLoop(
        [point(x, -half, fretZ + 0.05), point(x, half, fretZ + 0.05)],
        "fretboard",
      ),
    );
  }

  const nutTop = params.nut_height;
  const nutVerts: Point3D[] = [
    point(params.nut_back_x, -params.nut_half_back, 0),
    point(params.nut_front_x, -params.nut_half_front, 0),
    point(params.nut_front_x, params.nut_half_front, 0),
    point(params.nut_back_x, params.nut_half_back, 0),
    point(params.nut_back_x, -params.nut_half_back, nutTop),
    point(params.nut_front_x, -params.nut_half_front, nutTop),
    point(params.nut_front_x, params.nut_half_front, nutTop),
    point(params.nut_back_x, params.nut_half_back, nutTop),
  ];
  const nutInterior = point(
    (params.nut_back_x + params.nut_front_x) / 2,
    0,
    nutTop / 2,
  );
  const nutFaces: readonly (readonly [number, number, number, number])[] = [
    [0, 1, 2, 3],
    [4, 7, 6, 5],
    [0, 4, 5, 1],
    [3, 2, 6, 7],
    [0, 3, 7, 4],
    [1, 5, 6, 2],
  ];
  for (const [ia, ib, ic, id] of nutFaces) {
    const a = nutVerts[ia];
    const b = nutVerts[ib];
    const c = nutVerts[ic];
    const d = nutVerts[id];
    if (a === undefined || b === undefined || c === undefined || d === undefined) {
      continue;
    }
    addFace(faces, [a, b, c, d], "nut", undefined, nutInterior);
  }
  details.push(
    edgeLoop(
      [
        nutVerts[4] ?? point(0, 0, 0),
        nutVerts[5] ?? point(0, 0, 0),
        nutVerts[6] ?? point(0, 0, 0),
        nutVerts[7] ?? point(0, 0, 0),
        nutVerts[4] ?? point(0, 0, 0),
      ],
      "nut",
      true,
    ),
  );

  const heelHalf = neckHalfAt(params, params.neck_heel_x);
  const endHalf = neckHalfAt(params, params.nut_front_x);
  details.push(
    edgeLoop(
      [point(params.neck_heel_x, heelHalf, 0), point(params.nut_front_x, endHalf, 0)],
      "neck",
    ),
  );
  details.push(
    edgeLoop(
      [point(params.neck_heel_x, -heelHalf, 0), point(params.nut_front_x, -endHalf, 0)],
      "neck",
    ),
  );
  const keelLine: Point3D[] = [];
  for (const x of neckXs) {
    keelLine.push(point(x, 0, -neckHeightAt(params, x)));
  }
  details.push(edgeLoop(keelLine, "neck"));

  const frame = pegboxFrame();
  const pegboxOrigin = point(params.pegbox_back_x, 0, -params.tongue_top_z);
  const wall = Math.max(params.pegbox_wall, 1.2);
  const plate = Math.min(
    Math.max(params.pegbox_depth * params.pegbox_plate_ratio, wall),
    params.pegbox_depth,
  );
  const troughThrough = Math.max(params.pegbox_depth - plate, wall);
  const blockEnd = Math.min(params.pegbox_block_height, params.pegbox_length);
  const capStart = Math.max(params.pegbox_length - params.pegbox_cap_height, blockEnd);
  const pegboxOuter: Point3D[][] = [];
  const pegboxInner: Point3D[][] = [];
  const pegboxInteriors: Point3D[] = [];
  const pegboxAlong: number[] = [];
  for (let i = 0; i < PEGBOX_STATIONS; i += 1) {
    const along = (params.pegbox_length * i) / (PEGBOX_STATIONS - 1);
    const half = pegboxHalfAt(params, along);
    const innerHalf = Math.max(half - wall, half * 0.55);
    pegboxAlong.push(along);
    pegboxOuter.push([
      pegboxPoint(pegboxOrigin, frame, along, half, 0),
      pegboxPoint(pegboxOrigin, frame, along, half, params.pegbox_depth),
      pegboxPoint(pegboxOrigin, frame, along, -half, params.pegbox_depth),
      pegboxPoint(pegboxOrigin, frame, along, -half, 0),
    ]);
    pegboxInner.push([
      pegboxPoint(pegboxOrigin, frame, along, innerHalf, 0),
      pegboxPoint(pegboxOrigin, frame, along, innerHalf, troughThrough),
      pegboxPoint(pegboxOrigin, frame, along, -innerHalf, troughThrough),
      pegboxPoint(pegboxOrigin, frame, along, -innerHalf, 0),
    ]);
    pegboxInteriors.push(
      pegboxPoint(pegboxOrigin, frame, along, 0, params.pegbox_depth * 0.5),
    );
  }

  const pegThrough = params.pegbox_depth * 0.5;
  for (let s = 0; s < PEGBOX_STATIONS - 1; s += 1) {
    const outerA = pegboxOuter[s];
    const outerB = pegboxOuter[s + 1];
    const innerA = pegboxInner[s];
    const innerB = pegboxInner[s + 1];
    const interior = pegboxInteriors[s];
    const alongA = pegboxAlong[s];
    const alongB = pegboxAlong[s + 1];
    if (
      outerA === undefined ||
      outerB === undefined ||
      innerA === undefined ||
      innerB === undefined ||
      interior === undefined ||
      alongA === undefined ||
      alongB === undefined
    ) {
      continue;
    }
    const o0a = outerA[0];
    const o1a = outerA[1];
    const o2a = outerA[2];
    const o3a = outerA[3];
    const o0b = outerB[0];
    const o1b = outerB[1];
    const o2b = outerB[2];
    const o3b = outerB[3];
    const i0a = innerA[0];
    const i1a = innerA[1];
    const i2a = innerA[2];
    const i3a = innerA[3];
    const i0b = innerB[0];
    const i1b = innerB[1];
    const i2b = innerB[2];
    const i3b = innerB[3];
    if (
      o0a === undefined ||
      o1a === undefined ||
      o2a === undefined ||
      o3a === undefined ||
      o0b === undefined ||
      o1b === undefined ||
      o2b === undefined ||
      o3b === undefined ||
      i0a === undefined ||
      i1a === undefined ||
      i2a === undefined ||
      i3a === undefined ||
      i0b === undefined ||
      i1b === undefined ||
      i2b === undefined ||
      i3b === undefined
    ) {
      continue;
    }
    addFace(faces, [o0a, o0b, o1b, o1a], "pegbox", undefined, interior);
    addFace(faces, [o3a, o2a, o2b, o3b], "pegbox", undefined, interior);
    addFace(faces, [o1a, o1b, o2b, o2a], "pegbox", undefined, interior);
    const hollow = alongA >= blockEnd - 1e-9 && alongB <= capStart + 1e-9;
    if (hollow) {
      addFace(faces, [i0a, i1a, i1b, i0b], "pegbox", undefined, interior);
      addFace(faces, [i3a, i3b, i2b, i2a], "pegbox", undefined, interior);
      addFace(faces, [i1a, i2a, i2b, i1b], "pegbox", undefined, interior);
      addFace(faces, [o0a, i0a, i0b, o0b], "pegbox", undefined, interior);
      addFace(faces, [o3a, o3b, i3b, i3a], "pegbox", undefined, interior);
    } else {
      addFace(faces, [o0a, o3a, o3b, o0b], "pegbox", undefined, interior);
    }
  }

  const tipOuter = pegboxOuter[pegboxOuter.length - 1];
  const rootOuter = pegboxOuter[0];
  if (tipOuter !== undefined) {
    addFace(
      faces,
      tipOuter,
      "pegbox",
      undefined,
      pegboxPoint(
        pegboxOrigin,
        frame,
        params.pegbox_length - 4,
        0,
        params.pegbox_depth * 0.5,
      ),
    );
  }
  if (rootOuter !== undefined) {
    addFace(
      faces,
      rootOuter,
      "pegbox",
      undefined,
      pegboxPoint(pegboxOrigin, frame, 4, 0, params.pegbox_depth * 0.5),
    );
  }

  const leftCheek: Point3D[] = [];
  const rightCheek: Point3D[] = [];
  const frontKeel: Point3D[] = [];
  const troughLipL: Point3D[] = [];
  const troughLipR: Point3D[] = [];
  for (let i = 0; i < PEGBOX_STATIONS; i += 1) {
    const along = (params.pegbox_length * i) / (PEGBOX_STATIONS - 1);
    const half = pegboxHalfAt(params, along);
    leftCheek.push(pegboxPoint(pegboxOrigin, frame, along, half, params.pegbox_depth));
    rightCheek.push(
      pegboxPoint(pegboxOrigin, frame, along, -half, params.pegbox_depth),
    );
    frontKeel.push(pegboxPoint(pegboxOrigin, frame, along, 0, params.pegbox_depth));
    troughLipL.push(
      pegboxPoint(pegboxOrigin, frame, along, Math.max(half - wall, 0), 0),
    );
    troughLipR.push(
      pegboxPoint(pegboxOrigin, frame, along, -Math.max(half - wall, 0), 0),
    );
  }
  details.push(edgeLoop(leftCheek, "pegbox"));
  details.push(edgeLoop(rightCheek, "pegbox"));
  details.push(edgeLoop(frontKeel, "pegbox"));
  details.push(edgeLoop(troughLipL, "pegbox"));
  details.push(edgeLoop(troughLipR, "pegbox"));
  if (tipOuter !== undefined) {
    details.push(
      edgeLoop([...tipOuter, tipOuter[0] ?? point(0, 0, 0)], "pegbox", true),
    );
  }

  const holes = safePegHoles(params);
  for (const hole of holes) {
    const along = hole.z - params.tongue_top_z;
    const half = pegboxHalfAt(params, along);
    const side = hole.y >= 0 ? 1 : -1;
    const root = pegboxPoint(pegboxOrigin, frame, along, side * half, pegThrough);
    const tip = pegboxPoint(
      pegboxOrigin,
      frame,
      along,
      side * (half + 7.5),
      pegThrough,
    );
    const knob = pegboxPoint(
      pegboxOrigin,
      frame,
      along,
      side * (half + 10.5),
      pegThrough,
    );
    details.push(edgeLoop([root, tip], "peg"));
    details.push(
      edgeLoop(
        [
          pegboxPoint(
            pegboxOrigin,
            frame,
            along - 1.6,
            side * (half + 10.5),
            pegThrough,
          ),
          knob,
          pegboxPoint(
            pegboxOrigin,
            frame,
            along + 1.6,
            side * (half + 10.5),
            pegThrough,
          ),
        ],
        "peg",
      ),
    );
    const pinR = 1.3;
    const pinFaces: Point3D[][] = [];
    for (let k = 0; k < 6; k += 1) {
      const a0 = (k / 6) * Math.PI * 2;
      const a1 = ((k + 1) / 6) * Math.PI * 2;
      const r0 = pegboxPoint(
        pegboxOrigin,
        frame,
        along + pinR * Math.cos(a0),
        side * half,
        pegThrough + pinR * Math.sin(a0),
      );
      const r1 = pegboxPoint(
        pegboxOrigin,
        frame,
        along + pinR * Math.cos(a1),
        side * half,
        pegThrough + pinR * Math.sin(a1),
      );
      const t0 = pegboxPoint(
        pegboxOrigin,
        frame,
        along + pinR * Math.cos(a0),
        side * (half + 7.5),
        pegThrough + pinR * Math.sin(a0),
      );
      const t1 = pegboxPoint(
        pegboxOrigin,
        frame,
        along + pinR * Math.cos(a1),
        side * (half + 7.5),
        pegThrough + pinR * Math.sin(a1),
      );
      pinFaces.push([r0, t0, t1, r1]);
    }
    const pinInterior = pegboxPoint(
      pegboxOrigin,
      frame,
      along,
      side * (half + 3.5),
      pegThrough,
    );
    for (const pinFace of pinFaces) {
      addFace(faces, pinFace, "peg", undefined, pinInterior);
    }
  }

  const roseZ = DETAIL_LIFT_MM;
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
  const roseInterior = point(params.rose_x, 0, -1);
  for (let i = 0; i < roseSegments; i += 1) {
    const a = rose.points[i];
    const b = rose.points[i + 1];
    const c = roseInner.points[i + 1];
    const d = roseInner.points[i];
    if (a === undefined || b === undefined || c === undefined || d === undefined) {
      continue;
    }
    addFace(faces, [a, b, c, d], "rose", undefined, roseInterior);
  }
  details.push(roseInner);

  const bridgeZ = Math.max(params.bridge_height * 0.35, 2.2);
  const bridgeVerts: Point3D[] = [
    point(params.bridge_tail_x, params.bridge_bass_y, bridgeZ),
    point(params.bridge_neck_x, params.bridge_bass_y, bridgeZ),
    point(params.bridge_neck_x, params.bridge_treble_end_y, bridgeZ),
    point(params.bridge_tail_x, params.bridge_treble_end_y, bridgeZ),
  ];
  addFace(
    faces,
    bridgeVerts,
    "bridge",
    undefined,
    point(params.bridge_x, params.bridge_y, 0),
  );
  const bridge: Polyline3D = {
    points: [...bridgeVerts, bridgeVerts[0] ?? point(0, 0, 0)],
    part: "bridge",
    closed: true,
  };

  const nutYs = safeNutStrings(params);
  const bridgeYs = safeBridgeYs(params);
  const stringCount = Math.min(nutYs.length, bridgeYs.length);
  for (let i = 0; i < stringCount; i += 1) {
    const nutY = nutYs[i];
    const bridgeY = bridgeYs[i];
    if (nutY === undefined || bridgeY === undefined) {
      continue;
    }
    details.push(
      edgeLoop(
        [
          point(params.string_bridge_x, bridgeY, bridgeZ + 0.35),
          point(params.string_nut_x, nutY, STRING_LIFT_MM + params.nut_height),
        ],
        "string",
      ),
    );
  }

  const splitPlane: ShadedFace[] = [];
  if (evaluation.centrelineSplit === true) {
    const splitVerts: Point3D[] = [
      point(0, 0, 0.6),
      point(params.body_length + Math.max(params.bowl_tip_run, 0), 0, 0.6),
      point(params.body_length + Math.max(params.bowl_tip_run, 0), 0, -depth),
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

  const boundPoints = [
    ...collectFacePoints(faces),
    ...collectPolylinePoints(ribs),
    ...outline.points,
    ...rose.points,
    ...bridge.points,
    ...collectPolylinePoints(details),
  ];

  return {
    faces,
    ribs,
    outline,
    rose,
    bridge,
    details,
    splitPlane,
    ribCount,
    bowlDepthMm: depth,
    bounds: boundsOf(boundPoints),
    bodyBounds: boundsOf(collectFacePoints(bodyFaces)),
  };
}
