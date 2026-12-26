/**
 * Zero-dependency interactive 3D lute viewer.
 * HTML5 2D canvas, perspective projection, painter's algorithm, DPR scaling.
 *
 * World is right-handed Z-up: +X toward the nut, +Z above the soundboard.
 * Camera presets look down onto the deck (Top), along −Y at the XZ profile
 * (Side), and up from the bowl (Back).
 */
import type { BodyPartTag, LuteBodyMesh, Point3D, ShadedFace } from "../engine";

export type CameraPreset = "three-quarter" | "top" | "side" | "back" | "reset";

export interface Body3dCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

export interface Body3dView {
  readonly canvas: HTMLCanvasElement;
  setScene(mesh: LuteBodyMesh | undefined, ghost?: LuteBodyMesh): void;
  setPreset(preset: CameraPreset): void;
  zoomBy(factor: number): void;
  camera(): Body3dCamera;
  render(): void;
  dispose(): void;
}

const DEFAULT_CAMERA: Body3dCamera = {
  yaw: 0.78,
  pitch: 0.5,
  zoom: 1,
};

const PRESETS: Record<CameraPreset, Body3dCamera> = {
  "three-quarter": { ...DEFAULT_CAMERA },
  reset: { ...DEFAULT_CAMERA },
  top: { yaw: 0, pitch: Math.PI / 2, zoom: 1 },
  side: { yaw: 0, pitch: 0, zoom: 1 },
  back: { yaw: 0, pitch: -Math.PI / 2, zoom: 1 },
};

const PART_COLOR: Record<BodyPartTag, readonly [number, number, number]> = {
  soundboard: [212, 154, 86],
  bowl: [184, 122, 62],
  rib: [156, 98, 48],
  neck: [154, 96, 48],
  fretboard: [92, 54, 28],
  nut: [232, 214, 176],
  pegbox: [122, 74, 38],
  peg: [64, 40, 24],
  string: [236, 226, 196],
  rose: [240, 201, 138],
  bridge: [72, 44, 26],
  split: [224, 138, 109],
};

const LIGHT = normalize({ x: 0.35, y: -0.45, z: 0.82 });
const FRAME_FILL = 0.78;
const LINE_DEPTH_BIAS = 0.85;

function normalize(v: Point3D): Point3D {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function shade(
  rgb: readonly [number, number, number],
  normal: Point3D,
  ribIndex: number | undefined,
): string {
  const n = normalize(normal);
  const lambert = Math.max(0, n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z);
  const ribTint = ribIndex === undefined ? 1 : ribIndex % 2 === 0 ? 1 : 0.86;
  const k = (0.48 + 0.52 * lambert) * ribTint;
  const r = Math.round(clamp(rgb[0] * k, 0, 255));
  const g = Math.round(clamp(rgb[1] * k, 0, 255));
  const b = Math.round(clamp(rgb[2] * k, 0, 255));
  return `rgb(${r} ${g} ${b})`;
}

interface Projected {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface CameraSpace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly persp: number;
}

interface CameraRig {
  readonly eye: Point3D;
  readonly right: Point3D;
  readonly up: Point3D;
  readonly forward: Point3D;
  readonly target: Point3D;
  readonly focal: number;
  readonly span: number;
}

type DrawPrim =
  | { readonly kind: "face"; readonly face: ShadedFace; readonly depth: number }
  | {
      readonly kind: "line";
      readonly a: Point3D;
      readonly b: Point3D;
      readonly stroke: string;
      readonly width: number;
      readonly dash: readonly number[];
      readonly depth: number;
    };

function cross(a: Point3D, b: Point3D): Point3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function sub(a: Point3D, b: Point3D): Point3D {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Point3D, b: Point3D): Point3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v: Point3D, k: number): Point3D {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

function centroid(vertices: readonly Point3D[]): Point3D {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const vertex of vertices) {
    x += vertex.x;
    y += vertex.y;
    z += vertex.z;
  }
  const n = Math.max(vertices.length, 1);
  return { x: x / n, y: y / n, z: z / n };
}

