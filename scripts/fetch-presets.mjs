/**
 * Fill `public/presets/` with the STLs, zips and manifest the site serves.
 *
 * The STLs are not stored in this repo. They come from the OpenLute commit
 * pinned in `openlute-source.json`; git checks every file against that commit.
 * npm runs this before `dev`, `build` and `test`, and it does nothing when the
 * output already matches the pin.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "three/examples/jsm/libs/fflate.module.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const configPath = join(repoRoot, "openlute-source.json");
const checkout = join(repoRoot, ".cache/openlute");
const outDir = join(repoRoot, "public/presets");
const manifestPath = join(outDir, "manifest.json");

/** [id, label, 3D view material, Fusion part name] */
const FULL_PARTS = [
  ["Neck", "Neck", "neck", "Neck"],
  ["Pegbox", "Pegbox", "pegbox", "Pegbox"],
  ["Fretboard", "Fretboard", "fretboard", "Fret-Board"],
  ["Nut", "Nut", "nut", "Nut"],
  ["SoundboardBottom", "Soundboard (Bottom)", "soundboard", "SndBrd-Bot"],
  ["SoundboardTop", "Soundboard (Top)", "soundboard", "SndBrd-Top"],
  ["BottomBrace1", "Bottom brace 1", "soundboard", "SndBrd-Bot-Brace1"],
  ["BottomBrace2", "Bottom brace 2", "soundboard", "SndBrd-Bot-Brace2"],
  ["BottomBrace3", "Bottom brace 3", "soundboard", "SndBrd-Bot-Brace3"],
  ["BottomBrace4", "Bottom brace 4", "soundboard", "SndBrd-Bot-Brace4"],
  ["TopBrace1", "Top brace 1", "soundboard", "SndBrd-Top-Brace1"],
  ["TopBrace2", "Top brace 2", "soundboard", "SndBrd-Top-Brace2"],
  ["SoundboardConnector", "Soundboard connector", "soundboard", "SndBrd-Connector"],
  ["BowlBottom", "Bowl (Bottom)", "bowl", "Bowl-Bot"],
  ["BowlTop", "Bowl (Top)", "bowl", "Bowl-Top"],
  ["StrapHandle", "Strap handle", "neck", "Strap Handle"],
];

/** Parts of the full layout that the split layout cuts up. */
const SPLIT_PARTS = {
  SoundboardBottom: [
    ["SoundboardBottomMain", "Soundboard (Bottom, main)", "soundboard"],
    ["SoundboardBottomStrip", "Soundboard (Bottom, strip)", "soundboard"],
  ],
  SoundboardTop: [
    ["SoundboardTopMain", "Soundboard (Top, main)", "soundboard"],
    ["SoundboardTopStrip", "Soundboard (Top, strip)", "soundboard"],
  ],
  BowlBottom: [
    ["BowlBottomBass", "Bowl (Bottom, bass side)", "bowl"],
    ["BowlBottomTreble", "Bowl (Bottom, treble side)", "bowl"],
  ],
  BowlTop: [
    ["BowlTopBass", "Bowl (Top, bass side)", "bowl"],
    ["BowlTopTreble", "Bowl (Top, treble side)", "bowl"],
    ["NeckBlock", "Neck block", "bowl"],
  ],
};

function partsFor(preset, layout) {
  const parts =
    layout.parts === "split"
      ? FULL_PARTS.flatMap((part) => SPLIT_PARTS[part[0]] ?? [part])
      : FULL_PARTS;
  return parts.map(([id, label, partTag, fusionName]) => ({
    id,
    label,
    partTag,
    fileName:
      layout.parts === "fusion"
        ? `OL_R1_${fusionName}.stl`
        : `${preset.name}_${id}.stl`,
  }));
}

function git(...args) {
  execFileSync("git", ["-C", checkout, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
  });
}

/** Check out only the pinned commit's printable folders. */
function fetchSource(config, folders) {
  rmSync(checkout, { recursive: true, force: true });
  mkdirSync(checkout, { recursive: true });
  git("init", "--quiet");
  git("config", "core.autocrlf", "false");
  git("remote", "add", "origin", `${config.repository}.git`);
  git("sparse-checkout", "set", "--no-cone", ...folders.map((dir) => `/${dir}/`));
  for (let attempt = 1; ; attempt += 1) {
    try {
      git(
        "fetch",
        "--quiet",
        "--depth=1",
        "--filter=blob:none",
        "origin",
        config.commit,
      );
      git("checkout", "--quiet", "--detach", config.commit);
      return;
    } catch (error) {
      if (attempt === 3) {
        throw new Error(`could not fetch ${config.repository} at ${config.commit}`, {
          cause: error,
        });
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 3000);
    }
  }
}

/** Convex hull (Andrew's monotone chain), counter-clockwise. */
function convexHull(points) {
  const sorted = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()].sort(
    (a, b) => a[0] - b[0] || a[1] - b[1],
  );
  const chain = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) {
          break;
        }
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...chain(sorted), ...chain(sorted.toReversed())];
}

