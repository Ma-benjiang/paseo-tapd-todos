import { safeExternalUrl } from "./tapd-helpers.ts";

export interface RichTextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  href?: string;
}

export type RichInline =
  | {
      type: "text";
      text: string;
      style: RichTextStyle;
    }
  | { type: "break" }
  | {
      type: "image";
      alt: string;
      href?: string;
      tapdImageUrl?: string;
      embeddedDataUri?: string;
    };

export interface RichTableCell {
  header: boolean;
  colspan?: number;
  rowspan?: number;
  inlines: RichInline[];
}

export type RichBlock =
  | { type: "heading"; level: 3 | 4 | 5 | 6; inlines: RichInline[] }
  | { type: "paragraph"; inlines: RichInline[] }
  | { type: "code"; text: string }
  | { type: "blockquote"; blocks: RichBlock[] }
  | { type: "list"; ordered: boolean; items: RichBlock[][] }
  | { type: "table"; rows: RichTableCell[][] }
  | { type: "divider" }
  | {
      type: "image";
      alt: string;
      href?: string;
      tapdImageUrl?: string;
      embeddedDataUri?: string;
    };

const TAPD_IMAGE_ORIGINS = new Set([
  "https://www.tapd.cn",
  "https://tapd.cn",
  "https://file.tapd.cn",
]);
const RASTER_DATA_URL = /^data:image\/(?:png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/]+=*$/i;

const DROPPED_TAGS = new Set([
  "script",
  "style",
  "template",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "noscript",
]);

const VOID_TAGS = new Set([
  "br",
  "hr",
  "img",
  "meta",
  "link",
  "input",
  "area",
  "base",
  "col",
  "source",
  "track",
  "wbr",
]);

const BLOCK_TAGS = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "hr",
  "section",
  "article",
  "header",
  "footer",
  "figure",
  "figcaption",
  "dl",
  "dt",
  "dd",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  times: "\u00d7",
  divide: "\u00f7",
  plusmn: "\u00b1",
  laquo: "\u00ab",
  raquo: "\u00bb",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  middot: "\u00b7",
  bull: "\u2022",
};

function decodeEntities(input: string): string {
  if (!input.includes("&")) return input;
  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (Object.hasOwn(NAMED_ENTITIES, lower)) {
      return NAMED_ENTITIES[lower];
    }
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return match;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return match;
    }
    return match;
  });
}

type HtmlToken =
  | { type: "text"; value: string }
  | { type: "open"; tag: string; attrs: Record<string, string>; selfClosing: boolean }
  | { type: "close"; tag: string };

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex =
    /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const name = match[1].toLowerCase();
    const rawValue = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeEntities(rawValue);
  }
  return attrs;
}

function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let cursor = 0;
  const len = html.length;

  while (cursor < len) {
    const lt = html.indexOf("<", cursor);
    if (lt === -1) {
      const text = html.slice(cursor);
      if (text) tokens.push({ type: "text", value: decodeEntities(text) });
      break;
    }
    if (lt > cursor) {
      tokens.push({ type: "text", value: decodeEntities(html.slice(cursor, lt)) });
    }
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      cursor = end === -1 ? len : end + 3;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt + 2);
      cursor = end === -1 ? len : end + 1;
      continue;
    }
    const nextChar = html[lt + 1];
    if (!nextChar || !/[a-zA-Z/]/.test(nextChar)) {
      tokens.push({ type: "text", value: "<" });
      cursor = lt + 1;
      continue;
    }
    // Find closing '>' outside quotes
    let gt = -1;
    let quote: string | null = null;
    for (let i = lt + 1; i < len; i++) {
      const ch = html[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        gt = i;
        break;
      }
    }
    if (gt === -1) {
      tokens.push({ type: "text", value: decodeEntities(html.slice(lt)) });
      break;
    }
    const inner = html.slice(lt + 1, gt).trim();
    cursor = gt + 1;
    if (!inner) continue;
    if (inner.startsWith("/")) {
      const closeMatch = /^\/\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(inner);
      if (closeMatch) {
        tokens.push({ type: "close", tag: closeMatch[1].toLowerCase() });
      }
      continue;
    }
    const openMatch = /^([a-zA-Z][a-zA-Z0-9-]*)([\s\S]*)$/.exec(inner);
    if (!openMatch) continue;
    const tag = openMatch[1].toLowerCase();
    let attrRaw = openMatch[2].trim();
    let selfClosing = VOID_TAGS.has(tag);
    if (attrRaw.endsWith("/")) {
      selfClosing = true;
      attrRaw = attrRaw.slice(0, -1).trim();
    }
    tokens.push({
      type: "open",
      tag,
      attrs: attrRaw ? parseAttributes(attrRaw) : {},
      selfClosing,
    });
  }

  return tokens;
}

