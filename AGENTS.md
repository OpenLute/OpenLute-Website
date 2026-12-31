# AGENTS.md

Guide for Cloud Agents working in
[OpenLute/OpenLute-Website](https://github.com/OpenLute/OpenLute-Website).

## What this repo is

Browser-based parameter configurator for parametric, 3D-printable OpenLute
builds. Formulas, presets, limits, outline, and bed-fit rules come from the
OpenLute FreeCAD reconstruction of the OL-R1
([OpenLute/OpenLute](https://github.com/OpenLute/OpenLute), CERN-OHL-S-2.0).
Keep this engine faithful to those sources.

## Architecture

- `src/engine/` — pure TypeScript domain engine. **Zero DOM / browser imports.**
  Presets, limits, derived parameters, validation, B-spline outline, print-bed
  fit, and CLI command generation live here.
- `src/ui/` + `src/main.ts` + `index.html` — interactive configurator UI.
  Import `src/engine/`; do not put geometry or validation in the UI layer.
  `src/ui/body3d-scene.ts` adapts the pure `LuteBodyMesh` into Three.js groups;
  `src/ui/body3d-view.ts` owns the WebGL renderer. Keep `src/engine/` free of
  Three.js and DOM imports.
  `scripts/fetch-presets.mjs` fills the uncommitted `public/presets/` from the
  OpenLute commit pinned in `openlute-source.json`; never commit STLs here.
  `src/ui/preset-stl.ts` loads the generated `manifest.json`; `src/ui/body3d-stl.ts`
  assembles the STL packs, one per preset layout. Unmodified `R7`, `R8`,
  `R6-travel`, `R7-travel`, and `R7-slim` preview those meshes and offer STL / zip
  downloads; any slider tweak falls back to the live parametric group. The bed
  check and its drawing use the parts measured into the manifest for unmodified
  presets, and estimated parts after a tweak.
- `src/docs/ol-r1/` — verbatim upstream OpenLute documents (see
  `src/docs/SOURCE.md`); do not edit or reformat them. `src/ui/markdown.ts` parses
  them to plain data and `src/ui/docs-view.ts` renders the "Build Guide & Docs"
  panel with DOM APIs only (no `innerHTML`).
- `src/engine/printability.ts` also exports `layoutPrintPlates` for the bed
  previewer. Keep that helper pure and unit-tested.

Engine modules:

| File              | Role                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `presets.ts`      | `R7`, `R8`, `R6-travel`, `R7-travel`, `R7-slim`; `RENAMED`; `resolvePreset`                             |
| `limits.ts`       | tested ranges from `data/param-limits.json`                                                             |
| `params.ts`       | OL-R1 defaults, derived formulas, `dowelHoles` / `pegHoles` / `nutStrings` / `bridgeHoles` / `roseSpan` |
| `validate.ts`     | `validateOverrides` structured issues                                                                   |
| `outline.ts`      | clamped cubic B-spline + `sampleOutline`                                                                |
| `body3d.ts`       | pure 3D lute mesh: soundboard deck, ribbed bowl, neck/pegbox, rose, bridge, split plane                 |
| `printability.ts` | estimated part boxes, Z-rotation bed fit, centreline-split flag                                         |
| `split.ts`        | centreline-split analysis, half-part fit, overflow, minimum unsplit bed width                           |
| `compare.ts`      | signed parameter / derived-metric / plate / bed-fit deltas against a baseline                           |
| `cli.ts`          | `python3 -m openlute.build --preset …` command text                                                     |

## Verification

From the repo root, after `npm ci`:

```
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:e2e
```

The first five must pass before a PR is ready. `test:e2e` builds the app and
runs Playwright against the preview server. CI runs the same commands plus
gitleaks.

## Release flow (maintainer agents)

Changes reach this repo only through a private staging copy whose `main`
mirrors this repo's `main`. Maintainer agents know its location from their
private instructions.

1. Branch from staging `main` and open the PR there. Never push a branch or
   open a PR here first: anything pushed here is public at once.
2. Before promotion, the staging PR needs green CI (including gitleaks),
   maintainer review, and a release audit of every changed file and every
   commit (message, author, committer, co-authors). The audit checks for
   secrets, personal names or emails, private hostnames or IPs, local paths,
   and links to private resources. Commit identities must be noreply or bot
   addresses.
3. Push the same branch here and open a PR with the maintainer as reviewer
   only when the maintainer asks for it. Close the staging PR unmerged.
4. After the PR merges here, reset staging `main` to this repo's `main`.
   Never merge into staging `main` directly.

## Invariants

- Stay faithful to the OpenLute FreeCAD formulas, preset numbers, `param-limits.json`
  bounds, outline poles/knots, and the `openlute.build` CLI flags.
- Default printer bed is **305 × 305 × 280 mm** with a **3 mm** margin; parts may
  rotate about Z. Usable XY is 299 mm. A body wider than that needs a centreline
  split warning.
- Courses are a whole number from 6 to 8. Overrides may only set `param` and
  `build` rows.
- The site is served from the root of `openlute.com` (`public/CNAME`, Vite base
  `/`). Resolve asset URLs through the helpers in `src/ui/preset-stl.ts` and
  `src/ui/docs-content.ts`.
- App code is MIT (`LICENSE`); hardware designs, STLs, and build docs stay
  CERN-OHL-S-2.0. Keep both stated in the README and site footer. Only OL-R1
  (`R7`) is the official design; the other presets are parametric variants.
- No secrets in this public repo. Do not commit tokens, `.env` files, or private
  keys.
- PR-only workflow through private staging (see Release flow); never push
  directly to `main`.
- TypeScript is strict (`strict`, `noUncheckedIndexedAccess`). Keep the engine
  free of `eval` and of DOM types.
