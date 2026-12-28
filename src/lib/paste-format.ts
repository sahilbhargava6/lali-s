// Converts HTML from the clipboard (Word, Google Docs, web pages) into the Blog Studio's text format,
// which ArticleContent renders: "## " / "### " headings, "- " and "1. " lists, "> " quotes,
// **bold**, *italic*, <u>underline</u>, [link](url) and "---".
// Browser only: uses DOMParser.

const BLOCK_TAGS = new Set([
  "P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "TABLE", "THEAD",
  "TBODY", "TFOOT", "TR", "TD", "TH", "HR", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "ASIDE",
  "PRE", "FIGURE", "FIGCAPTION", "DL", "DT", "DD", "NAV",
]);
const SKIP_TAGS = new Set(["STYLE", "SCRIPT", "META", "TITLE", "LINK", "HEAD", "IMG", "SVG", "VIDEO", "IFRAME", "BUTTON", "INPUT", "O:P"]);

interface InlineState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  inLink: boolean;
}

function style(el: Element, prop: string): string {
  return (el as HTMLElement).style?.getPropertyValue(prop)?.toLowerCase() ?? "";
}

function isBold(el: Element): boolean {
  const weight = style(el, "font-weight");
  if (weight) return weight === "bold" || weight === "bolder" || Number(weight) >= 600;
  return el.tagName === "B" || el.tagName === "STRONG";
}

function isItalic(el: Element): boolean {
  const fontStyle = style(el, "font-style");
  if (fontStyle) return fontStyle === "italic" || fontStyle === "oblique";
  return el.tagName === "I" || el.tagName === "EM";
}

function isUnderline(el: Element): boolean {
  return el.tagName === "U" || style(el, "text-decoration").includes("underline") || style(el, "text-decoration-line").includes("underline");
}

/** Google Docs wraps links in https://www.google.com/url?q=<real url>&... */
function cleanHref(href: string): string | null {
  try {
    const url = new URL(href);
    if (/(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.pathname === "/url" && url.searchParams.get("q")) {
      return cleanHref(url.searchParams.get("q")!);
    }
    return /^(https?|mailto|tel):$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Wraps text in markers line by line (the renderer reads formatting per line), keeping surrounding
 * spaces outside them: "**bold** next", not "**bold **next".
 */
function wrap(text: string, open: string, close = open): string {
  return text
    .split("\n")
    .map((line) => {
      const match = line.match(/^(\s*)(.*?)(\s*)$/)!;
      return match[2] ? `${match[1]}${open}${match[2]}${close}${match[3]}` : line;
    })
    .join("\n");
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.querySelectorAll("*")).some((child) => BLOCK_TAGS.has(child.tagName));
}

function inline(node: Node, state: InlineState): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/[\s\u00a0]+/g, " ");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as Element;
  if (SKIP_TAGS.has(el.tagName) || /mso-list:\s*ignore/i.test(el.getAttribute("style") ?? "")) return "";
  if (el.tagName === "BR") return "\n";

  const childState = { ...state };
  const bold = !state.bold && isBold(el);
  const italic = !state.italic && isItalic(el);
  const underline = !state.underline && !state.inLink && el.tagName !== "A" && isUnderline(el);
  // Google Docs wraps the whole paste in <b style="font-weight:normal">: isBold() reads the style, so it's not bold
  if (bold) childState.bold = true;
  if (italic) childState.italic = true;
  if (underline) childState.underline = true;

  const href = el.tagName === "A" && !state.inLink ? cleanHref(el.getAttribute("href") ?? "") : null;
  if (href) childState.inLink = true;

  let text = Array.from(el.childNodes).map((child) => inline(child, childState)).join("");
  // Block elements nested inside inline content (e.g. <p> inside <li>) end with a line break
  if (BLOCK_TAGS.has(el.tagName) && text.trim()) text += "\n";

  if (underline) text = wrap(text, "<u>", "</u>");
  if (italic) text = wrap(text, "*");
  if (bold) text = wrap(text, "**");
  if (href) {
    const label = text.trim();
    const link = `[${label.replace(/[[\]\n]/g, " ").replace(/\s+/g, " ")}](${href})`;
    text = label ? text.replace(label, () => link) : text;
  }
  return text;
}