type HtmlNode =
  | { kind: "text"; value: string }
  | { kind: "element"; tag: string; attrs: Record<string, string>; children: HtmlNode[] };

function buildTree(tokens: HtmlToken[]): { nodes: HtmlNode[]; hasElements: boolean } {
  const root: { kind: "element"; tag: string; attrs: Record<string, string>; children: HtmlNode[] } =
    { kind: "element", tag: "root", attrs: {}, children: [] };
  const stack = [root];
  let droppedTag: string | null = null;
  let droppedDepth = 0;
  let hasElements = false;

  for (const token of tokens) {
    if (droppedTag) {
      if (token.type === "open" && token.tag === droppedTag && !token.selfClosing) {
        droppedDepth += 1;
      } else if (token.type === "close" && token.tag === droppedTag) {
        droppedDepth -= 1;
        if (droppedDepth <= 0) {
          droppedTag = null;
          droppedDepth = 0;
        }
      }
      continue;
    }

    if (token.type === "text") {
      stack[stack.length - 1].children.push({ kind: "text", value: token.value });
      continue;
    }

    if (token.type === "open") {
      hasElements = true;
      if (DROPPED_TAGS.has(token.tag)) {
        if (!token.selfClosing) {
          droppedTag = token.tag;
          droppedDepth = 1;
        }
        continue;
      }
      const element: HtmlNode = {
        kind: "element",
        tag: token.tag,
        attrs: token.attrs,
        children: [],
      };
      stack[stack.length - 1].children.push(element);
      if (!token.selfClosing && !VOID_TAGS.has(token.tag)) {
        stack.push(element);
      }
      continue;
    }

    // Close token: pop up to matching open element if present
    for (let i = stack.length - 1; i >= 1; i--) {
      if (stack[i].tag === token.tag) {
        stack.length = i;
        break;
      }
    }
  }

  return { nodes: root.children, hasElements };
}

function buildImageInline(
  attrs: Record<string, string>,
  baseUrl?: string,
  projectId?: string,
  linkHref?: string,
): RichInline {
  const alt = attrs.alt?.trim() || "查看图片";
  const sources = [attrs["data-src"], attrs["data-original"], attrs.src]
    .map((value) => value?.trim() ?? "")
    .filter(Boolean);
  const sourceUrls = sources
    .map((value) => safeExternalUrl(value, baseUrl))
    .filter((value): value is string => Boolean(value));
  const tapdUrl = sourceUrls.find((href) => {
    try {
      const parsed = new URL(href);
      return TAPD_IMAGE_ORIGINS.has(parsed.origin) && parsed.pathname.startsWith("/tfl/");
    } catch {
      return false;
    }
  });
  const embedded = sources.find((value) => RASTER_DATA_URL.test(value));
  const href = linkHref ?? tapdUrl ?? sourceUrls[0] ?? safeExternalUrl(baseUrl) ?? undefined;

  if (!embedded && (!tapdUrl || !projectId)) {
    return {
      type: "text",
      text: alt,
      style: href ? { href } : {},
    };
  }

  return {
    type: "image",
    alt,
    ...(href ? { href } : {}),
    ...(embedded
      ? { embeddedDataUri: embedded }
      : tapdUrl
        ? { tapdImageUrl: tapdUrl }
        : {}),
  };
}

