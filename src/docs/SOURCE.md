# Bundled OpenLute documentation

The Markdown files in `ol-r1/` and the pictures in `public/docs/` are
unmodified copies from [OpenLute/OpenLute](https://github.com/OpenLute/OpenLute)
(`main`, retrieved 2026-12-31), licensed
[CERN-OHL-S-2.0](https://github.com/OpenLute/OpenLute/blob/main/LICENSE).

| Local file                          | Upstream path                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `ol-r1/README.md`                   | `instruments/renaissance/OL-R1/7-course/README.md`                               |
| `ol-r1/Build_Guide.md`              | `instruments/renaissance/OL-R1/7-course/documentation/Build_Guide.md`            |
| `ol-r1/hardware_and_materials.md`   | `instruments/renaissance/OL-R1/7-course/documentation/hardware_and_materials.md` |
| `ol-r1/SAFETY.md`                   | `SAFETY.md`                                                                      |
| `public/docs/soundboard_braces.jpg` | `instruments/renaissance/OL-R1/7-course/documentation/soundboard_braces.jpg`     |
| `public/docs/ol-r1_assembled.png`   | `instruments/renaissance/OL-R1/7-course/images/assembled.png`                    |

Corrections of our own are not made in these files: they are `note` entries in
`src/ui/docs-content.ts`, shown on the site as a "Configurator note".

To refresh, copy the upstream files over these ones without editing them. The
site parses them with the small Markdown subset in `src/ui/markdown.ts`.