function inlineText(nodes: Node[]): string {
  const state: InlineState = { bold: false, italic: false, underline: false, inLink: false };
  return nodes
    .map((node) => inline(node, state))
    .join("")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Text of a heading: headings are already bold, so drop bold markers */
function headingText(el: Element): string {
  return inlineText([el]).replace(/\*\*/g, "").replace(/\n/g, " ").trim();
}

function convertList(list: Element, depthBlocks: string[]): void {
  const ordered = list.tagName === "OL";
  let number = Number(list.getAttribute("start")) || 1;
  for (const item of Array.from(list.children)) {
    if (item.tagName !== "LI") {
      if (item.tagName === "UL" || item.tagName === "OL") convertList(item, depthBlocks);
      continue;
    }
    const own = Array.from(item.childNodes).filter((n) => !(n instanceof Element && (n.tagName === "UL" || n.tagName === "OL")));
    const text = inlineText(own).replace(/\n/g, " ");
    if (text) depthBlocks.push(`${ordered ? `${number++}.` : "-"} ${text}`);
    for (const nested of Array.from(item.children)) {
      if (nested.tagName === "UL" || nested.tagName === "OL") convertList(nested, depthBlocks);
    }
  }
}

/** Word pastes list items as <p class="MsoListParagraph..."> with the bullet or number in a mso-list:Ignore span. */
function wordListItem(el: Element): string | null {
  const isListPara = /MsoListParagraph/i.test(el.getAttribute("class") ?? "") || /mso-list:\s*l\d/i.test(el.getAttribute("style") ?? "");
  if (!isListPara) return null;
  const marker = Array.from(el.querySelectorAll("span")).find((span) => /mso-list:\s*ignore/i.test(span.getAttribute("style") ?? ""));
  const markerText = (marker?.textContent ?? "").replace(/[\s\u00a0]+/g, "");
  const text = inlineText([el]).replace(/\n/g, " ");
  if (!text) return null;
  const number = markerText.match(/^(\d+)[.)]$/);
  return number ? `${number[1]}. ${text}` : `- ${text}`;
}

function convertBlocks(parent: Node, blocks: string[]): void {
  let pending: Node[] = [];
  let listLines: string[] = [];

  const flushInline = () => {
    const text = inlineText(pending);
    if (text) blocks.push(text);
    pending = [];
  };
  const flushList = () => {
    if (listLines.length) blocks.push(listLines.join("\n"));
    listLines = [];
  };

  for (const node of Array.from(parent.childNodes)) {
    if (!(node instanceof Element)) {
      if (node.nodeType === Node.TEXT_NODE) pending.push(node);
      continue;
    }
    const el = node;
    const tag = el.tagName;
    if (SKIP_TAGS.has(tag)) continue;

    const wordItem = tag === "P" ? wordListItem(el) : null;
    if (wordItem) {
      flushInline();
      // A bullet list followed directly by a numbered one (or the reverse) becomes two lists
      const last = listLines[listLines.length - 1];
      if (last && last.startsWith("- ") !== wordItem.startsWith("- ")) flushList();
      listLines.push(wordItem);
      continue;
    }

    if (!BLOCK_TAGS.has(tag) && !hasBlockChild(el)) {
      pending.push(el);
      continue;
    }

    flushInline();
    flushList();

    if (/^H[1-6]$/.test(tag)) {
      const text = headingText(el);
      if (text) blocks.push(`${tag === "H1" || tag === "H2" ? "##" : "###"} ${text}`);
    } else if (tag === "UL" || tag === "OL") {
      const lines: string[] = [];
      convertList(el, lines);
      if (lines.length) blocks.push(lines.join("\n"));
    } else if (tag === "BLOCKQUOTE") {
      const text = inlineText([el]);
      if (text) blocks.push(text.split("\n").map((line) => `> ${line}`).join("\n"));
    } else if (tag === "HR") {
      blocks.push("---");
    } else if (tag === "TABLE") {
      // No tables in articles: each row becomes a list item, cells separated by dashes
      const rows = Array.from(el.querySelectorAll("tr"))
        .map((row) => Array.from(row.children).map((cell) => inlineText([cell]).replace(/\n/g, " ")).filter(Boolean).join(" – "))
        .filter(Boolean)
        .map((row) => `- ${row}`);
      if (rows.length) blocks.push(rows.join("\n"));
    } else if (hasBlockChild(el)) {
      convertBlocks(el, blocks);
    } else {
      const text = inlineText([el]);
      if (text) blocks.push(text);
    }
  }
  flushInline();
  flushList();
}

/** Returns the pasted HTML as Blog Studio text, or null if there is nothing to convert. */
export function htmlToArticleText(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: string[] = [];
  convertBlocks(doc.body, blocks);
  const text = blocks.join("\n\n").trim();
  return text || null;
}