function mergeTextInlines(inlines: RichInline[]): RichInline[] {
  const merged: RichInline[] = [];
  for (const item of inlines) {
    const prev = merged[merged.length - 1];
    if (
      item.type === "text" &&
      prev?.type === "text" &&
      prev.style.bold === item.style.bold &&
      prev.style.italic === item.style.italic &&
      prev.style.underline === item.style.underline &&
      prev.style.strike === item.style.strike &&
      prev.style.code === item.style.code &&
      prev.style.href === item.style.href
    ) {
      prev.text += item.text;
    } else {
      merged.push(item.type === "text" ? { ...item, style: { ...item.style } } : item);
    }
  }
  return merged;
}

function hasVisibleInlines(inlines: RichInline[]): boolean {
  return inlines.some((item) => {
    if (item.type === "image") return true;
    if (item.type === "break") return false;
    return item.text.trim().length > 0;
  });
}

function trimEdgeBreaksAndSpace(inlines: RichInline[]): RichInline[] {
  const out = [...inlines];
  while (out.length > 0) {
    const first = out[0];
    if (first.type === "break") {
      out.shift();
      continue;
    }
    if (first.type === "text") {
      const trimmed = first.text.replace(/^\s+/, "");
      if (!trimmed) {
        out.shift();
        continue;
      }
      out[0] = { ...first, text: trimmed };
    }
    break;
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    if (last.type === "break") {
      out.pop();
      continue;
    }
    if (last.type === "text") {
      const trimmed = last.text.replace(/\s+$/, "");
      if (!trimmed) {
        out.pop();
        continue;
      }
      out[out.length - 1] = { ...last, text: trimmed };
    }
    break;
  }
  return out;
}

function normalizeInlineWhitespace(value: string, preserveNewlines = false): string {
  if (preserveNewlines) {
    return value.replace(/\r\n?/g, "\n");
  }
  return value.replace(/\s+/g, " ");
}

function collectRawText(nodes: HtmlNode[]): string {
  let text = "";
  for (const node of nodes) {
    if (node.kind === "text") {
      text += node.value;
    } else if (node.tag === "br") {
      text += "\n";
    } else {
      text += collectRawText(node.children);
    }
  }
  return text;
}

function collectInlines(
  nodes: HtmlNode[],
  style: RichTextStyle,
  baseUrl?: string,
  projectId?: string,
  preserveWhitespace = false,
): RichInline[] {
  const result: RichInline[] = [];
  for (const node of nodes) {
    if (node.kind === "text") {
      const text = preserveWhitespace
        ? normalizeInlineWhitespace(node.value, true)
        : normalizeInlineWhitespace(node.value, false);
      if (text) {
        result.push({ type: "text", text, style });
      }
      continue;
    }
    switch (node.tag) {
      case "br":
        result.push({ type: "break" });
        break;
      case "img":
        result.push(buildImageInline(node.attrs, baseUrl, projectId, style.href));
        break;
      case "strong":
      case "b":
        result.push(
          ...collectInlines(
            node.children,
            { ...style, bold: true },
            baseUrl,
            projectId,
            preserveWhitespace,
          ),
        );
        break;
      case "em":
      case "i":
        result.push(
          ...collectInlines(
            node.children,
            { ...style, italic: true },
            baseUrl,
            projectId,
            preserveWhitespace,
          ),
        );
        break;
      case "u":
        result.push(
          ...collectInlines(
            node.children,
            { ...style, underline: true },
            baseUrl,
            projectId,
            preserveWhitespace,
          ),
        );
        break;
      case "s":
      case "del":
        result.push(
          ...collectInlines(
            node.children,
            { ...style, strike: true },
            baseUrl,
            projectId,
            preserveWhitespace,
          ),
        );
        break;
      case "code":
        result.push(
          ...collectInlines(node.children, { ...style, code: true }, baseUrl, projectId, true),
        );
        break;
      case "a": {
        const href = !style.href ? safeExternalUrl(node.attrs.href, baseUrl) : null;
        result.push(
          ...collectInlines(
            node.children,
            href ? { ...style, href } : style,
            baseUrl,
            projectId,
            preserveWhitespace,
          ),
        );
        break;
      }
      default:
        result.push(
          ...collectInlines(node.children, style, baseUrl, projectId, preserveWhitespace),
        );
        break;
    }
  }
  return mergeTextInlines(result);
}

