# openlute.com

Live site: [https://openlute.com/](https://openlute.com/)

The official OpenLute website: a browser-based parameter configurator and 3D
print-bed previewer for parametric, 3D-printable lute builds.

The hardware project lives in
[OpenLute/OpenLute](https://github.com/OpenLute/OpenLute). Its official design is
the 7-course OL-R1 Renaissance lute (preset `R7`); `R8`, `R6-travel`,
`R7-travel`, and `R7-slim` are additional parametric variants derived from it.

Parameter formulas, presets, tested limits, the body outline, and the
`openlute.build` CLI come from the OpenLute FreeCAD reconstruction.

## Status

**Unit 1:** Vite + TypeScript scaffold, GitHub Actions CI, and the pure
`src/engine/` parameter / validation / outline / printability / CLI engine.

**Unit 2:** interactive preset selector, parameter sliders, live lute outline,
and print-bed previewer.

**Unit 3:** side-by-side preset comparison with a ghost outline overlay, plus
detailed centreline-split bed warnings and half-part fit guidance.

**3D View:** interactive Body Outline preview with a ribbed vaulted bowl,
Three.js WebGL orbit controls, and camera presets, generated from the same
evaluated parameters and B-spline outline as the 2D view.

**CAD STL presets:** unmodified `R7`, `R8`, `R6-travel`, `R7-travel`, and
`R7-slim` show the real CAD parts for that preset and offer direct STL / zip
downloads (CERN-OHL-S-2.0) with their build status. `R7` offers the Fusion
original (the default) and the FreeCAD version; the travel presets offer a full
layout and a split one for 220 mm beds. Tweaking any parameter switches back to
the live parametric preview.

## Preset STLs

The STLs are not stored here. `npm run dev`, `npm run build` and `npm test` first
run `scripts/fetch-presets.mjs`, which uses git to fetch them from the
OpenLute/OpenLute commit pinned in `openlute-source.json` and writes the files,
zips and `manifest.json` to `public/presets/` (not committed). It needs network
access to GitHub the first time and after the pin changes.

To publish newer STLs, change `commit` in `openlute-source.json` to the full
commit ID, and update the `status` and `printed` values there if they changed.
The build fails if a folder's parts are not the expected ones.

**Build Guide & Docs:** the upstream OL-R1 7-course overview, build guide,
hardware list, and safety notes, bundled with the site (CERN-OHL-S-2.0; see
[src/docs/SOURCE.md](src/docs/SOURCE.md)).

## Engine

```ts
import {
  resolvePreset,
  validateOverrides,
  computeParams,
  checkPrintability,
  compareConfigurations,
  analyzeCentrelineSplit,
  buildLuteBodyMesh,
  generateBuildCommand,
} from "./src/engine";
```

Presets: `R7` (OL-R1), `R8`, `R6-travel`, `R7-travel`, `R7-slim`.

Default printer bed: 305 × 305 × 280 mm, 3 mm margin, Z rotation allowed.

Build command shape (engine API only; the web app does not show it):

```
python3 -m openlute.build --preset R7 [--set key=value ...] [--bed WxDxH] [--margin M] --out DIR
```

## Develop

```
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:e2e
npm run dev
```

See [AGENTS.md](AGENTS.md) for architecture and invariants.

GitHub Pages serves the build from the root of `openlute.com`
([public/CNAME](public/CNAME)), so the Vite base path is `/`. Set
`VITE_BASE_PATH` to build for a subpath instead.

## Security and hygiene

This is a public repository. Never commit secrets, tokens, credentials, private
keys, or local environment files (for example `.env`). Keep those files local,
and use `.env.example` only for non-secret configuration templates.

## Licence

This repository is dual-licensed by content:

- **Web application source code** is licensed under the [MIT License](LICENSE).
- **Lute hardware designs, STLs, and build documentation** remain licensed under
  [CERN-OHL-S-2.0](https://github.com/OpenLute/OpenLute/blob/main/LICENSE), as in
  [OpenLute/OpenLute](https://github.com/OpenLute/OpenLute). Here that covers
  `public/presets/`, `public/docs/`, and `src/docs/ol-r1/`; the MIT License does
  not apply to them.
