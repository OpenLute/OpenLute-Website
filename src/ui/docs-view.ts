import {
  DOC_IMAGES,
  DOC_PAGES,
  OL_R1_SOURCE_URL,
  OPENLUTE_LICENSE_URL,
  OPENLUTE_REPO_URL,
  docsAssetUrl,
  resolveDocLink,
  type DocPage,
} from "./docs-content";
import { el, externalLink } from "./dom";
import { parseMarkdown, type MarkdownBlock, type MarkdownInline } from "./markdown";

function renderInline(nodes: readonly MarkdownInline[], page: DocPage): Node[] {
  return nodes.map((node) => {
    if (node.kind === "text") {
      return document.createTextNode(node.text);
    }
    if (node.kind === "code") {
      return el("code", { text: node.text });
    }
    const children = renderInline(node.children, page);
    if (node.kind === "strong") {
      return el("strong", {}, children);
    }
    const href = resolveDocLink(node.href, page.sourceUrl);
    return href === undefined ? el("span", {}, children) : externalLink(href, children);
  });
}

function headingTag(level: number): "h3" | "h4" | "h5" | "h6" {
  // Documents sit under the panel's h2, so their h1 becomes an h3.
  return (["h3", "h4", "h5"] as const)[level - 1] ?? "h6";
}

function renderBlock(block: MarkdownBlock, page: DocPage): Node {
  switch (block.kind) {
    case "heading":
      return el(headingTag(block.level), {}, renderInline(block.children, page));
    case "paragraph":
      return el("p", {}, renderInline(block.children, page));
    case "rule":
      return el("hr");
    case "table":
      return el("div", { class: "docs-table" }, [
        el("table", {}, [
          el("thead", {}, [
            el(
              "tr",
              {},
              block.header.map((cell) =>
                el("th", { scope: "col" }, renderInline(cell, page)),
              ),
            ),
          ]),
          el(
            "tbody",
            {},
            block.rows.map((row) =>
              el(
                "tr",
                {},
                row.map((cell) => el("td", {}, renderInline(cell, page))),
              ),
            ),
          ),
        ]),
      ]);
    case "image": {
      const image = DOC_IMAGES.get(block.src);
      if (image === undefined) {
        return el("p", { text: block.alt });
      }
      return el("figure", {}, [
        el("img", {
          src: docsAssetUrl(image.file),
          alt: block.alt,
          width: String(image.width),
          height: String(image.height),
        }),
        el("figcaption", { text: block.alt }),
      ]);
    }
    case "list": {
      const items = block.items.map((item) => {
        const [first, ...rest] = item;
        // Keep the item's lead text inline with its marker.
        const lead =
          first?.kind === "paragraph"
            ? renderInline(first.children, page)
            : first === undefined
              ? []
              : [renderBlock(first, page)];
        return el("li", {}, [
          ...lead,
          ...rest.map((child) => renderBlock(child, page)),
        ]);
      });
      return block.ordered
        ? el("ol", { start: String(block.start) }, items)
        : el("ul", {}, items);
    }
  }
}

function listHasItem(block: MarkdownBlock, text: string): boolean {
  return (
    block.kind === "list" &&
    block.items.some(([first]) => {
      const lead = first?.kind === "paragraph" ? first.children[0] : undefined;
      return lead?.kind === "text" && lead.text === text;
    })
  );
}

function renderPage(page: DocPage): Node[] {
  return parseMarkdown(page.markdown).flatMap((block) => {
    const node = renderBlock(block, page);
    if (page.note === undefined || !listHasItem(block, page.note.afterItem)) {
      return [node];
    }
    return [
      node,
      el("p", { class: "docs-note", role: "note", "data-testid": "docs-note" }, [
        el("strong", { text: "Configurator note: " }),
        page.note.text,
      ]),
    ];
  });
}

function renderAttribution(): HTMLElement {
  return el("div", { class: "docs-attribution", "data-testid": "docs-attribution" }, [
    el("p", {}, [
      "Documentation and pictures from ",
      externalLink(OPENLUTE_REPO_URL, ["OpenLute/OpenLute"]),
      " (",
      externalLink(OL_R1_SOURCE_URL, ["instruments/renaissance/OL-R1/7-course/"]),
      "), licensed ",
      externalLink(OPENLUTE_LICENSE_URL, ["CERN-OHL-S-2.0"]),
      ".",
    ]),
    el("p", {
      text: "These documents describe the official 7-course OL-R1 design (preset R7); non-R7 presets and custom parameters are OL-R1-derived variants, so quoted dimensions and hardware may not match them.",
    }),
  ]);
}

/** Collapsible "Build Guide & Docs" panel with one tab per bundled document. */
export function createDocsPanel(): HTMLElement {
  const toggle = el(
    "button",
    {
      type: "button",
      class: "compare-toggle",
      id: "docs-toggle",
      "data-testid": "docs-toggle",
      "aria-expanded": "false",
      "aria-controls": "docs-contents",
    },
    [
      el("span", { class: "compare-chevron", "aria-hidden": "true" }),
      el("span", { class: "compare-toggle-label", text: "Build Guide & Docs" }),
    ],
  );

  const tabs = DOC_PAGES.map((page) =>
    el("button", {
      type: "button",
      class: "view-toggle-btn",
      role: "tab",
      id: `docs-tab-${page.id}`,
      "data-testid": `docs-tab-${page.id}`,
      "aria-controls": `docs-page-${page.id}`,
      text: page.label,
    }),
  );
  const pages = DOC_PAGES.map((page) =>
    el(
      "article",
      {
        class: "docs-page",
        role: "tabpanel",
        tabindex: "0",
        id: `docs-page-${page.id}`,
        "data-testid": `docs-page-${page.id}`,
        "aria-labelledby": `docs-tab-${page.id}`,
      },
      [
        ...renderPage(page),
        el("p", { class: "docs-source" }, [
          externalLink(page.sourceUrl, ["View this page on GitHub"]),
        ]),
      ],
    ),
  );

  function select(selected: number): void {
    tabs.forEach((tab, index) => {
      const active = index === selected;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
      tab.tabIndex = active ? 0 : -1;
    });
    pages.forEach((page, index) => {
      page.hidden = index !== selected;
    });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(index));
    tab.addEventListener("keydown", (event) => {
      const targets: Record<string, number> = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      const target = targets[event.key];
      if (target === undefined) {
        return;
      }
      event.preventDefault();
      select(target);
      tabs[target]?.focus();
    });
  });
  select(0);

  const contents = el(
    "div",
    { class: "docs-contents", id: "docs-contents", "data-testid": "docs-contents" },
    [
      el(
        "div",
        {
          class: "view-toggle docs-tabs",
          role: "tablist",
          "aria-label": "OpenLute documentation",
        },
        tabs,
      ),
      ...pages,
      renderAttribution(),
    ],
  );
  contents.hidden = true;

  const panel = el(
    "section",
    {
      class: "panel compare-panel is-collapsed",
      "data-testid": "docs-panel",
      "aria-labelledby": "docs-toggle",
    },
    [el("h2", { class: "compare-summary" }, [toggle]), contents],
  );
  toggle.addEventListener("click", () => {
    const open = contents.hidden;
    contents.hidden = !open;
    panel.classList.toggle("is-collapsed", !open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  return panel;
}