function parseTable(
  nodes: HtmlNode[],
  baseUrl?: string,
  projectId?: string,
): RichTableCell[][] {
  const rows: RichTableCell[][] = [];
  const visit = (list: HtmlNode[]) => {
    for (const node of list) {
      if (node.kind !== "element") continue;
      if (node.tag === "tr") {
        const row: RichTableCell[] = [];
        for (const cell of node.children) {
          if (cell.kind === "element" && (cell.tag === "th" || cell.tag === "td")) {
            const colspan =
              cell.attrs.colspan && /^[1-9]\d{0,2}$/.test(cell.attrs.colspan)
                ? Number(cell.attrs.colspan)
                : undefined;
            const rowspan =
              cell.attrs.rowspan && /^[1-9]\d{0,2}$/.test(cell.attrs.rowspan)
                ? Number(cell.attrs.rowspan)
                : undefined;
            const inlines = trimEdgeBreaksAndSpace(
              collectInlines(cell.children, {}, baseUrl, projectId),
            );
            row.push({
              header: cell.tag === "th",
              ...(colspan ? { colspan } : {}),
              ...(rowspan ? { rowspan } : {}),
              inlines,
            });
          }
        }
        if (row.length > 0) rows.push(row);
      } else if (
        node.tag === "thead" ||
        node.tag === "tbody" ||
        node.tag === "tfoot" ||
        node.tag === "table"
      ) {
        visit(node.children);
      }
    }
  };
  visit(nodes);
  return rows;
}

function hasBlockChild(nodes: HtmlNode[]): boolean {
  return nodes.some((node) => node.kind === "element" && BLOCK_TAGS.has(node.tag));
}

function parseBlocks(
  nodes: HtmlNode[],
  baseUrl?: string,
  projectId?: string,
): RichBlock[] {
  const blocks: RichBlock[] = [];
  let inlineBuffer: HtmlNode[] = [];

  const flushInline = () => {
    if (inlineBuffer.length === 0) return;
    const inlines = trimEdgeBreaksAndSpace(
      collectInlines(inlineBuffer, {}, baseUrl, projectId),
    );
    inlineBuffer = [];
    if (!hasVisibleInlines(inlines)) return;
    if (inlines.length === 1 && inlines[0].type === "image") {
      blocks.push(inlines[0]);
      return;
    }
    blocks.push({ type: "paragraph", inlines });
  };

  for (const node of nodes) {
    if (node.kind === "text" || !BLOCK_TAGS.has(node.tag)) {
      inlineBuffer.push(node);
      continue;
    }

    flushInline();

    switch (node.tag) {
      case "hr":
        blocks.push({ type: "divider" });
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const level =
          node.tag === "h1" || node.tag === "h2"
            ? 4
            : (Number(node.tag[1]) as 3 | 4 | 5 | 6);
        const inlines = trimEdgeBreaksAndSpace(
          collectInlines(node.children, {}, baseUrl, projectId),
        );
        if (hasVisibleInlines(inlines)) {
          blocks.push({ type: "heading", level, inlines });
        }
        break;
      }
      case "pre": {
        const text = collectRawText(node.children).replace(/\r\n?/g, "\n").replace(/\n$/, "");
        if (text.trim()) {
          blocks.push({ type: "code", text });
        }
        break;
      }
      case "blockquote": {
        const inner = parseBlocks(node.children, baseUrl, projectId);
        if (inner.length > 0) {
          blocks.push({ type: "blockquote", blocks: inner });
        }
        break;
      }
      case "ul":
      case "ol": {
        const items: RichBlock[][] = [];
        for (const child of node.children) {
          if (child.kind === "element" && child.tag === "li") {
            const inner = parseBlocks(child.children, baseUrl, projectId);
            if (inner.length > 0) items.push(inner);
          } else if (child.kind === "element") {
            const inner = parseBlocks([child], baseUrl, projectId);
            if (inner.length > 0) items.push(inner);
          }
        }
        if (items.length > 0) {
          blocks.push({ type: "list", ordered: node.tag === "ol", items });
        }
        break;
      }
      case "table": {
        const rows = parseTable(node.children, baseUrl, projectId);
        if (rows.length > 0) {
          blocks.push({ type: "table", rows });
        }
        break;
      }
      case "p":
      case "div":
      case "li":
      case "caption": {
        if (hasBlockChild(node.children)) {
          blocks.push(...parseBlocks(node.children, baseUrl, projectId));
        } else {
          const inlines = trimEdgeBreaksAndSpace(
            collectInlines(node.children, {}, baseUrl, projectId),
          );
          if (hasVisibleInlines(inlines)) {
            if (inlines.length === 1 && inlines[0].type === "image") {
              blocks.push(inlines[0]);
            } else {
              blocks.push({ type: "paragraph", inlines });
            }
          }
        }
        break;
      }
      default: {
        blocks.push(...parseBlocks(node.children, baseUrl, projectId));
        break;
      }
    }
  }

  flushInline();
  return blocks;
}

