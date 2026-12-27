import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DOC_IMAGES,
  DOC_PAGES,
  OPENLUTE_REPO_URL,
  docsAssetUrl,
  resolveDocLink,
} from "./docs-content";
import { parseMarkdown } from "./markdown";

const README = `${OPENLUTE_REPO_URL}/blob/main/instruments/renaissance/OL-R1/7-course/README.md`;

describe("bundled OpenLute docs", () => {
  it("bundles the four documents with parseable content", () => {
    expect(DOC_PAGES.map((page) => page.id)).toEqual([
      "overview",
      "build-guide",
      "hardware",
      "safety",
    ]);
    for (const page of DOC_PAGES) {
      expect(parseMarkdown(page.markdown)[0]).toMatchObject({
        kind: "heading",
        level: 1,
      });
    }
  });

  it("anchors each site note to a line that is still in the upstream text", () => {
    const noted = DOC_PAGES.filter((page) => page.note !== undefined);
    expect(noted.map((page) => page.id)).toEqual(["build-guide"]);
    for (const page of noted) {
      expect(page.markdown.split("\n")).toContain(`* ${page.note?.afterItem ?? ""}`);
      // Once upstream lists the part itself, this note should go.
      expect(page.markdown).not.toContain("Brace4");
    }
  });

  it("serves every referenced image locally", () => {
    const images = DOC_PAGES.flatMap((page) => parseMarkdown(page.markdown)).filter(
      (block) => block.kind === "image",
    );
    expect(images).toHaveLength(1);
    for (const image of images) {
      const local = DOC_IMAGES.get(image.src);
      expect(local).toBeDefined();
      expect(existsSync(`public/docs/${local?.file ?? ""}`)).toBe(true);
    }
    expect(docsAssetUrl("a.jpg", "/openlute-config-params/")).toBe(
      "/openlute-config-params/docs/a.jpg",
    );
  });

  it("resolves relative links upstream and rejects unsafe schemes", () => {
    expect(resolveDocLink("LICENSE", `${OPENLUTE_REPO_URL}/blob/main/SAFETY.md`)).toBe(
      `${OPENLUTE_REPO_URL}/blob/main/LICENSE`,
    );
    expect(resolveDocLink("../../../CONTRIBUTING.md", README)).toBe(
      `${OPENLUTE_REPO_URL}/blob/main/CONTRIBUTING.md`,
    );
    expect(resolveDocLink("https://example.com/a", README)).toBe(
      "https://example.com/a",
    );
    expect(resolveDocLink("javascript:alert(1)", README)).toBeUndefined();
    expect(resolveDocLink("data:text/html,x", README)).toBeUndefined();
  });
});
