/**
 * Parser for the Markdown subset used by the bundled OpenLute documents:
 * headings, paragraphs, rules, (loose) lists, tables, standalone images, bold,
 * code, links.
 * It yields plain data, so raw HTML in a source stays literal text.
 */
export type MarkdownInline =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "strong"; readonly children: readonly MarkdownInline[] }
  | {
      readonly kind: "link";
      readonly href: string;
      readonly children: readonly MarkdownInline[];
    };

export type MarkdownBlock =
  | {
      readonly kind: "heading";
      readonly level: number;
      readonly children: readonly MarkdownInline[];
    }
  | { readonly kind: "paragraph"; readonly children: readonly MarkdownInline[] }
  | { readonly kind: "image"; readonly src: string; readonly alt: string }
  | { readonly kind: "rule" }
  | {
      readonly kind: "table";
      readonly header: readonly (readonly MarkdownInline[])[];
      readonly rows: readonly (readonly (readonly MarkdownInline[])[])[];
    }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly (readonly MarkdownBlock[])[];
    };

const HEADING = /^(#{1,6})\s+(.+)$/;
const RULE = /^-{3,}\s*$/;
const IMAGE = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const TABLE_ROW = /^\|.*\|\s*$/;
const TABLE_RULE = /^\|(?:\s*:?-+:?\s*\|)+\s*$/;
const LIST_ITEM = /^((?:[*-]|(\d+)\.)\s+)(.*)$/;

export function parseInline(source: string): MarkdownInline[] {
  const nodes: MarkdownInline[] = [];
  let cursor = 0;
  for (const match of source.matchAll(
    /`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g,
  )) {
    if (match.index > cursor) {
      nodes.push({ kind: "text", text: source.slice(cursor, match.index) });
    }
    const [whole, code, strong, label, href] = match;
    if (code !== undefined) {
      nodes.push({ kind: "code", text: code });
    } else if (strong !== undefined) {
      nodes.push({ kind: "strong", children: parseInline(strong) });
    } else {
      nodes.push({
        kind: "link",
        href: href ?? "",
        children: parseInline(label ?? ""),
      });
    }
    cursor = match.index + whole.length;
  }
  if (cursor < source.length) {
    nodes.push({ kind: "text", text: source.slice(cursor) });
  }
  return nodes;
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  return parseLines(source.split(/\r?\n/));
}

/** Cells of a table row. An escaped `|` inside a cell is not supported. */
function tableCells(line: string): MarkdownInline[][] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => parseInline(cell.trim()));
}

function startsBlock(line: string): boolean {
  return [HEADING, RULE, IMAGE, LIST_ITEM].some((pattern) => pattern.test(line));
}

function parseLines(lines: readonly string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading !== null) {
      blocks.push({
        kind: "heading",
        level: heading[1]?.length ?? 1,
        children: parseInline((heading[2] ?? "").trim()),
      });
      index += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: "rule" });
      index += 1;
      continue;
    }
    const image = IMAGE.exec(line);
    if (image !== null) {
      blocks.push({ kind: "image", alt: image[1] ?? "", src: image[2] ?? "" });
      index += 1;
      continue;
    }
    if (TABLE_ROW.test(line) && TABLE_RULE.test(lines[index + 1] ?? "")) {
      const rows: MarkdownInline[][][] = [];
      index += 2;
      while (TABLE_ROW.test(lines[index] ?? "")) {
        rows.push(tableCells(lines[index] ?? ""));
        index += 1;
      }
      blocks.push({ kind: "table", header: tableCells(line), rows });
      continue;
    }
    if (LIST_ITEM.test(line)) {
      const parsed = parseList(lines, index);
      blocks.push(parsed.block);
      index = parsed.next;
      continue;
    }
    const text = [line.trim()];
    index += 1;
    while (index < lines.length) {
      const next = lines[index] ?? "";
      if (next.trim() === "" || startsBlock(next)) {
        break;
      }
      text.push(next.trim());
      index += 1;
    }
    blocks.push({ kind: "paragraph", children: parseInline(text.join(" ")) });
  }
  return blocks;
}

/** Items may be separated by blank lines and hold indented continuation blocks. */
function parseList(
  lines: readonly string[],
  from: number,
): { block: MarkdownBlock; next: number } {
  const first = LIST_ITEM.exec(lines[from] ?? "");
  const ordered = first?.[2] !== undefined;
  const items: string[][] = [];
  let indent = 0;
  let index = from;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const current = items.at(-1);
    const marker = LIST_ITEM.exec(line);
    if (marker !== null && !RULE.test(line)) {
      if ((marker[2] !== undefined) !== ordered) {
        break;
      }
      indent = marker[1]?.length ?? 0;
      items.push([marker[3] ?? ""]);
    } else if (line.trim() === "") {
      current?.push("");
    } else if (current !== undefined && line.slice(0, indent).trim() === "") {
      current.push(line.slice(indent));
    } else {
      break;
    }
    index += 1;
  }
  return {
    block: {
      kind: "list",
      ordered,
      start: Number(first?.[2] ?? 1),
      items: items.map(parseLines),
    },
    next: index,
  };
}
