# AGENTS.md

Guide for Cloud Agents working in `openlute-config-params`.

## What this repo is

Browser-based parameter configurator for parametric, 3D-printable OpenLute
builds. Formulas, presets, limits, outline, and bed-fit rules come from Matt's
`openlute-freecad` reconstruction of the OpenLute OL-R1
([OpenLute/OpenLute](https://github.com/OpenLute/OpenLute), CERN-OHL-S-2.0).
Keep this engine faithful to those sources.

## Architecture

- `src/engine/` — pure TypeScript domain engine. **Zero DOM / browser imports.**
  Presets, limits, derived parameters, validation, B-spline outline, print-bed
  fit, and CLI command generation live here.
- `src/main.ts` + `index.html` — Vite scaffold only. The interactive UI is Unit 2;
  do not grow a configurator UI in engine PRs.
- Unit 2 may import `src/engine/` and must not put geometry or validation in the
  UI layer.

Engine modules:

| File              | Role                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `presets.ts`      | `R7`, `R8`, `R6-travel`, `R7-travel`, `R7-slim`; `RENAMED`; `resolvePreset`              |
| `limits.ts`       | tested ranges from `data/param-limits.json`                                              |
| `params.ts`       | OL-R1 defaults, derived formulas, `pegHoles` / `nutStrings` / `bridgeHoles` / `roseSpan` |
| `validate.ts`     | `validateOverrides` structured issues                                                    |
| `outline.ts`      | clamped cubic B-spline + `sampleOutline`                                                 |
| `printability.ts` | estimated part boxes, Z-rotation bed fit, centreline-split flag                          |
| `cli.ts`          | `python3 -m openlute.build --preset …` command text                                      |

## Verification

From the repo root, after `npm ci`:

```
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

All five must pass before a PR is ready. CI runs the same commands plus gitleaks.

## Invariants

- Stay faithful to `openlute-freecad` formulas, preset numbers, `param-limits.json`
  bounds, outline poles/knots, and the `openlute.build` CLI flags.
- Default printer bed is **305 × 305 × 280 mm** with a **3 mm** margin; parts may
  rotate about Z. Usable XY is 299 mm. A body wider than that needs a centreline
  split warning.
- Courses are a whole number from 6 to 8. Overrides may only set `param` and
  `build` rows.
- No secrets in this public repo. Do not commit tokens, `.env` files, or private
  keys.
- PR-only workflow: branch from `main`, open a pull request, do not push directly
  to `main`.
- TypeScript is strict (`strict`, `noUncheckedIndexedAccess`). Keep the engine
  free of `eval` and of DOM types.
