/**
 * Zero-dependency interactive 3D lute viewer.
 * HTML5 2D canvas, perspective projection, painter's algorithm, DPR scaling.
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
  yaw: 0.72,
  pitch: 0.46,
  zoom: 1,
};

const PRESETS: Record<CameraPreset, Body3dCamera> = {
  "three-quarter": { ...DEFAULT_CAMERA },
  reset: { ...DEFAULT_CAMERA },
  top: { yaw: 0, pitch: 1.42, zoom: 1 },
  side: { yaw: Math.PI / 2, pitch: 0.12, zoom: 1 },
  back: { yaw: Math.PI, pitch: 0.38, zoom: 1 },
};

const PART_COLOR: Record<BodyPartTag, readonly [number, number, number]> = {
  soundboard: [212, 154, 86],
  bowl: [184, 122, 62],
  rib: [156, 98, 48],
  neck: [154, 96, 48],
  pegbox: [122, 74, 38],
  rose: [240, 201, 138],
  bridge: [72, 44, 26],
  split: [224, 138, 109],
};

const LIGHT = normalize({ x: 0.35, y: -0.45, z: 0.82 });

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

  function projectFactory(width: number, height: number): (p: Point3D) => Projected {
    const bounds = mesh?.bounds;
    const cx = bounds === undefined ? 0 : (bounds.min.x + bounds.max.x) / 2;
    const cy = bounds === undefined ? 0 : (bounds.min.y + bounds.max.y) / 2;
    const cz = bounds === undefined ? 0 : (bounds.min.z + bounds.max.z) / 2;
    const span =
      bounds === undefined
        ? 400
        : Math.max(bounds.size.x, bounds.size.y, bounds.size.z, 1);
    const cyaw = Math.cos(camera.yaw);
    const syaw = Math.sin(camera.yaw);
    const cp = Math.cos(camera.pitch);
    const sp = Math.sin(camera.pitch);
    const scale = ((Math.min(width, height) * 0.92) / span) * camera.zoom;
    const focal = span * 2.4;

    return (p: Point3D): Projected => {
      const x0 = p.x - cx;
      const y0 = p.y - cy;
      const z0 = p.z - cz;
      const x1 = x0 * cyaw - y0 * syaw;
      const y1 = x0 * syaw + y0 * cyaw;
      const y2 = y1 * cp - z0 * sp;
      const z2 = y1 * sp + z0 * cp;
      const persp = focal / (focal + z2 + span);
      return {
        x: width / 2 + x1 * scale * persp,
        y: height / 2 - y2 * scale * persp,
        z: z2,
      };
    };
  }

  function drawPolyline(
    ctx: CanvasRenderingContext2D,
    project: (p: Point3D) => Projected,
    points: readonly Point3D[],
    stroke: string,
    width: number,
    dash: readonly number[] = [],
  ): void {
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
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash([...dash]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function faceDepth(face: ShadedFace, project: (p: Point3D) => Projected): number {
    let sum = 0;
    for (const vertex of face.vertices) {
      sum += project(vertex).z;
    }
    return sum / Math.max(face.vertices.length, 1);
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

    const project = projectFactory(width, height);
    const faces = [...mesh.faces].sort(
      (a, b) => faceDepth(b, project) - faceDepth(a, project),
    );

    for (const face of faces) {
      if (face.vertices.length < 3) {
        continue;
      }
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
      if (face.part === "bowl") {
        ctx.strokeStyle = "rgba(42, 26, 14, 0.28)";
        ctx.lineWidth = Math.max(dpr * 0.5, 0.5);
        ctx.stroke();
      }
    }

    const edge = Math.max(dpr * 1.15, 1.1);
    drawPolyline(ctx, project, mesh.outline.points, "#f0d7b0", edge);
    for (const rib of mesh.ribs) {
      drawPolyline(ctx, project, rib.points, "rgba(240, 215, 176, 0.85)", edge * 0.85);
    }
    drawPolyline(ctx, project, mesh.rose.points, "#f0c98a", edge);
    drawPolyline(ctx, project, mesh.bridge.points, "#e8c99a", edge);
    for (const face of mesh.splitPlane) {
      drawPolyline(ctx, project, face.vertices, "#e08a6d", edge, [7 * dpr, 4 * dpr]);
    }

    if (ghost !== undefined) {
      drawPolyline(
        ctx,
        project,
        ghost.outline.points,
        "rgba(240, 201, 138, 0.9)",
        edge,
        [8 * dpr, 5 * dpr],
      );
      for (const rib of ghost.ribs) {
        drawPolyline(
          ctx,
          project,
          rib.points,
          "rgba(240, 201, 138, 0.45)",
          edge * 0.7,
          [6 * dpr, 4 * dpr],
        );
      }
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
      yaw: camera.yaw + dx * 0.01,
      pitch: clamp(camera.pitch + dy * 0.01, -1.45, 1.45),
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