function linkifyPlainLine(line: string): RichInline[] {
  const inlines: RichInline[] = [];
  const urlRegex = /https?:\/\/[^\s<>()"'，。；：！？、]+/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      inlines.push({
        type: "text",
        text: line.slice(lastIndex, match.index),
        style: {},
      });
    }
    const raw = match[0];
    const trimmed = raw.replace(/[.,;:!?。，；：！？]+$/, "");
    const suffix = raw.slice(trimmed.length);
    const safe = safeExternalUrl(trimmed);
    if (safe) {
      inlines.push({ type: "text", text: trimmed, style: { href: safe } });
    } else {
      inlines.push({ type: "text", text: trimmed, style: {} });
    }
    if (suffix) {
      inlines.push({ type: "text", text: suffix, style: {} });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    inlines.push({ type: "text", text: line.slice(lastIndex), style: {} });
  }
  return inlines;
}

export function parseRichHtml(
  content: string | null | undefined,
  baseUrl?: string,
  projectId?: string,
): RichBlock[] {
  if (!content || !content.trim()) {
    return [];
  }
  const tokens = tokenizeHtml(content);
  const { nodes, hasElements } = buildTree(tokens);
  if (!hasElements) {
    const plain = decodeEntities(content).replace(/\r\n?/g, "\n").trim();
    if (!plain) return [];
    const lines = plain.split("\n");
    const inlines: RichInline[] = [];
    lines.forEach((line, index) => {
      if (index > 0) inlines.push({ type: "break" });
      if (line) inlines.push(...linkifyPlainLine(line));
    });
    return hasVisibleInlines(inlines) ? [{ type: "paragraph", inlines }] : [];
  }
  return parseBlocks(nodes, baseUrl, projectId);
}

function inlinesToPlainText(inlines: RichInline[]): string {
  return inlines
    .map((item) => {
      if (item.type === "break") return "\n";
      if (item.type === "image") return item.alt;
      return item.text;
    })
    .join("");
}

function blocksToPlainText(blocks: RichBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "divider":
          return "";
        case "code":
          return block.text;
        case "image":
          return block.alt;
        case "heading":
        case "paragraph":
          return inlinesToPlainText(block.inlines);
        case "blockquote":
          return blocksToPlainText(block.blocks);
        case "list":
          return block.items
            .map((item, idx) => `${block.ordered ? `${idx + 1}.` : "-"} ${blocksToPlainText(item)}`)
            .join("\n");
        case "table":
          return block.rows
            .map((row) => row.map((cell) => inlinesToPlainText(cell.inlines)).join(" | "))
            .join("\n");
      }
    })
    .filter(Boolean)
    .join("\n");
}

export function htmlToPlainText(content: string | null | undefined): string {
  return blocksToPlainText(parseRichHtml(content)).trim();
}
