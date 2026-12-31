import {
  COURSES_MAX,
  COURSES_MIN,
  PRESETS,
  buildLuteBodyMesh,
  type BedSize,
  type LuteParams,
} from "../engine";
import { renderBed } from "./bed-view";
import { loadPresetStlGroup, presetPackKey } from "./body3d-stl";
import { createBody3dView, type CameraPreset } from "./body3d-view";
import {
  bakedPacksForPreset,
  fetchPresetMeshManifest,
  isExactPresetMatch,
  packForLayout,
  packPartBoxes,
  presetAssetUrl,
  presetIdFromName,
  type PresetMeshManifest,
  type PresetMeshPack,
} from "./preset-stl";
import {
  PARAM_GROUPS,
  advancedParamAliases,
  controlSpec,
  countModifiedAdvanced,
  isCoreGroup,
} from "./catalog";
import {
  OPENLUTE_LICENSE_URL,
  OPENLUTE_REPO_URL,
  SITE_LICENSE_URL,
} from "./docs-content";
import { createDocsPanel } from "./docs-view";
import { el, externalLink } from "./dom";
import {
  formatDelta,
  formatMm,
  formatParamValue,
  humanAlias,
  unitLabel,
} from "./format";
import { renderOutline } from "./outline-view";
import {
  defaultSession,
  evaluateSession,
  resetOverrides,
  withCompareEnabled,
  withComparePreset,
  withOverride,
  withPreset,
  withoutOverride,
  type SessionView,
} from "./session";

const DERIVED_METRICS: readonly { key: keyof LuteParams; label: string }[] = [
  { key: "neck_length", label: "Neck length" },
  { key: "pegbox_length", label: "Pegbox length" },
  { key: "string_spread_nut", label: "String spread, nut" },
  { key: "string_spread_bridge", label: "String spread, bridge" },
  { key: "neck_width_heel", label: "Neck width, heel" },
  { key: "neck_width_end", label: "Neck width, end" },
  { key: "pegbox_width", label: "Pegbox width" },
  { key: "bridge_length", label: "Bridge length" },
  { key: "rose_x", label: "Rose centre X" },
  { key: "soundboard_split_x", label: "Soundboard split X" },
  { key: "string_nut_x", label: "Nut string X" },
  { key: "string_bridge_x", label: "Bridge string X" },
];

function svgEl(attrs: Record<string, string> = {}): SVGSVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  return node;
}

function must<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector(selector);
  if (node === null) {
    throw new Error(`missing ${selector}`);
  }
  return node as T;
}

function stlAttribution(
  description: string,
  sourceUrl: string = OPENLUTE_REPO_URL,
): HTMLElement {
  return el(
    "p",
    { class: "panel-note stl-attribution", "data-testid": "stl-attribution" },
    [
      `${description}, licensed `,
      externalLink(OPENLUTE_LICENSE_URL, ["CERN-OHL-S-2.0"]),
      ". ",
      externalLink(sourceUrl, ["Source files on GitHub"]),
      ".",
    ],
  );
}

