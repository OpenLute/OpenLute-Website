/**
 * OpenLute STL preset packs: manifest fetch, URL helpers, and exact-preset
 * matching for the CAD viewer / download panel. `scripts/fetch-presets.mjs`
 * writes the packs and their manifest from the pinned OpenLute commit.
 *
 * Asset paths are resolved against Vite `BASE_URL` (`/` on
 * openlute.com), so a `VITE_BASE_PATH` subpath build also works.
 */
import { canonicalPresetName } from "../engine";
import type { BodyPartTag, PartBox } from "../engine";

export const PRESET_IDS = ["r7", "r8", "r6-travel", "r7-travel", "r7-slim"] as const;

export type PresetId = (typeof PRESET_IDS)[number];

export interface PresetPartAsset {
  readonly id: string;
  readonly label: string;
  readonly partTag: BodyPartTag;
  readonly file: string;
  readonly sizeBytes: number;
  /** Convex outline on the print bed, in mm, as the part lies in its STL. */
  readonly outline: readonly (readonly [number, number])[];
  /** Its real shape from above: closed loops for the edge and every hole. */
  readonly shape: readonly (readonly (readonly [number, number])[])[];
  readonly heightMm: number;
}

export interface PresetMeshPack {
  readonly presetId: PresetId;
  readonly label: string;
  /** One preset can come in several layouts, e.g. `full` and `split`. */
  readonly layoutId: string;
  readonly layoutLabel: string;
  /** Smallest square print bed the parts fit, in mm. */
  readonly bedMm: number;
  readonly printed: boolean;
  /** Build status in plain words. */
  readonly status: string;
  /** OpenLute folder the files came from, at the pinned commit. */
  readonly source: string;
  readonly license: string;
  readonly zipFile: string;
  readonly zipSizeBytes: number;
  readonly parts: readonly PresetPartAsset[];
}

export interface PresetMeshManifest {
  readonly presets: Partial<Record<PresetId, readonly PresetMeshPack[]>>;
}

export interface PresetMatchState {
  readonly preset: string;
  readonly overrides: Readonly<Record<string, number>>;
}

const PRESET_ID_SET = new Set<string>(PRESET_IDS);

const BODY_PART_TAGS = new Set<string>([
  "soundboard",
  "bowl",
  "rib",
  "neck",
  "fretboard",
  "nut",
  "pegbox",
  "peg",
  "string",
  "rose",
  "bridge",
  "split",
]);

let manifestPromise: Promise<PresetMeshManifest> | undefined;

export function isPresetId(value: string): value is PresetId {
  return PRESET_ID_SET.has(value);
}

/** Map a session preset name (`R7`, `R6-travel`) onto a manifest id. */
export function presetIdFromName(name: string): PresetId | undefined {
  const id = canonicalPresetName(name).toLowerCase();
  return isPresetId(id) ? id : undefined;
}

export function viteBaseUrl(): string {
  return import.meta.env.BASE_URL;
}

export function withTrailingSlash(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
}

/**
 * Resolve a path under `presets/` against the Vite base URL.
 * `relativePath` is either `manifest.json` or a pack file such as
 * `r7/R7_BowlBottom.stl`.
 */
export function presetAssetUrl(
  relativePath: string,
  baseUrl: string = viteBaseUrl(),
): string {
  const trimmed = relativePath.replace(/^\/+/, "");
  return `${withTrailingSlash(baseUrl)}presets/${encodeURI(trimmed)}`;
}

export function presetManifestUrl(baseUrl: string = viteBaseUrl()): string {
  return presetAssetUrl("manifest.json", baseUrl);
}

/**
 * True when the session is sitting on `presetId` with zero user tweaks, so
 * the baked FreeCAD STL assembly is a faithful preview of the current build.
 */
export function isExactPresetMatch(
  state: PresetMatchState,
  presetId: PresetId,
): boolean {
  if (presetIdFromName(state.preset) !== presetId) {
    return false;
  }
  return Object.keys(state.overrides).length === 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`preset manifest missing string ${key}`);
  }
  return value;
}

function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`preset manifest missing non-negative number ${key}`);
  }
  return value;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    throw new Error(`preset manifest missing boolean ${key}`);
  }
  return value;
}

function readOutline(value: unknown): readonly (readonly [number, number])[] {
  if (!Array.isArray(value) || value.length < 3) {
    throw new Error("preset manifest part needs an outline");
  }
  return value.map((point: unknown) => {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) {
      throw new Error("preset manifest outline needs [x, y] points");
    }
    return [point[0], point[1]] as [number, number];
  });
}

