export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else {
      node.setAttribute(key, value);
    }
  }
  for (const child of children) {
    node.append(child);
  }
  return node;
}

/** Link that opens in a new tab without exposing the opener. */
export function externalLink(
  href: string,
  children: Array<Node | string>,
): HTMLAnchorElement {
  return el("a", { href, target: "_blank", rel: "noopener noreferrer" }, children);
}
