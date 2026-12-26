import type {
  BedSize,
  CentrelineSplitAnalysis,
  PlacedPart,
  PrintPlateLayout,
} from "../engine";
import { formatMm } from "./format";

const SVG_NS = "http://www.w3.org/2000/svg";

const PART_COLORS: Readonly<Record<string, string>> = {
  SoundboardBottom: "#d7b07a",
  SoundboardTop: "#c99658",
  BowlBottom: "#b7793d",
  BowlTop: "#a56b32",
  Neck: "#8d5a2b",
  Pegbox: "#6f4522",
  Fretboard: "#3f2a1c",
  Nut: "#efe4cf",
  BottomBrace1: "#c4a574",
  BottomBrace2: "#c4a574",
  BottomBrace3: "#c4a574",
  BottomBrace4: "#c4a574",
  TopBrace1: "#b8956a",
  TopBrace2: "#b8956a",
  SoundboardConnector: "#9a7b4f",
  StrapHandle: "#7d8a62",
};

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

function polygonPoints(part: PlacedPart, bedDepth: number): string {
  return part.cornersXY.map(([x, y]) => `${x},${bedDepth - y}`).join(" ");
}

export function renderBed(
  host: SVGSVGElement,
  bed: BedSize,
  margin: number,
  layout: PrintPlateLayout,
  plate: number,
  split?: CentrelineSplitAnalysis,
): void {
  host.replaceChildren();
  const pad = 12;
  host.setAttribute(
    "viewBox",
    `${-pad} ${-pad} ${bed[0] + pad * 2} ${bed[1] + pad * 2}`,
  );
  host.setAttribute("role", "img");
  host.setAttribute(
    "aria-label",
    `Print bed ${bed[0]} by ${bed[1]} millimetres, plate ${plate + 1} of ${layout.plates}`,
  );

  host.append(
    svgEl("rect", {
      x: "0",
      y: "0",
      width: String(bed[0]),
      height: String(bed[1]),
      class: "bed-plate",
    }),
  );

  for (let x = 0; x <= bed[0]; x += 25) {
    host.append(
      svgEl("line", {
        x1: String(x),
        y1: "0",
        x2: String(x),
        y2: String(bed[1]),
        class: "bed-grid",
      }),
    );
  }
  for (let y = 0; y <= bed[1]; y += 25) {
    host.append(
      svgEl("line", {
        x1: "0",
        y1: String(y),
        x2: String(bed[0]),
        y2: String(y),
        class: "bed-grid",
      }),
    );
  }

  host.append(
    svgEl("rect", {
      x: String(margin),
      y: String(margin),
      width: String(Math.max(bed[0] - 2 * margin, 0)),
      height: String(Math.max(bed[1] - 2 * margin, 0)),
      class: "bed-margin",
    }),
  );

  const splitNames = new Set<string>(split?.needed === true ? split.affectedParts : []);
  const parts = layout.parts.filter((part) => part.plate === plate);
  for (const part of parts) {
    const halved = splitNames.has(part.name);
    const group = svgEl("g", {
      class: [
        "bed-part",
        part.fits ? "is-fit" : "is-overflow",
        halved ? "is-split" : "",
      ]
        .filter((token) => token.length > 0)
        .join(" "),
    });
    group.append(
      svgEl("polygon", {
        points: polygonPoints(part, bed[1]),
        fill: PART_COLORS[part.name] ?? "#c4a574",
      }),
    );
    if (halved) {
      group.append(
        svgEl("line", {
          x1: String(part.x),
          y1: String(bed[1] - (part.y + part.depth / 2)),
          x2: String(part.x + part.width),
          y2: String(bed[1] - (part.y + part.depth / 2)),
          class: "bed-split-guide",
          "data-testid": `bed-split-${part.name}`,
        }),
      );
    }
    const label = svgEl("text", {
      x: String(part.x + part.width / 2),
      y: String(bed[1] - (part.y + part.depth / 2)),
      class: "bed-part-label",
    });
    label.textContent = halved ? `${part.name} ½` : part.name;
    group.append(label);
    host.append(group);
  }

  const caption = svgEl("text", {
    x: "0",
    y: String(bed[1] + 10),
    class: "bed-caption",
  });
  caption.textContent = `${formatMm(bed[0], 0)} × ${formatMm(bed[1], 0)} bed · ${formatMm(margin, 0)} margin · plate ${plate + 1}/${Math.max(layout.plates, 1)}`;
  host.append(caption);
}