function readShape(value: unknown): PresetPartAsset["shape"] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("preset manifest part needs a shape");
  }
  return value.map(readOutline);
}

function parsePart(value: unknown): PresetPartAsset {
  if (!isRecord(value)) {
    throw new Error("preset manifest part must be an object");
  }
  const partTag = readString(value, "partTag");
  if (!BODY_PART_TAGS.has(partTag)) {
    throw new Error(`preset manifest unknown partTag ${partTag}`);
  }
  return {
    id: readString(value, "id"),
    label: readString(value, "label"),
    partTag: partTag as BodyPartTag,
    file: readString(value, "file"),
    sizeBytes: readNumber(value, "sizeBytes"),
    outline: readOutline(value.outline),
    shape: readShape(value.shape),
    heightMm: readNumber(value, "heightMm"),
  };
}

function parsePack(presetId: PresetId, value: unknown): PresetMeshPack {
  if (!isRecord(value)) {
    throw new Error(`preset manifest pack ${presetId} must be an object`);
  }
  const packId = readString(value, "presetId");
  if (packId !== presetId) {
    throw new Error(
      `preset manifest pack key ${presetId} does not match presetId ${packId}`,
    );
  }
  const partsRaw = value.parts;
  if (!Array.isArray(partsRaw) || partsRaw.length === 0) {
    throw new Error(`preset manifest pack ${presetId} needs a parts array`);
  }
  return {
    presetId,
    label: readString(value, "label"),
    layoutId: readString(value, "layoutId"),
    layoutLabel: readString(value, "layoutLabel"),
    bedMm: readNumber(value, "bedMm"),
    printed: readBoolean(value, "printed"),
    status: readString(value, "status"),
    source: readString(value, "source"),
    license: readString(value, "license"),
    zipFile: readString(value, "zipFile"),
    zipSizeBytes: readNumber(value, "zipSizeBytes"),
    parts: partsRaw.map(parsePart),
  };
}

export function parsePresetMeshManifest(value: unknown): PresetMeshManifest {
  if (!isRecord(value) || !isRecord(value.presets)) {
    throw new Error("preset manifest must contain a presets object");
  }
  const presets: Partial<Record<PresetId, readonly PresetMeshPack[]>> = {};
  for (const [key, packs] of Object.entries(value.presets)) {
    if (!isPresetId(key)) {
      throw new Error(`preset manifest unknown preset id ${key}`);
    }
    if (!Array.isArray(packs) || packs.length === 0) {
      throw new Error(`preset manifest ${key} needs an array of layouts`);
    }
    presets[key] = packs.map((pack) => parsePack(key, pack));
  }
  return { presets };
}

/** Every layout of a preset, the default one first. */
export function bakedPacksForPreset(
  manifest: PresetMeshManifest,
  presetName: string,
): readonly PresetMeshPack[] {
  const presetId = presetIdFromName(presetName);
  return presetId === undefined ? [] : (manifest.presets[presetId] ?? []);
}

/** The chosen layout, or the preset's default when it has no such layout. */
export function packForLayout(
  packs: readonly PresetMeshPack[],
  layoutId: string | undefined,
): PresetMeshPack | undefined {
  return packs.find((pack) => pack.layoutId === layoutId) ?? packs[0];
}

/** The real parts of a pack, for the bed check. */
export function packPartBoxes(pack: PresetMeshPack): PartBox[] {
  return pack.parts.map((part) => {
    const xs = part.outline.map(([x]) => x);
    const ys = part.outline.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    return {
      name: part.id,
      size: {
        x: maxX - minX,
        y: Math.max(...ys) - Math.min(...ys),
        z: part.heightMm,
      },
      cornersXY: part.outline,
      shapeXY: part.shape,
      // The lute's centreline is Y = 0 in the STLs.
      centreline: [
        [minX, 0],
        [maxX, 0],
      ],
    };
  });
}

export function resetPresetMeshManifestCache(): void {
  manifestPromise = undefined;
}

export function fetchPresetMeshManifest(
  fetchImpl: typeof fetch = fetch,
  baseUrl: string = viteBaseUrl(),
): Promise<PresetMeshManifest> {
  if (manifestPromise === undefined) {
    const url = presetManifestUrl(baseUrl);
    manifestPromise = fetchImpl(url).then(async (response) => {
      if (!response.ok) {
        throw new Error(`failed to load preset manifest (${response.status})`);
      }
      return parsePresetMeshManifest(await response.json());
    });
    manifestPromise.catch(() => {
      manifestPromise = undefined;
    });
  }
  return manifestPromise;
}