function eyeDirection(yaw: number, pitch: number): Point3D {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    x: cp * Math.sin(yaw),
    y: -cp * Math.cos(yaw),
    z: sp,
  };
}

function cameraRig(mesh: LuteBodyMesh | undefined, camera: Body3dCamera): CameraRig {
  const bounds = mesh?.bounds;
  const target =
    bounds === undefined
      ? { x: 0, y: 0, z: 0 }
      : {
          x: (bounds.min.x + bounds.max.x) / 2,
          y: (bounds.min.y + bounds.max.y) / 2,
          z: (bounds.min.z + bounds.max.z) / 2,
        };
  const span =
    bounds === undefined
      ? 400
      : Math.max(bounds.size.x, bounds.size.y, bounds.size.z, 1);
  const distance = span * 2.6;
  const dir = eyeDirection(camera.yaw, camera.pitch);
  const eye = add(target, scale(dir, distance));
  const forward = normalize(sub(target, eye));
  const worldUp = { x: 0, y: 0, z: 1 };
  let right = cross(forward, worldUp);
  if (Math.hypot(right.x, right.y, right.z) < 1e-8) {
    right = { x: Math.cos(camera.yaw), y: Math.sin(camera.yaw), z: 0 };
    if (camera.pitch < 0) {
      right = { x: Math.cos(camera.yaw), y: -Math.sin(camera.yaw), z: 0 };
    }
  }
  right = normalize(right);
  const up = normalize(cross(right, forward));
  return {
    eye,
    right,
    up,
    forward,
    target,
    focal: span * 2.4,
    span,
  };
}

function toCamera(rig: CameraRig, p: Point3D): CameraSpace {
  const rel = sub(p, rig.eye);
  const x = dot(rel, rig.right);
  const y = dot(rel, rig.up);
  const z = dot(rel, rig.forward);
  const persp = rig.focal / Math.max(rig.focal + z, rig.focal * 0.2);
  return { x, y, z, persp };
}

function framingPoints(mesh: LuteBodyMesh): Point3D[] {
  const points: Point3D[] = [
    ...mesh.outline.points,
    ...mesh.rose.points,
    ...mesh.bridge.points,
  ];
  for (const rib of mesh.ribs) {
    points.push(...rib.points);
  }
  for (const line of mesh.details) {
    points.push(...line.points);
  }
  if (points.length === 0) {
    const { min, max } = mesh.bounds;
    points.push(min, max);
  }
  return points;
}

