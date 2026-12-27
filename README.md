# openlute-config-params

Live configurator: [https://banto-man.github.io/openlute-config-params/](https://banto-man.github.io/openlute-config-params/)

Browser-based parameter configurator and 3D print-bed previewer for parametric,
3D-printable lute builds.

This repository is the web companion to the OpenLute OL-R1 Renaissance lute
(upstream: [OpenLute/OpenLute](https://github.com/OpenLute/OpenLute),
CERN-OHL-S-2.0). Parameter formulas, presets, tested limits, the body outline,
and the `openlute.build` CLI come from Matt's `openlute-freecad` reconstruction.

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
`R7-slim` show the real 16-part FreeCAD assembly for that preset and offer
direct STL / zip downloads (CERN-OHL-S-2.0). Tweaking any parameter switches
back to the live parametric preview.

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
npm test
npm run build
npm run test:e2e
npm run dev
```

See [AGENTS.md](AGENTS.md) for architecture and invariants.

## Security and hygiene

This is a public repository. Never commit secrets, tokens, credentials, private
keys, or local environment files (for example `.env`). Keep those files local,
and use `.env.example` only for non-secret configuration templates.

## Licence

The OpenLute design this project configures is CERN-OHL-S-2.0. See the upstream
repository for licence and attribution. The OpenLute name and branding are not
granted by that licence.
