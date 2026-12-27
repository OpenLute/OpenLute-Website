import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

const text = (value: string) => ({ kind: "text", text: value }) as const;
const paragraph = (value: string) =>
  ({ kind: "paragraph", children: [text(value)] }) as const;

describe("parseInline", () => {
  it("parses bold and links around plain text", () => {
    expect(parseInline("a **b** [c](d.md).")).toEqual([
      text("a "),
      { kind: "strong", children: [text("b")] },
      text(" "),
      { kind: "link", href: "d.md", children: [text("c")] },
      text("."),
    ]);
  });

  it("keeps raw HTML as literal text", () => {
    const html = '<img src="x" onerror="alert(1)">';
    expect(parseInline(html)).toEqual([text(html)]);
  });
});

describe("parseMarkdown", () => {
  it("parses headings, rules, images, and joined paragraphs", () => {
    expect(parseMarkdown("## Title\n\none\ntwo\n\n---\n\n![alt](a.jpg)")).toEqual([
      { kind: "heading", level: 2, children: [text("Title")] },
      paragraph("one two"),
      { kind: "rule" },
      { kind: "image", alt: "alt", src: "a.jpg" },
    ]);
  });

  it("keeps loose items and indented continuations in one list", () => {
    expect(parseMarkdown("1. one\n\n2. two\n\n   more\n\n3. three\n\nafter")).toEqual([
      {
        kind: "list",
        ordered: true,
        start: 1,
        items: [
          [paragraph("one")],
          [paragraph("two"), paragraph("more")],
          [paragraph("three")],
        ],
      },
      paragraph("after"),
    ]);
  });

  it("resumes numbering after an interrupting block", () => {
    const blocks = parseMarkdown("4. four\n\n![alt](a.jpg)\n\n5. five");
    expect(blocks.map((block) => block.kind)).toEqual(["list", "image", "list"]);
    expect(blocks[2]).toMatchObject({ ordered: true, start: 5 });
  });
});