export function createBody3dView(host: HTMLElement): Body3dView {
  const canvas = document.createElement("canvas");
  canvas.id = "body3d-canvas";
  canvas.dataset.testid = "body3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.tabIndex = 0;
  host.append(canvas);

  let mesh: LuteBodyMesh | undefined;
  let ghost: LuteBodyMesh | undefined;
  let camera: Body3dCamera = { ...DEFAULT_CAMERA };
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let disposed = false;

  function syncCanvasSize(): { width: number; height: number; dpr: number } {
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    const cssWidth = Math.max(host.clientWidth, 280);
    const cssHeight = Math.max(host.clientHeight, 280);
    const width = Math.round(cssWidth * dpr);
    const height = Math.round(cssHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    canvas.dataset.yaw = camera.yaw.toFixed(4);
    canvas.dataset.pitch = camera.pitch.toFixed(4);
    canvas.dataset.zoom = camera.zoom.toFixed(4);
    canvas.dataset.ribCount = String(mesh?.ribCount ?? 0);
    canvas.dataset.bowlDepth = String(mesh?.bowlDepthMm ?? 0);
    return { width, height, dpr };
  }

  function projectFactory(
    width: number,
    height: number,
  ): { project: (p: Point3D) => Projected; rig: CameraRig } {
    const rig = cameraRig(mesh, camera);
    const samples = mesh === undefined ? [] : framingPoints(mesh);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const sample of samples) {
      const cam = toCamera(rig, sample);
      const px = cam.x * cam.persp;
      const py = cam.y * cam.persp;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-6);
    const fit =
      samples.length === 0
        ? (Math.min(width, height) * FRAME_FILL) / 400
        : Math.min((width * FRAME_FILL) / spanX, (height * FRAME_FILL) / spanY);
    const scalePx = fit * camera.zoom;
    const midX = Number.isFinite(minX) ? (minX + maxX) / 2 : 0;
    const midY = Number.isFinite(minY) ? (minY + maxY) / 2 : 0;

    return {
      rig,
      project: (p: Point3D): Projected => {
        const cam = toCamera(rig, p);
        return {
          x: width / 2 + (cam.x * cam.persp - midX) * scalePx,
          y: height / 2 - (cam.y * cam.persp - midY) * scalePx,
          z: cam.z,
        };
      },
    };
  }

  function faceDepth(face: ShadedFace, project: (p: Point3D) => Projected): number {
    let sum = 0;
    for (const vertex of face.vertices) {
      sum += project(vertex).z;
    }
    return sum / Math.max(face.vertices.length, 1);
  }

  function isFrontFacing(face: ShadedFace, eye: Point3D): boolean {
    if (face.part === "split") {
      return true;
    }
    const toEye = sub(eye, centroid(face.vertices));
    return dot(face.normal, toEye) > 1e-8;
  }

  function pushPolyline(
    prims: DrawPrim[],
    project: (p: Point3D) => Projected,
    points: readonly Point3D[],
    stroke: string,
    width: number,
    dash: readonly number[] = [],
    closed = false,
  ): void {
    if (points.length < 2) {
      return;
    }
    const last = closed ? points.length : points.length - 1;
    for (let i = 0; i < last; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if (a === undefined || b === undefined) {
        continue;
      }
      const za = project(a).z;
      const zb = project(b).z;
      prims.push({
        kind: "line",
        a,
        b,
        stroke,
        width,
        dash,
        depth: (za + zb) / 2 - LINE_DEPTH_BIAS,
      });
    }
  }

  function render(): void {
    if (disposed) {
      return;
    }
    const { width, height, dpr } = syncCanvasSize();
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#100e0b";
    ctx.fillRect(0, 0, width, height);

    if (mesh === undefined) {
      canvas.setAttribute("aria-label", "3D lute view unavailable");
      return;
    }

    canvas.setAttribute(
      "aria-label",
      `3D lute body, ${mesh.ribCount} ribs, bowl depth ${mesh.bowlDepthMm.toFixed(1)} mm`,
    );

    const { project, rig } = projectFactory(width, height);
    const prims: DrawPrim[] = [];

    const soundboardFaces = mesh.faces.filter(
      (face) => face.part === "soundboard" && isFrontFacing(face, rig.eye),
    );
    if (soundboardFaces.length > 0 && mesh.outline.points.length >= 3) {
      const deck: ShadedFace = {
        vertices: mesh.outline.points,
        normal: { x: 0, y: 0, z: 1 },
        part: "soundboard",
      };
      prims.push({ kind: "face", face: deck, depth: faceDepth(deck, project) });
    }

    for (const face of mesh.faces) {
      if (face.vertices.length < 3 || face.part === "soundboard") {
        continue;
      }
      if (!isFrontFacing(face, rig.eye)) {
        continue;
      }
      prims.push({ kind: "face", face, depth: faceDepth(face, project) });
    }

    const edge = Math.max(dpr * 1.15, 1.1);
    pushPolyline(prims, project, mesh.outline.points, "#f0d7b0", edge, [], true);
    for (const rib of mesh.ribs) {
      pushPolyline(
        prims,
        project,
        rib.points,
        "rgba(240, 215, 176, 0.85)",
        edge * 0.85,
      );
    }
    pushPolyline(prims, project, mesh.rose.points, "#f0c98a", edge, [], true);
    pushPolyline(prims, project, mesh.bridge.points, "#e8c99a", edge, [], true);
    for (const line of mesh.details) {
      const stroke =
        line.part === "string"
          ? "rgba(236, 226, 196, 0.92)"
          : line.part === "peg"
            ? "#d7b48a"
            : line.part === "fretboard"
              ? "rgba(240, 215, 176, 0.7)"
              : line.part === "nut"
                ? "#f3e6c8"
                : "#e6c79a";
      const lineWidth =
        line.part === "string"
          ? edge * 0.55
          : line.part === "peg"
            ? edge * 0.9
            : edge * 0.8;
      pushPolyline(
        prims,
        project,
        line.points,
        stroke,
        lineWidth,
        [],
        line.closed === true,
      );
    }
    for (const face of mesh.splitPlane) {
      pushPolyline(
        prims,
        project,
        face.vertices,
        "#e08a6d",
        edge,
        [7 * dpr, 4 * dpr],
        true,
      );
    }

    prims.sort((a, b) => b.depth - a.depth);

    for (const prim of prims) {
      if (prim.kind === "face") {
        const face = prim.face;
        ctx.beginPath();
        const first = project(face.vertices[0] ?? { x: 0, y: 0, z: 0 });
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < face.vertices.length; i += 1) {
          const vertex = face.vertices[i];
          if (vertex === undefined) {
            continue;
          }
          const q = project(vertex);
          ctx.lineTo(q.x, q.y);
        }
        ctx.closePath();
        if (face.part === "split") {
          ctx.fillStyle = "rgba(224, 138, 109, 0.28)";
        } else {
          ctx.fillStyle = shade(PART_COLOR[face.part], face.normal, face.ribIndex);
        }
        ctx.fill();
        if (face.part === "bowl" || face.part === "pegbox" || face.part === "neck") {
          ctx.strokeStyle = "rgba(42, 26, 14, 0.28)";
          ctx.lineWidth = Math.max(dpr * 0.5, 0.5);
          ctx.stroke();
        }
        continue;
      }
      const a = project(prim.a);
      const b = project(prim.b);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = prim.stroke;
      ctx.lineWidth = prim.width;
      ctx.setLineDash([...prim.dash]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (ghost !== undefined) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      const ghostEdge = edge;
      const drawGhost = (points: readonly Point3D[], color: string, width: number) => {
        if (points.length < 2) {
          return;
        }
        ctx.beginPath();
        const first = project(points[0] ?? { x: 0, y: 0, z: 0 });
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < points.length; i += 1) {
          const p = points[i];
          if (p === undefined) {
            continue;
          }
          const q = project(p);
          ctx.lineTo(q.x, q.y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash([8 * dpr, 5 * dpr]);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawGhost(ghost.outline.points, "rgba(240, 201, 138, 0.9)", ghostEdge);
      for (const rib of ghost.ribs) {
        drawGhost(rib.points, "rgba(240, 201, 138, 0.45)", ghostEdge * 0.7);
      }
      ctx.restore();
    }
  }

  function onPointerDown(event: PointerEvent): void {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!dragging) {
      return;
    }
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    camera = {
      ...camera,
      yaw: camera.yaw - dx * 0.01,
      pitch: clamp(camera.pitch + dy * 0.01, -Math.PI / 2, Math.PI / 2),
    };
    render();
  }

  function onPointerUp(event: PointerEvent): void {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.92 : 1.08;
    camera = { ...camera, zoom: clamp(camera.zoom * factor, 0.35, 3.2) };
    render();
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === "+" || event.key === "=") {
      camera = { ...camera, zoom: clamp(camera.zoom * 1.08, 0.35, 3.2) };
      render();
    } else if (event.key === "-" || event.key === "_") {
      camera = { ...camera, zoom: clamp(camera.zoom * 0.92, 0.35, 3.2) };
      render();
    }
  }

  const resize = new ResizeObserver(() => {
    render();
  });
  resize.observe(host);

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKey);

  return {
    canvas,
    setScene(next, nextGhost) {
      mesh = next;
      ghost = nextGhost;
      render();
    },
    setPreset(preset) {
      camera = { ...PRESETS[preset] };
      render();
    },
    zoomBy(factor) {
      camera = { ...camera, zoom: clamp(camera.zoom * factor, 0.35, 3.2) };
      render();
    },
    camera() {
      return { ...camera };
    },
    render,
    dispose() {
      disposed = true;
      resize.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("keydown", onKey);
      canvas.remove();
    },
  };
}
