import type { LuteParams, OutlinePoint } from "../engine";
import { formatMm } from "./format";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  return node;
}

function pathFrom(points: readonly OutlinePoint[]): string {
  if (points.length === 0) {
    return "";
  }
  const first = points[0];
  if (first === undefined) {
    return "";
  }
  const commands = [`M ${first.x} ${-first.y}`];
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];
    if (point === undefined) {
      continue;
    }
    commands.push(`L ${point.x} ${-point.y}`);
  }
  commands.push("Z");
  return commands.join(" ");
}

export interface OutlineComparison {
  readonly name: string;
  readonly params: LuteParams;
  readonly outline: readonly OutlinePoint[];
}

export interface OutlineRenderOptions {
  readonly comparison?: OutlineComparison;
  readonly centrelineSplit?: boolean;
}

export function renderOutline(
  host: SVGSVGElement,
  params: LuteParams,
  outline: readonly OutlinePoint[],
  options: OutlineRenderOptions = {},
): void {
  host.replaceChildren();

  const comparison = options.comparison;
  const neckEnd = Math.max(
    params.pegbox_front_x,
    comparison?.params.pegbox_front_x ?? 0,
  );
  const pad = 28;
  const minX = -pad;
  const maxX = neckEnd + pad;
  const half =
    Math.max(
      params.body_width / 2,
      params.pegbox_half_bottom,
      comparison === undefined ? 0 : comparison.params.body_width / 2,
      comparison === undefined ? 0 : comparison.params.pegbox_half_bottom,
    ) + pad;
  host.setAttribute("viewBox", `${minX} ${-half} ${maxX - minX} ${half * 2}`);
  host.setAttribute("role", "img");
  host.setAttribute(
    "aria-label",
    comparison === undefined
      ? `Lute outline, body ${formatMm(params.body_length)} by ${formatMm(params.body_width)}`
      : `Lute outline, body ${formatMm(params.body_length)} by ${formatMm(params.body_width)}, compared with ${comparison.name}`,
  );

  const defs = svgEl("defs");
  const wood = svgEl("linearGradient", {
    id: "wood-fill",
    x1: "0",
    y1: "0",
    x2: "1",
    y2: "1",
  });
  wood.append(
    svgEl("stop", { offset: "0%", "stop-color": "#c48a4a" }),
    svgEl("stop", { offset: "55%", "stop-color": "#a56b32" }),
    svgEl("stop", { offset: "100%", "stop-color": "#7a4a22" }),
  );
  defs.append(wood);
  host.append(defs);

  host.append(
    svgEl("line", {
      x1: String(minX + 8),
      y1: "0",
      x2: String(maxX - 8),
      y2: "0",
      class: "centreline",
    }),
  );

  host.append(
    svgEl("path", {
      d: pathFrom(outline),
      class: "body-outline",
    }),
  );

  if (comparison !== undefined) {
    host.append(
      svgEl("path", {
        d: pathFrom(comparison.outline),
        class: "compare-outline",
        "data-testid": "compare-ghost",
      }),
    );
  }

  const neck = svgEl("polygon", {
    points: [
      `${params.neck_heel_x},${-params.neck_half_heel}`,
      `${params.neck_end_x},${-params.neck_half_end}`,
      `${params.neck_end_x},${params.neck_half_end}`,
      `${params.neck_heel_x},${params.neck_half_heel}`,
    ].join(" "),
    class: "neck-shape",
  });
  host.append(neck);

  const pegbox = svgEl("polygon", {
    points: [
      `${params.pegbox_back_x},${-params.pegbox_half_bottom}`,
      `${params.pegbox_front_x},${-params.pegbox_half_top}`,
      `${params.pegbox_front_x},${params.pegbox_half_top}`,
      `${params.pegbox_back_x},${params.pegbox_half_bottom}`,
    ].join(" "),
    class: "pegbox-shape",
  });
  host.append(pegbox);

  host.append(
    svgEl("rect", {
      x: String(params.nut_back_x),
      y: String(-params.nut_half_back),
      width: String(params.nut_length),
      height: String(params.nut_half_back * 2),
      class: "nut-shape",
    }),
  );

  host.append(
    svgEl("rect", {
      x: String(params.bridge_tail_x),
      y: String(-params.bridge_treble_end_y),
      width: String(params.bridge_block_width),
      height: String(params.bridge_length),
      class: "bridge-shape",
    }),
  );

  host.append(
    svgEl("circle", {
      cx: String(params.rose_x),
      cy: "0",
      r: String(params.rose_diameter / 2),
      class: "rose-shape",
    }),
  );

  host.append(
    svgEl("line", {
      x1: String(params.soundboard_split_x),
      y1: String(-params.body_width / 2),
      x2: String(params.soundboard_split_x),
      y2: String(params.body_width / 2),
      class: "split-line",
    }),
  );

  if (options.centrelineSplit === true) {
    host.append(
      svgEl("rect", {
        x: "0",
        y: "-1.4",
        width: String(params.body_length),
        height: "2.8",
        class: "centreline-split-guide",
        "data-testid": "centreline-split-guide",
      }),
    );
    const splitLabel = svgEl("text", {
      x: String(params.body_length * 0.28),
      y: "-10",
      class: "split-guide-label",
    });
    splitLabel.textContent = "centreline split";
    host.append(splitLabel);
  }

  const courses = Math.trunc(params.courses);
  for (let i = 0; i < courses; i += 1) {
    const t = courses === 1 ? 0.5 : i / (courses - 1);
    const nutY = -params.string_spread_nut / 2 + t * params.string_spread_nut;
    const bridgeY = -params.string_spread_bridge / 2 + t * params.string_spread_bridge;
    host.append(
      svgEl("line", {
        x1: String(params.string_nut_x),
        y1: String(-nutY),
        x2: String(params.string_bridge_x),
        y2: String(-bridgeY),
        class: "string-line",
        "data-testid": "string-line",
      }),
    );
  }

  const labels: Array<{ x: number; y: number; text: string }> = [
    { x: 8, y: params.body_width / 2 + 16, text: "tail" },
    {
      x: params.body_length,
      y: params.body_width / 2 + 16,
      text: "body joint",
    },
    { x: params.string_bridge_x, y: -params.body_width / 2 - 12, text: "bridge" },
    { x: params.rose_x, y: params.rose_diameter / 2 + 14, text: "rose" },
    { x: params.nut_back_x - 6, y: -params.neck_half_end - 16, text: "nut" },
    {
      x: params.pegbox_front_x + 4,
      y: params.pegbox_half_bottom + 16,
      text: "pegbox",
    },
  ];
  for (const label of labels) {
    const text = svgEl("text", {
      x: String(label.x),
      y: String(-label.y),
      class: "landmark-label",
    });
    text.textContent = label.text;
    host.append(text);
  }

  const dim = svgEl("text", {
    x: String(params.body_length / 2),
    y: String(params.body_width / 2 + 22),
    class: "dimension-label",
  });
  dim.textContent = `${formatMm(params.body_length, 2)} × ${formatMm(params.body_width, 2)}`;
  host.append(dim);
}
