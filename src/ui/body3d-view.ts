/**
 * Interactive 3D lute viewer using Three.js WebGL.
 *
 * World is right-handed Z-up: +X toward the nut, +Z above the soundboard.
 * Camera presets look down onto the deck (Top), along −Y at the XZ profile
 * (Side), and up from the bowl (Back).
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { LuteBodyMesh, Point3D } from "../engine";
import {
  buildGhostThreeGroup,
  buildLuteThreeGroup,
  disposeObject3D,
} from "./body3d-scene";

export type CameraPreset = "three-quarter" | "top" | "side" | "back" | "reset";

export interface Body3dCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

export interface Body3dView {
  readonly canvas: HTMLCanvasElement;
  setScene(mesh: LuteBodyMesh | undefined, ghost?: LuteBodyMesh): void;
  setCadGroup(group: THREE.Group | undefined): void;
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

const FRAME_FILL = 0.8;
const CAD_FRAME_FILL = 0.78;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 3.2;
const BACKGROUND = 0x100e0b;
const FOV_DEG = 36;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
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

function boundsCenter(mesh: LuteBodyMesh | undefined): THREE.Vector3 {
  if (mesh === undefined) {
    return new THREE.Vector3(0, 0, 0);
  }
  const { min, max } = mesh.bounds;
  return new THREE.Vector3(
    (min.x + max.x) / 2,
    (min.y + max.y) / 2,
    (min.z + max.z) / 2,
  );
}

function framingPoints(mesh: LuteBodyMesh): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const push = (point: Point3D) => {
    points.push(new THREE.Vector3(point.x, point.y, point.z));
  };
  for (const point of mesh.outline.points) {
    push(point);
  }
  for (const rib of mesh.ribs) {
    for (const point of rib.points) {
      push(point);
    }
  }
  for (const point of mesh.rose.points) {
    push(point);
  }
  for (const point of mesh.bridge.points) {
    push(point);
  }
  for (const line of mesh.details) {
    for (const point of line.points) {
      push(point);
    }
  }
  if (points.length === 0) {
    const { min, max } = mesh.bounds;
    push(min);
    push(max);
  }
  return points;
}

function boxCenter(box: THREE.Box3): THREE.Vector3 {
  return box.getCenter(new THREE.Vector3());
}

function boxCorners(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  return [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];
}

function framingDistanceFromPoints(
  target: THREE.Vector3,
  points: readonly THREE.Vector3[],
  yaw: number,
  pitch: number,
  aspect: number,
  fill: number,
): number {
  const dir = eyeDirection(yaw, pitch);
  const eye = target
    .clone()
    .add(new THREE.Vector3(dir.x, dir.y, dir.z).multiplyScalar(1000));
  const forward = target.clone().sub(eye).normalize();
  const worldUp = new THREE.Vector3(0, 0, 1);
  let right = new THREE.Vector3().crossVectors(forward, worldUp);
  if (right.lengthSq() < 1e-10) {
    right = new THREE.Vector3(Math.cos(yaw), Math.sin(yaw), 0);
    if (pitch < 0) {
      right = new THREE.Vector3(Math.cos(yaw), -Math.sin(yaw), 0);
    }
  }
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  let maxX = 1e-6;
  let maxY = 1e-6;
  for (const corner of points) {
    const rel = corner.clone().sub(target);
    maxX = Math.max(maxX, Math.abs(rel.dot(right)));
    maxY = Math.max(maxY, Math.abs(rel.dot(up)));
  }
  const vFov = (FOV_DEG * Math.PI) / 180;
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.2));
  const distY = maxY / Math.tan(vFov / 2);
  const distX = maxX / Math.tan(hFov / 2);
  return Math.max(distX, distY, 1) / fill;
}

function framingDistance(
  mesh: LuteBodyMesh | undefined,
  yaw: number,
  pitch: number,
  aspect: number,
): number {
  if (mesh === undefined) {
    return 900;
  }
  return framingDistanceFromPoints(
    boundsCenter(mesh),
    framingPoints(mesh),
    yaw,
    pitch,
    aspect,
    FRAME_FILL,
  );
}

function framingDistanceForCad(
  box: THREE.Box3,
  yaw: number,
  pitch: number,
  aspect: number,
): number {
  return framingDistanceFromPoints(
    boxCenter(box),
    boxCorners(box),
    yaw,
    pitch,
    aspect,
    CAD_FRAME_FILL,
  );
}

function cameraFromPose(
  position: THREE.Vector3,
  target: THREE.Vector3,
  fitDistance: number,
): Body3dCamera {
  const offset = position.clone().sub(target);
  const radius = Math.max(offset.length(), 1e-6);
  const pitch = Math.asin(clamp(offset.z / radius, -1, 1));
  const yaw = Math.atan2(offset.x, -offset.y);
  const zoom = clamp(fitDistance / radius, MIN_ZOOM, MAX_ZOOM);
  return { yaw, pitch, zoom };
}

function applyCanvasChrome(
  canvas: HTMLCanvasElement,
  mesh: LuteBodyMesh | undefined,
  camera: Body3dCamera,
  renderMode: "stl" | "parametric",
): void {
  canvas.dataset.yaw = camera.yaw.toFixed(4);
  canvas.dataset.pitch = camera.pitch.toFixed(4);
  canvas.dataset.zoom = camera.zoom.toFixed(4);
  canvas.dataset.ribCount = String(mesh?.ribCount ?? 0);
  canvas.dataset.bowlDepth = String(mesh?.bowlDepthMm ?? 0);
  canvas.dataset.renderMode = renderMode;
  if (mesh === undefined) {
    canvas.setAttribute("aria-label", "3D lute view unavailable");
    return;
  }
  canvas.setAttribute(
    "aria-label",
    `3D lute body, ${mesh.ribCount} ribs, bowl depth ${mesh.bowlDepthMm.toFixed(1)} mm`,
  );
}

function createFallbackView(host: HTMLElement): Body3dView {
  const canvas = document.createElement("canvas");
  canvas.id = "body3d-canvas";
  canvas.dataset.testid = "body3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.tabIndex = 0;
  host.append(canvas);

  let mesh: LuteBodyMesh | undefined;
  let camera: Body3dCamera = { ...DEFAULT_CAMERA };

  function paint(): void {
    const cssWidth = Math.max(host.clientWidth, 280);
    const cssHeight = Math.max(host.clientHeight, 280);
    canvas.width = cssWidth;
    canvas.height = cssHeight;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    applyCanvasChrome(canvas, mesh, camera, "parametric");
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }
    ctx.fillStyle = "#100e0b";
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    ctx.fillStyle = "#cbbba4";
    ctx.font = "16px sans-serif";
    ctx.fillText("3D view unavailable (WebGL failed to start)", 16, 32);
  }

  paint();
  return {
    canvas,
    setScene(next) {
      mesh = next;
      paint();
    },
    setCadGroup() {
      paint();
    },
    setPreset(preset) {
      camera = { ...PRESETS[preset] };
      paint();
    },
    zoomBy(factor) {
      camera = { ...camera, zoom: clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM) };
      paint();
    },
    camera() {
      return { ...camera };
    },
    render: paint,
    dispose() {
      canvas.remove();
    },
  };
}

function addLights(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight(0xffe6c4, 0x2a1c12, 0.72);
  hemi.position.set(0, 0, 1);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff1d6, 1.35);
  key.position.set(280, -420, 520);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd7c2a4, 0.48);
  fill.position.set(-360, 260, 180);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xf0c98a, 0.38);
  rim.position.set(-120, -80, -340);
  scene.add(rim);
}

export function createBody3dView(host: HTMLElement): Body3dView {
  const canvas = document.createElement("canvas");
  canvas.id = "body3d-canvas";
  canvas.dataset.testid = "body3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.tabIndex = 0;
  host.append(canvas);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
  } catch {
    canvas.remove();
    return createFallbackView(host);
  }

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(BACKGROUND, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  addLights(scene);

  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 1, 8000);
  camera.up.set(0, 0, 1);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.enableZoom = true;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.minDistance = 40;
  controls.maxDistance = 6000;

  let mesh: LuteBodyMesh | undefined;
  let luteGroup: THREE.Group | undefined;
  let ghostGroup: THREE.Group | undefined;
  let cadGroup: THREE.Group | undefined;
  let cadBounds: THREE.Box3 | undefined;
  let reported: Body3dCamera = { ...DEFAULT_CAMERA };
  let fitDistance = 900;
  let disposed = false;
  let frame = 0;
  let applyingPreset = false;
  let poseLocked = true;

  function showingCad(): boolean {
    return cadGroup !== undefined;
  }

  function renderMode(): "stl" | "parametric" {
    return showingCad() ? "stl" : "parametric";
  }

  function activeTarget(): THREE.Vector3 {
    if (cadBounds !== undefined) {
      return boxCenter(cadBounds);
    }
    return boundsCenter(mesh);
  }

  function hostSize(): { width: number; height: number } {
    return {
      width: Math.max(host.clientWidth, 280),
      height: Math.max(host.clientHeight, 280),
    };
  }

  function syncSize(): void {
    const { width, height } = hostSize();
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }

  function refreshFitDistance(): void {
    fitDistance =
      cadBounds === undefined
        ? framingDistance(mesh, reported.yaw, reported.pitch, camera.aspect)
        : framingDistanceForCad(cadBounds, reported.yaw, reported.pitch, camera.aspect);
    controls.minDistance = fitDistance / MAX_ZOOM;
    controls.maxDistance = fitDistance / MIN_ZOOM;
  }

  function placeCamera(pose: Body3dCamera): void {
    const target = activeTarget();
    refreshFitDistance();
    const distance = fitDistance / clamp(pose.zoom, MIN_ZOOM, MAX_ZOOM);
    const dir = eyeDirection(pose.yaw, pose.pitch);
    camera.up.set(0, 0, 1);
    camera.position.set(
      target.x + dir.x * distance,
      target.y + dir.y * distance,
      target.z + dir.z * distance,
    );
    controls.target.copy(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    controls.update();
  }

  function syncChrome(): void {
    applyCanvasChrome(canvas, mesh, reported, renderMode());
  }

  function syncCadVisibility(): void {
    if (luteGroup !== undefined) {
      luteGroup.visible = !showingCad();
    }
    if (cadGroup !== undefined) {
      cadGroup.visible = true;
    }
  }

  function reframeKeepingZoom(): void {
    refreshFitDistance();
    const distance = fitDistance / clamp(reported.zoom, MIN_ZOOM, MAX_ZOOM);
    const offset = camera.position.clone().sub(controls.target);
    if (offset.lengthSq() > 1e-10) {
      offset.setLength(distance);
      camera.position.copy(controls.target).add(offset);
    } else {
      placeCamera(reported);
    }
    controls.target.copy(activeTarget());
  }

  function draw(): void {
    if (disposed) {
      return;
    }
    renderer.render(scene, camera);
    syncChrome();
  }

  function tick(): void {
    if (disposed) {
      return;
    }
    frame = requestAnimationFrame(tick);
    controls.update();
    if (!poseLocked) {
      reported = cameraFromPose(camera.position, controls.target, fitDistance);
    }
    draw();
  }

  function replaceGroup(
    current: THREE.Group | undefined,
    next: THREE.Group | undefined,
  ): THREE.Group | undefined {
    if (current !== undefined) {
      scene.remove(current);
      disposeObject3D(current);
    }
    if (next !== undefined) {
      scene.add(next);
    }
    return next;
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === "+" || event.key === "=") {
      zoomBy(1.08);
    } else if (event.key === "-" || event.key === "_") {
      zoomBy(0.92);
    }
  }

  function zoomBy(factor: number): void {
    const nextZoom = clamp(reported.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const distance = fitDistance / nextZoom;
    const offset = camera.position.clone().sub(controls.target);
    if (offset.lengthSq() < 1e-10) {
      offset.set(0, -1, 0);
    }
    offset.setLength(distance);
    camera.position.copy(controls.target).add(offset);
    poseLocked = false;
    reported = { ...reported, zoom: nextZoom };
    controls.update();
    draw();
  }

  const resize = new ResizeObserver(() => {
    syncSize();
    draw();
  });
  resize.observe(host);

  controls.addEventListener("start", () => {
    poseLocked = false;
  });
  controls.addEventListener("change", () => {
    if (applyingPreset || poseLocked) {
      return;
    }
    reported = cameraFromPose(camera.position, controls.target, fitDistance);
    syncChrome();
  });
  controls.addEventListener("end", () => {
    if (!poseLocked) {
      reported = cameraFromPose(camera.position, controls.target, fitDistance);
    }
    syncChrome();
  });

  canvas.addEventListener("keydown", onKey);

  syncSize();
  placeCamera(reported);
  syncChrome();
  tick();

  return {
    canvas,
    setScene(next, nextGhost) {
      mesh = next;
      luteGroup = replaceGroup(
        luteGroup,
        next === undefined ? undefined : buildLuteThreeGroup(next),
      );
      ghostGroup = replaceGroup(
        ghostGroup,
        nextGhost === undefined ? undefined : buildGhostThreeGroup(nextGhost),
      );
      syncCadVisibility();
      reframeKeepingZoom();
      syncChrome();
      draw();
    },
    setCadGroup(group) {
      if (cadGroup !== undefined && cadGroup !== group) {
        scene.remove(cadGroup);
      }
      cadGroup = group;
      cadBounds = undefined;
      if (group !== undefined) {
        group.updateMatrixWorld(true);
        cadBounds = new THREE.Box3().setFromObject(group);
        if (group.parent !== scene) {
          scene.add(group);
        }
      }
      syncCadVisibility();
      reframeKeepingZoom();
      syncChrome();
      draw();
    },
    setPreset(preset) {
      applyingPreset = true;
      poseLocked = true;
      reported = { ...PRESETS[preset] };
      placeCamera(reported);
      applyingPreset = false;
      syncChrome();
      draw();
    },
    zoomBy,
    camera() {
      return { ...reported };
    },
    render() {
      syncSize();
      draw();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      canvas.removeEventListener("keydown", onKey);
      controls.dispose();
      if (luteGroup !== undefined) {
        scene.remove(luteGroup);
        disposeObject3D(luteGroup);
      }
      if (ghostGroup !== undefined) {
        scene.remove(ghostGroup);
        disposeObject3D(ghostGroup);
      }
      if (cadGroup !== undefined) {
        scene.remove(cadGroup);
      }
      renderer.dispose();
      canvas.remove();
    },
  };
}