/** Outline on the bed and height of a binary STL, as it lies in the file. */
function measureStl(bytes, fileName) {
  const triangles = bytes.length >= 84 ? bytes.readUInt32LE(80) : 0;
  if (triangles === 0 || bytes.length !== 84 + triangles * 50) {
    throw new Error(`${fileName} is not a binary STL`);
  }
  const points = [];
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < triangles; i += 1) {
    for (let vertex = 0; vertex < 3; vertex += 1) {
      const at = 84 + i * 50 + 12 + vertex * 12;
      points.push([bytes.readFloatLE(at), bytes.readFloatLE(at + 4)]);
      const z = bytes.readFloatLE(at + 8);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  const round = (value) => Math.round(value * 100) / 100;
  return {
    outline: convexHull(points.map(([x, y]) => [round(x), round(y)])),
    heightMm: round(maxZ - minZ),
  };
}

function buildLayout(config, preset, layout) {
  const folder = `${config.root}/${layout.folder}`;
  const source = `${config.repository}/tree/${config.commit}/${folder}`;
  const parts = partsFor(preset, layout);

  const expected = parts.map((part) => part.fileName).sort();
  const found = readdirSync(join(checkout, folder))
    .filter((name) => name.endsWith(".stl"))
    .sort();
  if (expected.join("\n") !== found.join("\n")) {
    throw new Error(
      `${folder} does not hold the expected parts.\n` +
        `expected: ${expected.join(", ")}\nfound: ${found.join(", ")}`,
    );
  }

  mkdirSync(join(outDir, layout.output), { recursive: true });
  const readme = [
    `OpenLute ${preset.label}: ${layout.label}`,
    "",
    `Status: ${layout.status}`,
    `Smallest square bed: ${layout.bedMm} mm`,
    `Source: ${source}`,
    `Licence: ${config.license}, ${config.repository}/blob/${config.commit}/LICENSE`,
    "",
    "A lute is under significant string tension: build and use it at your own risk.",
    "",
  ].join("\n");
  const entries = { "README.txt": strToU8(readme) };
  const manifestParts = parts.map(({ fileName, ...part }) => {
    const bytes = readFileSync(join(checkout, folder, fileName));
    writeFileSync(join(outDir, layout.output, fileName), bytes);
    entries[fileName] = new Uint8Array(bytes);
    return {
      ...part,
      file: `${layout.output}/${fileName}`,
      sizeBytes: bytes.byteLength,
      ...measureStl(bytes, fileName),
    };
  });
  // A fixed date keeps the zip identical from one build to the next.
  const zip = zipSync(entries, { level: 9, mtime: new Date(2026, 0, 1) });
  writeFileSync(join(outDir, layout.output, layout.zip), zip);

  return {
    presetId: preset.id,
    label: preset.label,
    layoutId: layout.id,
    layoutLabel: layout.label,
    bedMm: layout.bedMm,
    printed: layout.printed,
    status: layout.status,
    source,
    license: config.license,
    zipFile: `${layout.output}/${layout.zip}`,
    zipSizeBytes: zip.byteLength,
    parts: manifestParts,
  };
}

function isCurrent(inputHash) {
  if (!existsSync(manifestPath)) {
    return false;
  }
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.inputHash !== inputHash) {
      return false;
    }
    return Object.values(manifest.presets)
      .flat()
      .flatMap((pack) => [
        [pack.zipFile, pack.zipSizeBytes],
        ...pack.parts.map((part) => [part.file, part.sizeBytes]),
      ])
      .every(([file, size]) => statSync(join(outDir, file)).size === size);
  } catch {
    return false;
  }
}

const configText = readFileSync(configPath, "utf8");
const config = JSON.parse(configText);
const inputHash = createHash("sha256")
  .update(configText)
  .update(readFileSync(fileURLToPath(import.meta.url)))
  .digest("hex");

if (isCurrent(inputHash)) {
  console.log(`Preset STLs are up to date (OpenLute ${config.commit.slice(0, 7)}).`);
} else {
  console.log(`Fetching preset STLs from OpenLute ${config.commit.slice(0, 7)}…`);
  fetchSource(
    config,
    config.presets.flatMap((preset) =>
      preset.layouts.map((layout) => `${config.root}/${layout.folder}`),
    ),
  );
  rmSync(outDir, { recursive: true, force: true });
  const presets = {};
  for (const preset of config.presets) {
    presets[preset.id] = preset.layouts.map((layout) =>
      buildLayout(config, preset, layout),
    );
  }
  // Written last, so an interrupted run is never taken for a finished one.
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ commit: config.commit, inputHash, presets })}\n`,
  );
  rmSync(checkout, { recursive: true, force: true });
  console.log("Preset STLs are ready in public/presets/.");
}