export function mountApp(root: HTMLElement): void {
  let state = defaultSession();
  let plate = 0;
  let advancedOpen = false;
  let compareOpen = false;
  let outlineMode: "2d" | "3d" = "2d";
  let cadLoadToken = 0;
  let cadStatus: "loading" | "stl" | "live" = "live";
  let loadedCadPack: PresetMeshPack | undefined;
  let stlLayoutId: string | undefined;
  let manifest: PresetMeshManifest | undefined;
  let stlDownloadsOpen = true;

  root.replaceChildren();
  root.className = "app-shell";

  const header = el("header", { class: "app-header" }, [
    el("div", { class: "brand" }, [
      el("p", { class: "eyebrow", text: "OpenLute OL-R1 workshop" }),
      el("h1", { text: "Parameter configurator" }),
      el("p", {
        class: "lede",
        text: "Tune a printable Renaissance lute, explore presets, 3D models and STL downloads, and follow the OpenLute OL-R1 build docs.",
      }),
      el("p", { class: "availability-note", "data-testid": "availability-note" }, [
        el("strong", { text: "For now, only the presets can be downloaded. " }),
        "Changing a parameter updates the preview, but not the STL files. Building custom lutes on demand is a planned feature.",
      ]),
    ]),
    el("div", { class: "header-status", id: "header-status" }),
  ]);

  const presetPanel = el("section", { class: "panel", "data-testid": "preset-panel" }, [
    el("div", { class: "panel-head" }, [
      el("h2", { text: "Preset" }),
      el("button", {
        type: "button",
        class: "ghost-btn",
        id: "reset-preset",
        "data-testid": "reset-preset",
        text: "Reset to preset",
      }),
    ]),
    el("div", { class: "preset-grid", id: "preset-grid" }),
    el("p", { class: "preset-description", id: "preset-description" }),
  ]);

  const compareToggle = el("button", {
    type: "button",
    class: "compare-toggle",
    id: "compare-toggle",
    "data-testid": "compare-toggle",
    "aria-expanded": "false",
    "aria-controls": "compare-contents",
  });
  compareToggle.append(
    el("span", { class: "compare-chevron", "aria-hidden": "true" }),
    el("span", { class: "compare-toggle-label", text: "Compare preset" }),
  );
  const compareStatusPill = el("span", {
    class: "pill compare-status-pill",
    id: "compare-status-pill",
    "data-testid": "compare-status-pill",
  });
  compareStatusPill.hidden = true;
  const compareClear = el("button", {
    type: "button",
    class: "ghost-btn compare-clear",
    id: "compare-clear",
    "data-testid": "compare-clear",
    text: "Clear",
  });
  compareClear.hidden = true;
  const compareContents = el("div", {
    class: "compare-contents",
    id: "compare-contents",
    "data-testid": "compare-contents",
  });
  compareContents.hidden = true;
  compareContents.append(
    el("p", {
      class: "panel-note",
      text: "Pick a baseline preset to overlay its outline and read signed deltas against the current build.",
    }),
    el("div", { class: "compare-grid", id: "compare-grid" }),
    el("div", {
      class: "compare-body",
      id: "compare-body",
      "data-testid": "compare-body",
    }),
  );
  const comparePanel = el(
    "section",
    {
      class: "panel compare-panel is-collapsed",
      "data-testid": "compare-panel",
    },
    [
      el("div", { class: "compare-summary" }, [
        compareToggle,
        compareStatusPill,
        compareClear,
      ]),
      compareContents,
    ],
  );

  const paramsPanel = el(
    "section",
    { class: "panel params-panel", "data-testid": "params-panel" },
    [
      el("div", { class: "panel-head" }, [
        el("h2", { text: "Parameters" }),
        el("p", {
          class: "panel-note",
          text: "Sliders follow each parameter’s range checked in CAD. Type past the range to see the recorded failure reason.",
        }),
      ]),
      el("div", { id: "param-groups", "data-testid": "param-groups" }),
    ],
  );

  const outlinePanel = el("section", { class: "panel preview-panel" }, [
    el("div", { class: "panel-head" }, [
      el("div", { class: "panel-head-copy" }, [
        el("h2", { text: "Body outline" }),
        el("p", {
          class: "panel-note",
          id: "outline-panel-note",
          text: "Clamped cubic B-spline scaled to body length and width, with nut, bridge, rose, neck, and pegbox.",
        }),
      ]),
      el("div", { class: "outline-head-tools" }, [
        el("span", {
          class: "pill cad-status-badge",
          id: "cad-status-badge",
          "data-testid": "cad-status-badge",
          text: "Live Preview",
        }),
        el(
          "div",
          {
            class: "view-toggle",
            role: "tablist",
            "aria-label": "Body outline view",
          },
          [
            el("button", {
              type: "button",
              class: "view-toggle-btn is-active",
              id: "outline-mode-2d",
              "data-testid": "outline-mode-2d",
              "aria-pressed": "true",
              text: "2D Outline",
            }),
            el("button", {
              type: "button",
              class: "view-toggle-btn",
              id: "outline-mode-3d",
              "data-testid": "outline-mode-3d",
              "aria-pressed": "false",
              text: "3D View",
            }),
          ],
        ),
      ]),
    ]),
    el("div", { class: "svg-frame", id: "outline-2d-frame" }, [
      svgEl({
        id: "outline-svg",
        "data-testid": "outline-svg",
        viewBox: "0 0 100 100",
      }),
    ]),
    el(
      "div",
      {
        class: "body3d-frame",
        id: "body3d-frame",
        hidden: "true",
      },
      [
        el("div", { class: "body3d-stage", id: "body3d-stage" }),
        el("div", { class: "body3d-toolbar" }, [
          el("button", {
            type: "button",
            class: "ghost-btn",
            "data-camera-preset": "three-quarter",
            "data-testid": "camera-preset-three-quarter",
            text: "3/4",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            "data-camera-preset": "top",
            "data-testid": "camera-preset-top",
            text: "Top",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            "data-camera-preset": "side",
            "data-testid": "camera-preset-side",
            text: "Side",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            "data-camera-preset": "back",
            "data-testid": "camera-preset-back",
            text: "Back",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            "data-camera-preset": "reset",
            "data-testid": "camera-preset-reset",
            text: "Reset",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            id: "body3d-zoom-out",
            "data-testid": "body3d-zoom-out",
            text: "−",
          }),
          el("button", {
            type: "button",
            class: "ghost-btn",
            id: "body3d-zoom-in",
            "data-testid": "body3d-zoom-in",
            text: "+",
          }),
        ]),
        el("p", {
          class: "panel-note body3d-hint",
          text: "Drag to orbit, scroll or +/− to zoom. Ribs follow the vaulted bowl.",
        }),
      ],
    ),
  ]);

  const stlToggle = el("button", {
    type: "button",
    class: "compare-toggle",
    id: "stl-downloads-toggle",
    "data-testid": "stl-downloads-toggle",
    "aria-expanded": "true",
    "aria-controls": "stl-downloads-contents",
  });
  stlToggle.append(
    el("span", { class: "compare-chevron", "aria-hidden": "true" }),
    el("span", { class: "compare-toggle-label", text: "STL Downloads" }),
  );
  const stlContents = el("div", {
    class: "stl-downloads-contents",
    id: "stl-downloads-contents",
    "data-testid": "stl-downloads-contents",
  });
  const stlPanel = el(
    "section",
    {
      class: "panel stl-downloads-panel is-open",
      "data-testid": "stl-downloads",
    },
    [el("div", { class: "compare-summary" }, [stlToggle]), stlContents],
  );

  const bedPanel = el("section", { class: "panel preview-panel" }, [
    el("div", { class: "panel-head" }, [
      el("h2", { text: "Print bed" }),
      el("div", { class: "plate-pager" }, [
        el("button", {
          type: "button",
          class: "ghost-btn",
          id: "plate-prev",
          text: "Prev plate",
        }),
        el("span", { id: "plate-label", "data-testid": "plate-label" }),
        el("button", {
          type: "button",
          class: "ghost-btn",
          id: "plate-next",
          text: "Next plate",
        }),
      ]),
    ]),
    el("div", {
      class: "split-banner",
      id: "split-banner",
      "data-testid": "split-banner",
    }),
    el("div", { class: "bed-controls", id: "bed-controls" }),
    el("div", { class: "svg-frame bed-frame" }, [
      svgEl({ id: "bed-svg", "data-testid": "bed-svg", viewBox: "0 0 100 100" }),
    ]),
    el("p", {
      class: "panel-note",
      id: "bed-fit-status",
      "data-testid": "bed-fit-status",
    }),
    el("ul", { class: "part-list", id: "part-list", "data-testid": "part-list" }),
    el("div", {
      class: "split-parts",
      id: "split-parts",
      "data-testid": "split-parts",
    }),
  ]);

  const metricsPanel = el("section", { class: "panel" }, [
    el("div", { class: "panel-head" }, [el("h2", { text: "Derived metrics" })]),
    el("dl", { class: "metric-grid", id: "metric-grid", "data-testid": "metric-grid" }),
  ]);

  const validationPanel = el("section", { class: "panel" }, [
    el("div", { class: "panel-head" }, [
      el("h2", { text: "Validation" }),
      el("span", { id: "validation-pill", "data-testid": "validation-pill" }),
    ]),
    el("ul", {
      class: "check-list",
      id: "geometry-list",
      "data-testid": "geometry-list",
    }),
    el("ul", { class: "issue-list", id: "issue-list", "data-testid": "issue-list" }),
    el("div", {
      class: "split-banner validation-split",
      id: "validation-split",
      "data-testid": "validation-split",
    }),
  ]);

  const docsPanel = createDocsPanel();

  const left = el("div", { class: "col col-controls" }, [paramsPanel]);
  const centre = el("div", { class: "col col-preview" }, [
    outlinePanel,
    stlPanel,
    bedPanel,
  ]);
  const right = el("div", { class: "col col-status" }, [metricsPanel, validationPanel]);
  const layout = el("div", { class: "app-grid" }, [left, centre, right]);
  const footer = el("footer", {
    class: "app-footer",
    "data-testid": "app-footer",
  });
  footer.append(
    el("p", {}, [
      "openlute.com is the official website of the ",
      externalLink(OPENLUTE_REPO_URL, ["OpenLute"]),
      " project. The web app code is licensed under the ",
      externalLink(SITE_LICENSE_URL, ["MIT License"]),
      "; the lute hardware designs, STLs, and build documentation are licensed under ",
      externalLink(OPENLUTE_LICENSE_URL, ["CERN-OHL-S-2.0"]),
      ".",
    ]),
  );

  root.append(header, presetPanel, comparePanel, docsPanel, layout, footer);

  const presetGrid = must<HTMLElement>(root, "#preset-grid");
  for (const preset of PRESETS) {
    const button = el("button", {
      type: "button",
      class: "preset-card",
      "data-preset": preset.name,
      "data-testid": `preset-${preset.name}`,
    });
    button.append(el("strong", { text: preset.name }));
    presetGrid.append(button);
  }

  const compareGrid = must<HTMLElement>(root, "#compare-grid");
  const compareNone = el("button", {
    type: "button",
    class: "preset-card compare-card",
    "data-compare-none": "true",
    "data-testid": "compare-preset-none",
  });
  compareNone.append(el("strong", { text: "None" }));
  compareGrid.append(compareNone);
  for (const preset of PRESETS) {
    const button = el("button", {
      type: "button",
      class: "preset-card compare-card",
      "data-compare-preset": preset.name,
      "data-testid": `compare-preset-${preset.name}`,
    });
    button.append(el("strong", { text: preset.name }));
    compareGrid.append(button);
  }

  const paramGroups = must<HTMLElement>(root, "#param-groups");
  const advancedCount = advancedParamAliases().length;
  for (const group of PARAM_GROUPS) {
    if (!isCoreGroup(group)) {
      continue;
    }
    paramGroups.append(buildParamGroup(group, true));
  }

  const viewSwitch = el("div", {
    class: "param-view-switch",
    "data-testid": "param-view-switch",
    role: "group",
    "aria-label": "Parameter view",
  });
  const simpleViewBtn = el("button", {
    type: "button",
    class: "param-view-btn",
    id: "param-view-simple",
    "data-testid": "param-view-simple",
    "aria-pressed": "true",
    text: "Simple",
  });
  const advancedToggle = el("button", {
    type: "button",
    class: "param-view-btn",
    id: "advanced-params-toggle",
    "data-testid": "advanced-params-toggle",
    "aria-pressed": "false",
    "aria-expanded": "false",
    "aria-controls": "advanced-param-groups",
  });
  const advancedToggleLabel = el("span", {
    class: "param-view-btn-label",
    text: "Advanced",
  });
  const advancedModifiedBadge = el("span", {
    class: "advanced-modified-badge",
    id: "advanced-modified-count",
    "data-testid": "advanced-modified-count",
  });
  advancedModifiedBadge.hidden = true;
  advancedToggle.append(advancedToggleLabel, advancedModifiedBadge);
  viewSwitch.append(simpleViewBtn, advancedToggle);
  paramGroups.append(viewSwitch);
  paramGroups.append(
    el("p", {
      class: "panel-note param-view-hint",
      id: "param-view-hint",
      "data-testid": "param-view-hint",
      text: `Simple view shows the 5 core instrument dials. Advanced reveals ${advancedCount} more parameters.`,
    }),
  );

  const advancedHost = el("div", {
    id: "advanced-param-groups",
    class: "advanced-param-groups",
    "data-testid": "advanced-param-groups",
  });
  advancedHost.hidden = true;
  for (const group of PARAM_GROUPS) {
    if (isCoreGroup(group)) {
      continue;
    }
    advancedHost.append(buildParamGroup(group, false));
  }
  paramGroups.append(advancedHost);

  const bedControls = must<HTMLElement>(root, "#bed-controls");
  for (const field of [
    { id: "bed-width", label: "Width", testid: "bed-width" },
    { id: "bed-depth", label: "Depth", testid: "bed-depth" },
    { id: "bed-height", label: "Height", testid: "bed-height" },
    { id: "bed-margin", label: "Margin", testid: "bed-margin" },
  ] as const) {
    const wrap = el("label", { class: "bed-field" }, [
      el("span", { text: `${field.label} (mm)` }),
      el("input", {
        id: field.id,
        "data-testid": field.testid,
        type: "number",
        min: "1",
        step: "1",
      }),
    ]);
    bedControls.append(wrap);
  }

  function buildParamGroup(
    group: (typeof PARAM_GROUPS)[number],
    open: boolean,
  ): HTMLDetailsElement {
    const details = el("details", {
      class: "param-group",
      "data-group": group.id,
      "data-testid": `param-group-${group.id}`,
    });
    details.open = open;
    details.append(el("summary", { text: group.title }));
    for (const alias of group.aliases) {
      details.append(buildParamRow(alias));
    }
    return details;
  }

  function buildParamRow(alias: string): HTMLElement {
    const spec = controlSpec(alias);
    const row = el("div", {
      class: "param-row",
      "data-alias": alias,
      "data-testid": `param-${alias}`,
    });
    const top = el("div", { class: "param-top" }, [
      el("label", { class: "param-name", for: `num-${alias}` }, [
        el("span", { text: humanAlias(alias) }),
        el("em", { text: unitLabel(spec.unit) }),
      ]),
      el("div", { class: "param-values" }, [
        el("span", { class: "param-current", id: `cur-${alias}` }),
        el("span", { class: "param-delta is-idle", id: `delta-${alias}` }),
        el("button", {
          type: "button",
          class: "tiny-btn is-idle",
          "data-reset-alias": alias,
          disabled: "true",
          text: "Reset",
        }),
      ]),
    ]);
    const slider = el("input", {
      type: "range",
      id: `slider-${alias}`,
      "data-testid": `slider-${alias}`,
      min: String(spec.sliderMin),
      max: String(spec.sliderMax),
      step: String(spec.step),
    });
    const number = el("input", {
      type: "number",
      id: `num-${alias}`,
      "data-testid": `num-${alias}`,
      step: String(spec.step),
    });
    if (alias === "courses") {
      number.min = String(COURSES_MIN);
      number.max = String(COURSES_MAX);
      slider.setAttribute("aria-valuemin", String(COURSES_MIN));
      slider.setAttribute("aria-valuemax", String(COURSES_MAX));
      slider.setAttribute("list", "courses-ticks");
    }
    const meta = el("p", { class: "param-meta", id: `meta-${alias}` });
    row.append(top, slider);
    if (alias === "courses") {
      const ticks = el("datalist", { id: "courses-ticks" });
      for (let n = COURSES_MIN; n <= COURSES_MAX; n += 1) {
        ticks.append(el("option", { value: String(n), label: String(n) }));
      }
      const labels = el("div", {
        class: "course-ticks",
        "data-testid": "courses-ticks",
      });
      for (let n = COURSES_MIN; n <= COURSES_MAX; n += 1) {
        labels.append(el("span", { text: String(n) }));
      }
      row.append(ticks, labels);
    }
    row.append(number, meta);
    return row;
  }

  function currentValue(view: SessionView, alias: string): number {
    const params = view.params ?? view.presetParams;
    return params[alias as keyof LuteParams];
  }

  function applyValue(alias: string, raw: number, snap: boolean): void {
    const spec = controlSpec(alias);
    const value = spec.integer
      ? Math.round(raw)
      : snap
        ? Number((Math.round(raw / spec.step) * spec.step).toFixed(6))
        : raw;
    if (!Number.isFinite(value)) {
      return;
    }
    const presetValue = evaluateSession({ ...state, overrides: {} }).presetParams[
      alias as keyof LuteParams
    ];
    state = withOverride(state, alias, value, presetValue);
    plate = 0;
    render();
  }

  function render(): void {
    const view = currentView();
    const params = view.params;

    must<HTMLElement>(root, "#preset-description").textContent = view.presetDescription;
    const resetBtn = must<HTMLButtonElement>(root, "#reset-preset");
    resetBtn.disabled = !view.hasOverrides;

    for (const button of presetGrid.querySelectorAll<HTMLButtonElement>(
      ".preset-card",
    )) {
      const name = button.dataset.preset;
      button.classList.toggle("is-active", name === state.preset);
      button.setAttribute("aria-pressed", name === state.preset ? "true" : "false");
    }

    renderParamView();

    const headerStatus = must<HTMLElement>(root, "#header-status");
    const issueCount = view.issues.length;
    const bedOk = view.printability?.fits === true;
    headerStatus.replaceChildren(
      el("span", {
        class: issueCount === 0 ? "pill ok" : "pill bad",
        text:
          issueCount === 0
            ? "Geometry ready"
            : `${issueCount} validation issue${issueCount === 1 ? "" : "s"}`,
      }),
      el("span", {
        class: bedOk ? "pill ok" : "pill bad",
        "data-testid": "header-bed-pill",
        text: bedOk ? "Bed fit OK" : "Bed overflow",
      }),
    );

    for (const group of PARAM_GROUPS) {
      for (const alias of group.aliases) {
        const spec = controlSpec(alias);
        const value = currentValue(view, alias);
        const presetValue = view.presetParams[alias as keyof LuteParams];
        const slider = must<HTMLInputElement>(root, `#slider-${alias}`);
        const number = must<HTMLInputElement>(root, `#num-${alias}`);
        const min = Math.min(spec.sliderMin, value);
        const max = Math.max(spec.sliderMax, value);
        if (slider.min !== String(min)) {
          slider.min = String(min);
        }
        if (slider.max !== String(max)) {
          slider.max = String(max);
        }
        if (document.activeElement !== slider) {
          slider.value = String(value);
        }
        slider.setAttribute("aria-valuenow", String(Math.round(value)));
        if (document.activeElement !== number) {
          number.value = spec.integer
            ? String(Math.round(value))
            : formatParamValue(value, spec.unit);
        }
        must<HTMLElement>(root, `#cur-${alias}`).textContent =
          `${formatParamValue(value, spec.unit)} ${unitLabel(spec.unit)}`;
        const delta = value - presetValue;
        const deltaNode = must<HTMLElement>(root, `#delta-${alias}`);
        const resetAlias = root.querySelector<HTMLButtonElement>(
          `[data-reset-alias="${alias}"]`,
        );
        if (Math.abs(delta) > 1e-12) {
          deltaNode.textContent = formatDelta(delta, spec.unit);
          deltaNode.classList.remove("is-idle");
          if (resetAlias !== null) {
            resetAlias.classList.remove("is-idle");
            resetAlias.disabled = false;
          }
        } else {
          deltaNode.textContent = "";
          deltaNode.classList.add("is-idle");
          if (resetAlias !== null) {
            resetAlias.classList.add("is-idle");
            resetAlias.disabled = true;
          }
        }
        const rangeText =
          alias === "courses"
            ? `whole number ${COURSES_MIN} to ${COURSES_MAX}`
            : spec.range === undefined
              ? "no range checked in CAD"
              : `checked in CAD from ${formatParamValue(spec.range.low, spec.unit)} to ${formatParamValue(spec.range.high, spec.unit)} ${unitLabel(spec.unit)}`;
        must<HTMLElement>(root, `#meta-${alias}`).textContent =
          `${spec.note} · ${rangeText}`;
        const row = must<HTMLElement>(root, `[data-alias="${alias}"]`);
        const outOfRange =
          spec.range !== undefined &&
          (value < spec.range.low || value > spec.range.high);
        row.classList.toggle("is-override", Math.abs(delta) > 1e-12);
        row.classList.toggle("is-invalid", outOfRange);
      }
    }

    const metricGrid = must<HTMLElement>(root, "#metric-grid");
    metricGrid.replaceChildren();
    if (params !== undefined) {
      for (const metric of DERIVED_METRICS) {
        const wrap = el("div", { class: "metric" });
        wrap.append(
          el("dt", { text: metric.label }),
          el("dd", {
            "data-testid": `metric-${metric.key}`,
            text: formatMm(params[metric.key], 2),
          }),
        );
        metricGrid.append(wrap);
      }
    }

    const pill = must<HTMLElement>(root, "#validation-pill");
    pill.className = view.issues.length === 0 ? "pill ok" : "pill bad";
    pill.textContent = view.issues.length === 0 ? "Pass" : "Needs attention";

    const geometryList = must<HTMLElement>(root, "#geometry-list");
    geometryList.replaceChildren();
    for (const check of view.geometry) {
      geometryList.append(
        el("li", {
          class: check.ok ? "ok" : "bad",
          "data-testid": `check-${check.name}`,
          text: `${check.name}: ${check.ok ? "pass" : check.message}`,
        }),
      );
    }

    const issueList = must<HTMLElement>(root, "#issue-list");
    issueList.replaceChildren();
    if (view.evaluationError !== undefined) {
      issueList.append(el("li", { class: "bad", text: view.evaluationError }));
    }
    if (view.issues.length === 0 && view.evaluationError === undefined) {
      issueList.append(
        el("li", { class: "ok", text: "No validation issues for this override set." }),
      );
    }
    for (const issue of view.issues) {
      const reason = issue.reason === undefined ? "" : ` — ${issue.reason}`;
      issueList.append(
        el("li", {
          class: "bad",
          "data-testid": `issue-${issue.code}`,
          text: `${issue.message}${reason}`,
        }),
      );
    }

    renderComparePanel();
    renderCompare(view);

    const outlineSvg = must<SVGSVGElement>(root, "#outline-svg");
    if (params !== undefined) {
      renderOutline(outlineSvg, params, view.outline, {
        comparison:
          state.compareEnabled && view.compareParams !== undefined
            ? {
                name: state.comparePreset,
                params: view.compareParams,
                outline: view.compareOutline,
              }
            : undefined,
        centrelineSplit: view.split?.needed === true,
      });
    } else {
      outlineSvg.replaceChildren();
    }
    renderOutlineMode(view);
    renderStlDownloads();
    syncCadPreview();

    const widthInput = must<HTMLInputElement>(root, "#bed-width");
    const depthInput = must<HTMLInputElement>(root, "#bed-depth");
    const heightInput = must<HTMLInputElement>(root, "#bed-height");
    const marginInput = must<HTMLInputElement>(root, "#bed-margin");
    if (document.activeElement !== widthInput) {
      widthInput.value = String(state.bed[0]);
    }
    if (document.activeElement !== depthInput) {
      depthInput.value = String(state.bed[1]);
    }
    if (document.activeElement !== heightInput) {
      heightInput.value = String(state.bed[2]);
    }
    if (document.activeElement !== marginInput) {
      marginInput.value = String(state.margin);
    }

    const layoutView = view.layout;
    const plates = layoutView?.plates ?? 1;
    if (plate >= plates) {
      plate = Math.max(plates - 1, 0);
    }
    must<HTMLElement>(root, "#plate-label").textContent =
      `Plate ${plate + 1} / ${Math.max(plates, 1)}`;
    const bedSvg = must<SVGSVGElement>(root, "#bed-svg");
    if (layoutView !== undefined) {
      renderBed(bedSvg, state.bed, state.margin, layoutView, plate, view.split);
    } else {
      bedSvg.replaceChildren();
    }

    renderSplit(view);

    const fitStatus = must<HTMLElement>(root, "#bed-fit-status");
    if (view.printability === undefined) {
      fitStatus.textContent = "Bed fit unavailable until parameters evaluate.";
    } else if (view.printability.fits) {
      const parts =
        currentBakedPack() === undefined
          ? "estimated parts"
          : `${view.printability.parts.length} parts`;
      fitStatus.textContent = `All ${parts} fit the usable bed (${formatMm(view.printability.usable.x)} × ${formatMm(view.printability.usable.y)} × ${formatMm(view.printability.usable.z)}).`;
    } else {
      fitStatus.textContent =
        view.printability.problems[0] ?? "One or more parts overflow the bed.";
    }

    const partList = must<HTMLElement>(root, "#part-list");
    partList.replaceChildren();
    for (const part of view.printability?.parts ?? []) {
      const item = el("li", {
        class: part.fits ? "ok" : "bad",
        "data-testid": `part-${part.name}`,
      });
      item.append(
        el("strong", { text: part.name }),
        el("span", {
          text: `${formatMm(part.width)} × ${formatMm(part.depth)} × ${formatMm(part.height)} · ${part.degrees}°`,
        }),
        el("em", { text: part.fits ? "fits" : "overflow" }),
      );
      partList.append(item);
    }
  }

  function renderComparePanel(): void {
    comparePanel.classList.toggle("is-collapsed", !compareOpen);
    comparePanel.classList.toggle("is-open", compareOpen);
    compareToggle.setAttribute("aria-expanded", compareOpen ? "true" : "false");
    compareContents.hidden = !compareOpen;
    const showCollapsedStatus = !compareOpen && state.compareEnabled;
    compareStatusPill.hidden = !showCollapsedStatus;
    compareClear.hidden = !showCollapsedStatus;
    if (showCollapsedStatus) {
      compareStatusPill.textContent = `vs ${state.comparePreset}`;
      compareToggle.setAttribute(
        "aria-label",
        `Compare preset, comparing against ${state.comparePreset}`,
      );
      compareClear.setAttribute(
        "aria-label",
        `Clear comparison against ${state.comparePreset}`,
      );
    } else {
      compareStatusPill.textContent = "";
      compareToggle.removeAttribute("aria-label");
      compareClear.removeAttribute("aria-label");
    }
    for (const button of compareGrid.querySelectorAll<HTMLButtonElement>(
      ".compare-card",
    )) {
      const isNone = button.dataset.compareNone === "true";
      const active = isNone
        ? !state.compareEnabled
        : state.compareEnabled && button.dataset.comparePreset === state.comparePreset;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function renderParamView(): void {
    const modified = countModifiedAdvanced(state.overrides);
    simpleViewBtn.classList.toggle("is-active", !advancedOpen);
    simpleViewBtn.setAttribute("aria-pressed", advancedOpen ? "false" : "true");
    advancedToggle.classList.toggle("is-active", advancedOpen);
    advancedToggle.setAttribute("aria-pressed", advancedOpen ? "true" : "false");
    advancedToggle.setAttribute("aria-expanded", advancedOpen ? "true" : "false");
    advancedToggleLabel.textContent = advancedOpen
      ? "Advanced"
      : `Advanced (${advancedCount})`;
    if (modified > 0) {
      const badgeText = modified === 1 ? "1 modified" : `${modified} modified`;
      advancedModifiedBadge.hidden = false;
      advancedModifiedBadge.textContent = badgeText;
      advancedToggle.setAttribute(
        "aria-label",
        advancedOpen
          ? `Advanced, ${badgeText}`
          : `Advanced parameters (${advancedCount}), ${badgeText}`,
      );
    } else {
      advancedModifiedBadge.hidden = true;
      advancedModifiedBadge.textContent = "";
      advancedToggle.setAttribute(
        "aria-label",
        advancedOpen ? "Advanced" : `Advanced parameters (${advancedCount})`,
      );
    }
    advancedHost.hidden = !advancedOpen;
    const hint = must<HTMLElement>(root, "#param-view-hint");
    hint.hidden = advancedOpen;
    paramsPanel.dataset.paramView = advancedOpen ? "advanced" : "simple";
  }

  function setAdvancedOpen(open: boolean): void {
    advancedOpen = open;
    if (advancedOpen) {
      for (const details of advancedHost.querySelectorAll("details")) {
        details.open = true;
      }
    }
    render();
  }

  function formatSignedDelta(delta: number, unit: string): string {
    if (unit === "courses" || unit === "plates") {
      const sign = delta > 0 ? "+" : "";
      return `${sign}${Math.trunc(delta)} ${unit}`;
    }
    return formatDelta(delta, "mm");
  }

  function fitLabel(fits: boolean, split: boolean): string {
    if (split) {
      return "Centreline split";
    }
    return fits ? "Bed fit OK" : "Bed overflow";
  }

  function renderCompare(view: SessionView): void {
    const body = must<HTMLElement>(root, "#compare-body");
    body.hidden = !state.compareEnabled;
    body.replaceChildren();
    if (!state.compareEnabled) {
      return;
    }
    const comparison = view.comparison;
    if (comparison === undefined) {
      body.append(
        el("p", {
          class: "panel-note",
          text: "Comparison is unavailable until the current parameters evaluate.",
        }),
      );
      return;
    }

    const table = el("table", {
      class: "compare-table",
      "data-testid": "compare-table",
    });
    const head = el("thead");
    head.append(
      el("tr", {}, [
        el("th", { text: "Metric" }),
        el("th", { text: "Current" }),
        el("th", { text: state.comparePreset }),
        el("th", { text: "Delta" }),
      ]),
    );
    table.append(head);
    const tbody = el("tbody");
    for (const metric of comparison.metrics) {
      const currentText =
        metric.unit === "mm"
          ? formatMm(metric.current, 2)
          : `${metric.unit === "courses" ? Math.trunc(metric.current) : metric.current} ${metric.unit}`;
      const baselineText =
        metric.unit === "mm"
          ? formatMm(metric.baseline, 2)
          : `${metric.unit === "courses" ? Math.trunc(metric.baseline) : metric.baseline} ${metric.unit}`;
      tbody.append(
        el("tr", { "data-testid": `compare-row-${metric.key}` }, [
          el("td", { text: metric.label }),
          el("td", {
            "data-testid": `compare-current-${metric.key}`,
            text: currentText,
          }),
          el("td", {
            "data-testid": `compare-baseline-${metric.key}`,
            text: baselineText,
          }),
          el("td", {
            class: metric.delta === 0 ? "delta-zero" : "delta-signed",
            "data-testid": `compare-delta-${metric.key}`,
            text: formatSignedDelta(metric.delta, metric.unit),
          }),
        ]),
      );
    }
    tbody.append(
      el("tr", { "data-testid": "compare-row-bed_fit" }, [
        el("td", { text: "Bed fit" }),
        el("td", {
          "data-testid": "compare-current-bed_fit",
          text: fitLabel(
            comparison.status.currentFits,
            comparison.status.currentNeedsCentrelineSplit,
          ),
        }),
        el("td", {
          "data-testid": "compare-baseline-bed_fit",
          text: fitLabel(
            comparison.status.baselineFits,
            comparison.status.baselineNeedsCentrelineSplit,
          ),
        }),
        el("td", {
          "data-testid": "compare-delta-bed_fit",
          text:
            comparison.status.currentFits === comparison.status.baselineFits &&
            comparison.status.currentNeedsCentrelineSplit ===
              comparison.status.baselineNeedsCentrelineSplit
              ? "same"
              : "differs",
        }),
      ]),
    );
    table.append(tbody);
    body.append(table);
    body.append(
      el("button", {
        type: "button",
        class: "copy-btn",
        id: "apply-compare-preset",
        "data-testid": "apply-compare-preset",
        text: `Switch to ${state.comparePreset}`,
      }),
    );
  }

  function fillSplitBanner(host: HTMLElement, view: SessionView): void {
    host.replaceChildren();
    const splitPack = chosenSplitPack();
    if (splitPack !== undefined && view.printability !== undefined) {
      const fits = view.printability.fits;
      host.className = `split-banner ${fits ? "is-single" : "is-split"}`;
      host.append(
        el("strong", {
          text: fits ? "Split layout fits this bed" : "Split layout is too big",
        }),
        el("p", {
          text: fits
            ? `All ${splitPack.parts.length} parts fit. Turn long parts on the bed by the angle shown for each part.`
            : `The split layout needs a bed of ${formatMm(splitPack.bedMm, 0)} × ${formatMm(splitPack.bedMm, 0)} or larger, with a 3 mm margin.`,
        }),
      );
      return;
    }
    const split = view.split;
    if (split === undefined) {
      host.className = `${host.className.replace(/ is-\w+/g, "")} split-banner`;
      host.append(
        el("p", {
          class: "panel-note",
          text: "Centreline-split analysis is unavailable until parameters evaluate.",
        }),
      );
      return;
    }
    if (!split.needed) {
      host.className = "split-banner is-single";
      host.append(
        el("strong", {
          "data-testid":
            host.id === "split-banner"
              ? "single-piece-print"
              : "validation-single-piece",
          text: "Single-piece print",
        }),
        el("p", {
          text: `Soundboard and bowl fit the usable bed (${formatMm(split.usableWidthMm)} wide) without a centreline split.`,
        }),
      );
      return;
    }
    host.className = "split-banner is-split";
    host.append(
      el("strong", { text: "Centreline split required" }),
      el("p", {
        text: `Body width ${formatMm(split.bodyWidthMm, 2)} exceeds the usable ${formatMm(split.usableWidthMm)} bed by ${formatMm(split.overflowMm)}. Print the bowl and soundboard as centreline halves, or use a bed at least ${formatMm(split.minBedWidthUnsplitMm)} wide.`,
      }),
    );
    const readyMade = currentBakedPacks().find((pack) => pack.layoutId === "split");
    if (
      readyMade !== undefined &&
      Math.min(state.bed[0], state.bed[1]) >= readyMade.bedMm &&
      state.margin <= 3
    ) {
      host.append(
        el("p", {
          class: "ready-made-split",
          text: `A split layout for ${readyMade.bedMm} mm beds is available: choose Split under STL Downloads. ${readyMade.printed ? "" : "It has not been printed yet."}`.trim(),
        }),
      );
    }
  }

  const body3d = createBody3dView(must<HTMLElement>(root, "#body3d-stage"));

  function formatBytes(size: number): string {
    if (size < 1024) {
      return `${size} B`;
    }
    if (size < 1024 * 1024) {
      const kb = size / 1024;
      return `${kb >= 10 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
    }
    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }

  function currentBakedPacks(): readonly PresetMeshPack[] {
    if (manifest === undefined) {
      return [];
    }
    const presetId = presetIdFromName(state.preset);
    if (presetId === undefined || !isExactPresetMatch(state, presetId)) {
      return [];
    }
    return bakedPacksForPreset(manifest, state.preset);
  }

  function currentBakedPack(): PresetMeshPack | undefined {
    return packForLayout(currentBakedPacks(), stlLayoutId);
  }

  /** The chosen pack when it is a split layout, already cut to size. */
  function chosenSplitPack(): PresetMeshPack | undefined {
    const pack = currentBakedPack();
    return pack?.layoutId === "split" ? pack : undefined;
  }

  function currentView(): SessionView {
    const pack = currentBakedPack();
    return evaluateSession(
      state,
      pack === undefined ? undefined : packPartBoxes(pack),
      chosenSplitPack() !== undefined,
    );
  }

  function renderCadBadge(): void {
    const badge = must<HTMLElement>(root, "#cad-status-badge");
    badge.hidden = outlineMode === "2d";
    if (cadStatus === "loading") {
      badge.textContent = "Loading STL…";
      badge.className = "pill cad-status-badge";
      return;
    }
    if (cadStatus === "stl") {
      badge.textContent = `CAD STL (${loadedCadPack?.parts.length ?? 0} parts)`;
      badge.className = "pill cad-status-badge ok";
      return;
    }
    badge.textContent = "Live Preview";
    badge.className = "pill cad-status-badge";
  }

  function renderStlDownloads(): void {
    stlPanel.classList.toggle("is-collapsed", !stlDownloadsOpen);
    stlPanel.classList.toggle("is-open", stlDownloadsOpen);
    stlToggle.setAttribute("aria-expanded", stlDownloadsOpen ? "true" : "false");
    stlContents.hidden = !stlDownloadsOpen;
    stlContents.replaceChildren();
    if (!stlDownloadsOpen) {
      return;
    }

    const packs = currentBakedPacks();
    const pack = packForLayout(packs, stlLayoutId);
    if (pack !== undefined) {
      if (packs.length > 1) {
        const choice = el("div", {
          class: "view-toggle stl-layout-toggle",
          role: "group",
          "aria-label": "Print layout",
          "data-testid": "stl-layouts",
        });
        for (const option of packs) {
          const active = option === pack;
          choice.append(
            el("button", {
              type: "button",
              class: `view-toggle-btn${active ? " is-active" : ""}`,
              "data-stl-layout": option.layoutId,
              "data-testid": `stl-layout-${option.layoutId}`,
              "aria-pressed": active ? "true" : "false",
              text: option.layoutLabel,
            }),
          );
        }
        stlContents.append(choice);
      }
      stlContents.append(
        el("p", { class: "stl-status", "data-testid": "stl-status" }, [
          el("strong", {
            text: `${pack.parts.length} parts for a ${pack.bedMm} × ${pack.bedMm} mm bed or larger. `,
          }),
          pack.status,
        ]),
      );

      const zipLink = el("a", {
        class: "stl-zip-link",
        href: presetAssetUrl(pack.zipFile),
        download: pack.zipFile.split("/").pop() ?? "stls.zip",
        "data-testid": "stl-download-zip",
      });
      zipLink.textContent = `Download all ${pack.parts.length} STLs (.zip) · ${formatBytes(pack.zipSizeBytes)}`;
      stlContents.append(zipLink);

      const list = el("details", {
        class: "stl-part-details",
        "data-testid": "stl-part-list",
      });
      list.append(el("summary", { text: "Individual STL files" }));
      const items = el("ul", { class: "stl-part-list" });
      for (const part of pack.parts) {
        const item = el("li", { "data-testid": `stl-part-${part.id}` });
        const link = el("a", {
          href: presetAssetUrl(part.file),
          download: part.file.split("/").pop() ?? `${part.id}.stl`,
        });
        link.textContent = `${part.label} · ${formatBytes(part.sizeBytes)}`;
        item.append(link);
        items.append(item);
      }
      list.append(items);
      stlContents.append(list);
      stlContents.append(
        stlAttribution(
          pack.presetId === "r7"
            ? "Meshes of the official OpenLute OL-R1 (R7) design"
            : `Meshes of ${pack.label}, a parametric variant of the official OpenLute OL-R1 (R7) design`,
          pack.source,
        ),
      );
      return;
    }

    stlContents.append(
      el("p", {
        class: "panel-note",
        "data-testid": "stl-custom-note",
        text: "Custom or unbaked STL export is coming via headless FreeCAD.",
      }),
      stlAttribution(
        "Baked preset meshes cover the official OpenLute OL-R1 (R7) design and its parametric variants",
      ),
    );
  }

  function syncCadPreview(): void {
    const token = ++cadLoadToken;
    // The meshes are several MB, so they load only once the 3D view is open.
    const pack = outlineMode === "3d" ? currentBakedPack() : undefined;
    if (pack === undefined) {
      cadStatus = "live";
      loadedCadPack = undefined;
      body3d.setCadGroup(undefined);
      renderCadBadge();
      return;
    }
    if (
      cadStatus === "stl" &&
      loadedCadPack !== undefined &&
      presetPackKey(loadedCadPack) === presetPackKey(pack)
    ) {
      renderCadBadge();
      return;
    }
    cadStatus = "loading";
    renderCadBadge();
    void loadPresetStlGroup(pack).then(
      (group) => {
        if (token !== cadLoadToken) {
          return;
        }
        cadStatus = "stl";
        loadedCadPack = pack;
        body3d.setCadGroup(group);
        renderCadBadge();
        if (outlineMode === "3d") {
          body3d.render();
        }
      },
      () => {
        if (token !== cadLoadToken) {
          return;
        }
        cadStatus = "live";
        body3d.setCadGroup(undefined);
        renderCadBadge();
      },
    );
  }

  function renderOutlineMode(view: SessionView): void {
    const twoD = outlineMode === "2d";
    must<HTMLElement>(root, "#outline-2d-frame").hidden = !twoD;
    must<HTMLElement>(root, "#body3d-frame").hidden = twoD;
    must<HTMLButtonElement>(root, "#outline-mode-2d").classList.toggle(
      "is-active",
      twoD,
    );
    must<HTMLButtonElement>(root, "#outline-mode-3d").classList.toggle(
      "is-active",
      !twoD,
    );
    must<HTMLButtonElement>(root, "#outline-mode-2d").setAttribute(
      "aria-pressed",
      twoD ? "true" : "false",
    );
    must<HTMLButtonElement>(root, "#outline-mode-3d").setAttribute(
      "aria-pressed",
      twoD ? "false" : "true",
    );
    must<HTMLElement>(root, "#outline-panel-note").textContent = twoD
      ? "Clamped cubic B-spline scaled to body length and width, with nut, bridge, rose, neck, and pegbox."
      : "Vaulted ribbed bowl lofted from the same B-spline outline, with neck, pegbox, rose, and bridge.";

    const params = view.params;
    if (params === undefined) {
      body3d.setScene(undefined);
      return;
    }
    const mesh = buildLuteBodyMesh({
      params,
      outline: view.outline,
      centrelineSplit: view.split?.needed === true,
    });
    const ghost =
      state.compareEnabled && view.compareParams !== undefined
        ? buildLuteBodyMesh({
            params: view.compareParams,
            outline: view.compareOutline,
          })
        : undefined;
    body3d.setScene(mesh, ghost);
    if (!twoD) {
      body3d.render();
    }
  }

  function renderSplit(view: SessionView): void {
    fillSplitBanner(must<HTMLElement>(root, "#split-banner"), view);
    fillSplitBanner(must<HTMLElement>(root, "#validation-split"), view);

    const host = must<HTMLElement>(root, "#split-parts");
    host.replaceChildren();
    const split = view.split;
    if (split === undefined || !split.needed) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    host.append(
      el("h3", { text: "Half-part fit after centreline split" }),
      el("p", {
        class: "panel-note",
        "data-testid": "split-halves-fit",
        text: split.halvesFit
          ? "Every halved soundboard and bowl part fits the current bed."
          : "One or more halved parts still overflow this bed.",
      }),
    );
    const list = el("ul", {
      class: "part-list",
      "data-testid": "split-part-list",
    });
    for (const part of split.parts) {
      const item = el("li", {
        class: part.half.fits ? "ok" : "bad",
        "data-testid": `split-part-${part.name}`,
      });
      item.append(
        el("strong", { text: part.name }),
        el("span", {
          text: `unsplit ${formatMm(part.unsplit.x)} × ${formatMm(part.unsplit.y)} · overflow ${formatMm(part.unsplit.overflowMm)} · half ${formatMm(part.half.x)} × ${formatMm(part.half.y)} · min bed ${formatMm(part.minBedWidthUnsplitMm)}`,
        }),
        el("em", { text: part.half.fits ? "half fits" : "half overflow" }),
      );
      list.append(item);
    }
    host.append(list);
  }

  must<HTMLButtonElement>(root, "#outline-mode-2d").addEventListener("click", () => {
    outlineMode = "2d";
    render();
  });
  must<HTMLButtonElement>(root, "#outline-mode-3d").addEventListener("click", () => {
    outlineMode = "3d";
    render();
  });
  stlToggle.addEventListener("click", () => {
    stlDownloadsOpen = !stlDownloadsOpen;
    render();
  });
  stlContents.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const layoutId =
      target.closest<HTMLButtonElement>("[data-stl-layout]")?.dataset.stlLayout;
    if (layoutId === undefined) {
      return;
    }
    stlLayoutId = layoutId;
    plate = 0;
    render();
    // render() rebuilt the buttons, so give keyboard users their place back.
    must<HTMLButtonElement>(stlContents, `[data-stl-layout="${layoutId}"]`).focus();
  });
  must<HTMLElement>(root, "#body3d-frame").addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const presetBtn = target.closest<HTMLButtonElement>("[data-camera-preset]");
    const preset = presetBtn?.dataset.cameraPreset;
    if (
      preset === "three-quarter" ||
      preset === "top" ||
      preset === "side" ||
      preset === "back" ||
      preset === "reset"
    ) {
      body3d.setPreset(preset as CameraPreset);
    }
  });
  must<HTMLButtonElement>(root, "#body3d-zoom-in").addEventListener("click", () => {
    body3d.zoomBy(1.12);
  });
  must<HTMLButtonElement>(root, "#body3d-zoom-out").addEventListener("click", () => {
    body3d.zoomBy(1 / 1.12);
  });

  compareToggle.addEventListener("click", () => {
    compareOpen = !compareOpen;
    render();
  });

  compareClear.addEventListener("click", () => {
    state = withCompareEnabled(state, false);
    render();
  });

  compareGrid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const none = target.closest<HTMLButtonElement>("[data-compare-none]");
    if (none !== null) {
      state = withCompareEnabled(state, false);
      render();
      return;
    }
    const button = target.closest<HTMLButtonElement>("[data-compare-preset]");
    const name = button?.dataset.comparePreset;
    if (name === undefined) {
      return;
    }
    state = withComparePreset(state, name);
    render();
  });

  must<HTMLElement>(root, "#compare-body").addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("#apply-compare-preset");
    if (button === null) {
      return;
    }
    state = withPreset(state, state.comparePreset);
    plate = 0;
    render();
  });

  presetGrid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("[data-preset]");
    const name = button?.dataset.preset;
    if (name === undefined) {
      return;
    }
    state = withPreset(state, name);
    plate = 0;
    render();
  });

  must<HTMLButtonElement>(root, "#reset-preset").addEventListener("click", () => {
    state = resetOverrides(state);
    plate = 0;
    render();
  });

  simpleViewBtn.addEventListener("click", () => {
    setAdvancedOpen(false);
  });
  advancedToggle.addEventListener("click", () => {
    setAdvancedOpen(true);
  });

  paramGroups.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const row = target.closest<HTMLElement>("[data-alias]");
    const alias = row?.dataset.alias;
    if (alias === undefined) {
      return;
    }
    const value = Number(target.value);
    applyValue(alias, value, target.type === "range");
  });

  paramGroups.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "number") {
      return;
    }
    const row = target.closest<HTMLElement>("[data-alias]");
    const alias = row?.dataset.alias;
    if (alias === undefined) {
      return;
    }
    const spec = controlSpec(alias);
    if (!spec.integer) {
      return;
    }
    const value = Number(target.value);
    if (!Number.isFinite(value)) {
      return;
    }
    applyValue(alias, value, false);
    target.value = String(Math.round(value));
  });

  paramGroups.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("[data-reset-alias]");
    const alias = button?.dataset.resetAlias;
    if (alias === undefined) {
      return;
    }
    state = withoutOverride(state, alias);
    plate = 0;
    render();
  });

  function readBed(): void {
    const width = Number(must<HTMLInputElement>(root, "#bed-width").value);
    const depth = Number(must<HTMLInputElement>(root, "#bed-depth").value);
    const height = Number(must<HTMLInputElement>(root, "#bed-height").value);
    const margin = Number(must<HTMLInputElement>(root, "#bed-margin").value);
    if (![width, depth, height, margin].every((n) => Number.isFinite(n) && n > 0)) {
      return;
    }
    const bed: BedSize = [width, depth, height];
    state = { ...state, bed, margin };
    plate = 0;
    render();
  }

  must<HTMLElement>(root, "#bed-controls").addEventListener("input", readBed);

  must<HTMLButtonElement>(root, "#plate-prev").addEventListener("click", () => {
    const plates = currentView().layout?.plates ?? 1;
    plate = (plate - 1 + plates) % Math.max(plates, 1);
    render();
  });
  must<HTMLButtonElement>(root, "#plate-next").addEventListener("click", () => {
    const plates = currentView().layout?.plates ?? 1;
    plate = (plate + 1) % Math.max(plates, 1);
    render();
  });

  void fetchPresetMeshManifest().then(
    (loaded) => {
      manifest = loaded;
      render();
    },
    () => {
      manifest = { presets: {} };
      render();
    },
  );

  render();
}
