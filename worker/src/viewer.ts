import { escapeHtml, formatBytes, SERVICE_NAME } from "./utils";

function encodeRelativePath(relPath: string): string {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function isMarkdownEntry(filePath: string): boolean {
  return /\.(md|markdown)$/i.test(filePath);
}

export function isImageEntry(filePath: string): boolean {
  return /\.(png|jpe?g|webp|gif|svg)$/i.test(filePath);
}

export function isAutoViewableEntry(filePath: string): boolean {
  return isMarkdownEntry(filePath) || isImageEntry(filePath);
}

/**
 * Allow only safe URL schemes / relative anchors (`http://`, `https://`, `mailto:`, `#`, `/`, `./`).
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative `//`, and control characters.
 */
export function sanitizeSafeUrl(rawUrl: string): string | null {
  const cleaned = rawUrl.replace(/[\u0000-\u001f\u007f]+/g, "").trim();
  if (!cleaned) return null;
  if (
    /^https?:\/\//i.test(cleaned) ||
    /^mailto:/i.test(cleaned) ||
    cleaned.startsWith("#") ||
    cleaned.startsWith("./")
  ) {
    return cleaned;
  }
  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }
  return null;
}

function parseLinkTarget(rawInside: string): { url: string; title: string } {
  const trimmed = rawInside.trim();
  if (trimmed.startsWith("<")) {
    const closeIdx = trimmed.indexOf(">");
    if (closeIdx > 0) {
      const url = trimmed.slice(1, closeIdx);
      const rest = trimmed.slice(closeIdx + 1).trim();
      const titleMatch = /^(?:"([^"]*)"|'([^']*)')$/.exec(rest);
      return { url, title: titleMatch ? titleMatch[1] ?? titleMatch[2] ?? "" : "" };
    }
  }
  const titleMatch = /^(\S+)\s+(?:"([^"]*)"|'([^']*)')$/.exec(trimmed);
  if (titleMatch) {
    return { url: titleMatch[1], title: titleMatch[2] ?? titleMatch[3] ?? "" };
  }
  return { url: trimmed, title: "" };
}

function findBalancedParenEnd(str: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (ch === "\\" && i + 1 < str.length) {
      i++;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function applyInlineFormatting(escapedText: string): string {
  return escapedText
    .replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+?)__/g, "<strong>$1</strong>")
    .replace(/~~([^~]+?)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g, "$1<em>$2</em>");
}

function renderInline(rawText: string): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000T${idx}\u0000`;
  };

  // 1. Protect inline code spans first so inner syntax & HTML stay literal/escaped
  let out = "";
  let i = 0;
  while (i < rawText.length) {
    if (rawText[i] === "\\" && i + 1 < rawText.length && /[\\`*_{}[\]()#+\-.!|>~]/.test(rawText[i + 1])) {
      out += escapeHtml(rawText[i + 1]);
      i += 2;
      continue;
    }
    if (rawText[i] === "`") {
      let tickLen = 0;
      while (i + tickLen < rawText.length && rawText[i + tickLen] === "`") {
        tickLen++;
      }
      const fence = "`".repeat(tickLen);
      const closeIdx = rawText.indexOf(fence, i + tickLen);
      if (closeIdx !== -1) {
        let codeBody = rawText.slice(i + tickLen, closeIdx);
        if (codeBody.startsWith(" ") && codeBody.endsWith(" ") && codeBody.trim().length > 0) {
          codeBody = codeBody.slice(1, -1);
        }
        out += stash(`<code>${escapeHtml(codeBody)}</code>`);
        i = closeIdx + tickLen;
        continue;
      }
    }
    out += rawText[i];
    i++;
  }

  // 2. Parse images ![alt](url) and links [text](url)
  let linked = "";
  i = 0;
  while (i < out.length) {
    const isImage = out[i] === "!" && out[i + 1] === "[";
    const isLink = out[i] === "[";
    if (isImage || isLink) {
      const labelStart = isImage ? i + 2 : i + 1;
      const closeBracket = out.indexOf("]", labelStart);
      if (closeBracket !== -1 && out[closeBracket + 1] === "(") {
        const closeParen = findBalancedParenEnd(out, closeBracket + 1);
        if (closeParen !== -1) {
          const label = out.slice(labelStart, closeBracket);
          const rawTarget = out.slice(closeBracket + 2, closeParen);
          const { url, title } = parseLinkTarget(rawTarget);
          const safeUrl = sanitizeSafeUrl(url);

          if (isImage) {
            if (safeUrl) {
              const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
              linked += stash(
                `<img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(label)}"${titleAttr} loading="lazy" />`,
              );
            } else {
              linked += stash(`<span class="blocked-url">[图片链接已拦截: ${escapeHtml(label || "image")}]</span>`);
            }
          } else {
            const innerHtml = applyInlineFormatting(escapeHtml(label)).replace(/\u0000T(\d+)\u0000/g, (_, idx) => {
              return tokens[Number(idx)] ?? "";
            });
            if (safeUrl) {
              const isExternal = /^https?:\/\//i.test(safeUrl);
              const extra = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
              const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
              linked += stash(`<a href="${escapeHtml(safeUrl)}"${titleAttr}${extra}>${innerHtml}</a>`);
            } else {
              linked += stash(`<span class="blocked-url" title="不安全链接已过滤">${innerHtml}</span>`);
            }
          }
          i = closeParen + 1;
          continue;
        }
      }
    }
    linked += out[i];
    i++;
  }

  // 3. Escape all remaining raw HTML characters before inline formatting
  const escaped = escapeHtml(linked);
  const formatted = applyInlineFormatting(escaped);
  return formatted.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? "");
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
      continue;
    }
    if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseTableAlignments(line: string): Array<"left" | "center" | "right" | null> | null {
  if (!line.includes("|")) return null;
  const cells = splitTableRow(line);
  if (cells.length === 0) return null;
  const aligns: Array<"left" | "center" | "right" | null> = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) aligns.push("center");
    else if (right) aligns.push("right");
    else if (left) aligns.push("left");
    else aligns.push(null);
  }
  return aligns;
}

function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-") || "section"
  );
}

interface ListItemNode {
  indent: number;
  ordered: boolean;
  task: "checked" | "unchecked" | null;
  lines: string[];
  children: ListBlockNode[];
}

interface ListBlockNode {
  ordered: boolean;
  items: ListItemNode[];
}

function matchListLine(line: string): { indent: number; ordered: boolean; content: string } | null {
  const ul = /^(\s*)[-*+]\s+(.*)$/.exec(line);
  if (ul) {
    return { indent: ul[1].length, ordered: false, content: ul[2] };
  }
  const ol = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
  if (ol) {
    return { indent: ol[1].length, ordered: true, content: ol[2] };
  }
  return null;
}

function parseListBlock(lines: string[], startIndex: number): { html: string; nextIndex: number } {
  const first = matchListLine(lines[startIndex]);
  if (!first) return { html: "", nextIndex: startIndex };

  const root: ListBlockNode = { ordered: first.ordered, items: [] };
  const stack: ListBlockNode[] = [root];
  const indentStack: number[] = [first.indent];
  let idx = startIndex;

  while (idx < lines.length) {
    const line = lines[idx];
    if (line.trim() === "") {
      // Peek ahead: if next non-empty line is also a list item, consume blank line; otherwise end list
      let look = idx + 1;
      while (look < lines.length && lines[look].trim() === "") look++;
      if (look < lines.length && matchListLine(lines[look])) {
        idx = look;
        continue;
      }
      break;
    }

    const matched = matchListLine(line);
    if (!matched) {
      // Continuation line for the latest item if indented
      const currentBlock = stack[stack.length - 1];
      const lastItem = currentBlock.items[currentBlock.items.length - 1];
      if (lastItem && /^\s{2,}\S/.test(line)) {
        lastItem.lines.push(line.trim());
        idx++;
        continue;
      }
      break;
    }

    let task: "checked" | "unchecked" | null = null;
    let body = matched.content;
    const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(body);
    if (taskMatch) {
      task = taskMatch[1].toLowerCase() === "x" ? "checked" : "unchecked";
      body = taskMatch[2];
    }

    const item: ListItemNode = {
      indent: matched.indent,
      ordered: matched.ordered,
      task,
      lines: [body],
      children: [],
    };

    const topIndent = indentStack[indentStack.length - 1];
    if (matched.indent > topIndent) {
      const parentBlock = stack[stack.length - 1];
      const parentItem = parentBlock.items[parentBlock.items.length - 1];
      const childBlock: ListBlockNode = { ordered: matched.ordered, items: [item] };
      if (parentItem) {
        parentItem.children.push(childBlock);
      } else {
        parentBlock.items.push(item);
      }
      stack.push(childBlock);
      indentStack.push(matched.indent);
    } else {
      while (indentStack.length > 1 && matched.indent < indentStack[indentStack.length - 1]) {
        stack.pop();
        indentStack.pop();
      }
      const targetBlock = stack[stack.length - 1];
      if (targetBlock.ordered !== matched.ordered && stack.length === 1) {
        break;
      }
      targetBlock.items.push(item);
    }
    idx++;
  }

  const renderBlock = (block: ListBlockNode): string => {
    const tag = block.ordered ? "ol" : "ul";
    const itemsHtml = block.items
      .map((item) => {
        const textHtml = renderInline(item.lines.join(" "));
        const childrenHtml = item.children.map(renderBlock).join("");
        if (item.task) {
          const checkedAttr = item.task === "checked" ? " checked" : "";
          return `<li class="task-item"><label><input type="checkbox" disabled${checkedAttr} /><span>${textHtml}</span></label>${childrenHtml}</li>`;
        }
        return `<li>${textHtml}${childrenHtml}</li>`;
      })
      .join("");
    return `<${tag}>${itemsHtml}</${tag}>`;
  };

  return { html: renderBlock(root), nextIndex: idx };
}

function renderMarkdownBlocks(lines: string[]): string {
  const parts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i++;
      continue;
    }

    // 1. Fenced code block (``` or ~~~)
    const fenceMatch = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*).*$/.exec(line);
    if (fenceMatch) {
      const fenceChar = fenceMatch[2][0];
      const fenceLen = fenceMatch[2].length;
      const lang = fenceMatch[3] || "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeMatch = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).exec(lines[i]);
        if (closeMatch) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const codeText = codeLines.join("\n");
      const langLabel = escapeHtml(lang || "text");
      parts.push(
        `<div class="md-code"><div class="md-code-bar"><span>${langLabel}</span><button class="btn-mini copy-block-btn" type="button">复制</button></div><pre><code>${escapeHtml(codeText)}</code></pre></div>`,
      );
      continue;
    }

    // 2. ATX Heading (# .. ######)
    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2];
      const id = escapeHtml(slugifyHeading(rawText));
      parts.push(`<h${level} id="${id}">${renderInline(rawText)}</h${level}>`);
      i++;
      continue;
    }

    // 3. Horizontal rule
    if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
      parts.push("<hr />");
      i++;
      continue;
    }

    // 4. Blockquote
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      parts.push(`<blockquote>${renderMarkdownBlocks(quoteLines)}</blockquote>`);
      continue;
    }

    // 5. GFM Table
    if (line.includes("|") && i + 1 < lines.length) {
      const aligns = parseTableAlignments(lines[i + 1]);
      if (aligns) {
        const headers = splitTableRow(line);
        const colCount = Math.max(headers.length, aligns.length);
        const ths = Array.from({ length: colCount }, (_, col) => {
          const align = aligns[col];
          const style = align ? ` style="text-align:${align}"` : "";
          return `<th${style}>${renderInline(headers[col] ?? "")}</th>`;
        }).join("");
        i += 2;
        const bodyRows: string[] = [];
        while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
          const cells = splitTableRow(lines[i]);
          const tds = Array.from({ length: colCount }, (_, col) => {
            const align = aligns[col];
            const style = align ? ` style="text-align:${align}"` : "";
            return `<td${style}>${renderInline(cells[col] ?? "")}</td>`;
          }).join("");
          bodyRows.push(`<tr>${tds}</tr>`);
          i++;
        }
        parts.push(
          `<div class="table-wrap"><table><thead><tr>${ths}</tr></thead><tbody>${bodyRows.join("")}</tbody></table></div>`,
        );
        continue;
      }
    }

    // 6. Lists (ordered, unordered, task lists)
    if (matchListLine(line)) {
      const { html, nextIndex } = parseListBlock(lines, i);
      parts.push(html);
      i = nextIndex;
      continue;
    }

    // 7. Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(\s*)(`{3,}|~{3,})/.test(lines[i]) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*(?:[-*_]\s*){3,}$/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !matchListLine(lines[i])
    ) {
      if (lines[i].includes("|") && i + 1 < lines.length && parseTableAlignments(lines[i + 1])) {
        break;
      }
      paraLines.push(lines[i]);
      i++;
    }
    const paraHtml = paraLines
      .map((l) => (/\s{2}$/.test(l) ? `${renderInline(l.trimEnd())}<br />` : renderInline(l.trim())))
      .join(" ");
    parts.push(`<p>${paraHtml}</p>`);
  }

  return parts.join("\n");
}

export function renderMarkdownToHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  return renderMarkdownBlocks(normalized.split("\n"));
}

const SHARED_VIEWER_STYLES = `
  :root {
    color-scheme: light dark;
    --bg: #fafafa;
    --surface: #ffffff;
    --subtle: #f4f4f5;
    --topbar: rgba(250, 250, 250, 0.86);
    --fg: #18181b;
    --muted: #71717a;
    --border: #e4e4e7;
    --accent: #2563eb;
    --accent-soft: rgba(37, 99, 235, 0.1);
    --checker-a: #f4f4f5;
    --checker-b: #e4e4e7;
    --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #09090b;
      --surface: #111114;
      --subtle: #18181b;
      --topbar: rgba(9, 9, 11, 0.86);
      --fg: #f4f4f5;
      --muted: #a1a1aa;
      --border: #27272a;
      --accent: #60a5fa;
      --accent-soft: rgba(96, 165, 250, 0.14);
      --checker-a: #18181b;
      --checker-b: #222227;
    }
  }
  :root[data-theme="dark"] {
    --bg: #09090b;
    --surface: #111114;
    --subtle: #18181b;
    --topbar: rgba(9, 9, 11, 0.86);
    --fg: #f4f4f5;
    --muted: #a1a1aa;
    --border: #27272a;
    --accent: #60a5fa;
    --accent-soft: rgba(96, 165, 250, 0.14);
    --checker-a: #18181b;
    --checker-b: #222227;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font-sans);
    -webkit-font-smoothing: antialiased;
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: var(--topbar);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .topbar-inner {
    max-width: 960px;
    margin: 0 auto;
    padding: 10px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .doc-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex-wrap: wrap;
  }
  .doc-title {
    font-weight: 650;
    font-size: 14.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 36ch;
  }
  .pill {
    font-family: var(--font-mono);
    font-size: 11.5px;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--subtle);
    border: 1px solid var(--border);
    color: var(--muted);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
  }
  .btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 11px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--fg);
    font-family: inherit;
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    white-space: nowrap;
  }
  .btn:hover { background: var(--subtle); }
  .btn.active {
    background: var(--accent-soft);
    color: var(--accent);
    border-color: transparent;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%) translateY(12px);
    background: var(--fg);
    color: var(--bg);
    padding: 8px 15px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 600;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.16s ease, transform 0.16s ease;
    z-index: 50;
  }
  .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
`;

const SHARED_VIEWER_SCRIPT = `
  const toast = document.getElementById("toast");
  let toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1600);
  }
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (!ok) throw new Error("Copy failed");
  }
  function getTheme() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  const themeBtn = document.getElementById("themeBtn");
  function syncThemeLabel() {
    if (!themeBtn) return;
    themeBtn.textContent = getTheme() === "dark" ? "浅色" : "深色";
  }
  try {
    const saved = localStorage.getItem("demo-share-theme");
    if (saved === "dark" || saved === "light") document.documentElement.setAttribute("data-theme", saved);
  } catch {}
  syncThemeLabel();
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = getTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("demo-share-theme", next); } catch {}
      syncThemeLabel();
    });
  }
`;

export function renderMarkdownViewerPage(params: {
  title: string;
  entry: string;
  bytes: number;
  markdown: string;
}): string {
  const displayTitle = params.title || params.entry;
  const bodyHtml = renderMarkdownToHtml(params.markdown);
  const rawJson = JSON.stringify(params.markdown)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
  const safeFileHref = `./${encodeRelativePath(params.entry)}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(displayTitle)}</title>
  <style>
    ${SHARED_VIEWER_STYLES}
    .wrap {
      max-width: 820px;
      margin: 26px auto 64px;
      padding: 0 18px;
    }
    .article {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 32px 36px;
      line-height: 1.75;
      font-size: 15.5px;
      word-break: break-word;
    }
    .article > :first-child { margin-top: 0; }
    .article > :last-child { margin-bottom: 0; }
    .article h1, .article h2, .article h3, .article h4, .article h5, .article h6 {
      margin: 1.45em 0 0.55em;
      line-height: 1.3;
      letter-spacing: -0.02em;
      font-weight: 700;
    }
    .article h1 { font-size: 1.85em; padding-bottom: 0.3em; border-bottom: 1px solid var(--border); }
    .article h2 { font-size: 1.42em; padding-bottom: 0.22em; border-bottom: 1px solid var(--border); }
    .article h3 { font-size: 1.18em; }
    .article p { margin: 0 0 1em; }
    .article a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
    .article .blocked-url { color: var(--muted); text-decoration: line-through; }
    .article code {
      font-family: var(--font-mono);
      font-size: 0.87em;
      background: var(--subtle);
      border: 1px solid var(--border);
      padding: 1px 5px;
      border-radius: 5px;
    }
    .md-code {
      margin: 1.1em 0;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      background: var(--subtle);
    }
    .md-code-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 12px;
      border-bottom: 1px solid var(--border);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--muted);
    }
    .btn-mini {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--fg);
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .md-code pre {
      margin: 0;
      padding: 13px 14px;
      overflow-x: auto;
      font-family: var(--font-mono);
      font-size: 13px;
      line-height: 1.6;
    }
    .md-code pre code { background: none; border: 0; padding: 0; font-size: inherit; }
    .article blockquote {
      margin: 1em 0;
      padding: 6px 14px;
      border-left: 3px solid var(--accent);
      background: var(--subtle);
      border-radius: 0 8px 8px 0;
      color: var(--muted);
    }
    .article blockquote p:last-child { margin-bottom: 0; }
    .article ul, .article ol { margin: 0 0 1em; padding-left: 1.5em; }
    .article li { margin: 0.3em 0; }
    .article li.task-item { list-style: none; margin-left: -1.2em; }
    .article li.task-item label { display: inline-flex; align-items: baseline; gap: 7px; }
    .article hr { border: 0; border-top: 1px solid var(--border); margin: 1.6em 0; }
    .table-wrap { overflow-x: auto; margin: 1.1em 0; border: 1px solid var(--border); border-radius: 10px; }
    .article table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .article th, .article td { padding: 9px 12px; border-bottom: 1px solid var(--border); text-align: left; }
    .article th { background: var(--subtle); font-weight: 650; }
    .article tr:last-child td { border-bottom: 0; }
    .article img { max-width: 100%; height: auto; border-radius: 8px; border: 1px solid var(--border); }
    @media (max-width: 640px) {
      .wrap { margin: 14px auto 44px; padding: 0 12px; }
      .article { padding: 20px 18px; font-size: 15px; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="doc-meta">
        <span class="doc-title">${escapeHtml(displayTitle)}</span>
        <span class="pill">${escapeHtml(params.entry)}</span>
        <span class="pill">${escapeHtml(formatBytes(params.bytes))}</span>
      </div>
      <div class="actions">
        <button class="btn" id="copyMdBtn" type="button">复制 Markdown</button>
        <a class="btn" href="?raw=1">原始文件 (?raw=1)</a>
        <a class="btn" href="${escapeHtml(safeFileHref)}" download="${escapeHtml(params.entry)}">下载</a>
        <button class="btn" id="themeBtn" type="button">深色</button>
      </div>
    </div>
  </header>
  <main class="wrap">
    <article class="article">${bodyHtml}</article>
  </main>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <script>
    (function () {
      ${SHARED_VIEWER_SCRIPT}
      const RAW_MARKDOWN = ${rawJson};
      const copyMdBtn = document.getElementById("copyMdBtn");
      if (copyMdBtn) {
        copyMdBtn.addEventListener("click", async () => {
          try {
            await copyText(RAW_MARKDOWN);
            showToast("已复制 Markdown 原文 ✓");
          } catch {
            showToast("复制失败，请通过 ?raw=1 查看原文");
          }
        });
      }
      document.querySelectorAll(".copy-block-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const codeEl = btn.closest(".md-code")?.querySelector("pre code");
          if (!codeEl) return;
          try {
            await copyText(codeEl.textContent || "");
            btn.textContent = "已复制 ✓";
            setTimeout(() => { btn.textContent = "复制"; }, 1400);
          } catch {
            showToast("复制失败");
          }
        });
      });
    })();
  </script>
</body>
</html>`;
}

export function renderImageViewerPage(params: {
  title: string;
  entry: string;
  bytes: number;
}): string {
  const displayTitle = params.title || params.entry;
  const imgSrc = `./${encodeRelativePath(params.entry)}`;
  const fileName = params.entry.split("/").pop() || params.entry;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(displayTitle)} · ${escapeHtml(SERVICE_NAME)}</title>
  <style>
    ${SHARED_VIEWER_STYLES}
    .stage-wrap {
      min-height: calc(100vh - 56px);
      display: grid;
      place-items: center;
      padding: 24px;
    }
    .canvas {
      max-width: 100%;
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
      background: var(--surface);
      display: inline-flex;
      justify-content: center;
      align-items: center;
      overflow: auto;
    }
    .canvas.checker {
      background-image:
        linear-gradient(45deg, var(--checker-a) 25%, transparent 25%),
        linear-gradient(-45deg, var(--checker-a) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, var(--checker-b) 75%),
        linear-gradient(-45deg, transparent 75%, var(--checker-b) 75%);
      background-size: 20px 20px;
      background-position: 0 0, 0 10px, 10px -10px, -10px 0;
    }
    .canvas img {
      display: block;
      max-width: min(92vw, 1280px);
      max-height: calc(100vh - 140px);
      width: auto;
      height: auto;
      border-radius: 6px;
      cursor: zoom-in;
    }
    .canvas.actual {
      max-width: calc(100vw - 32px);
    }
    .canvas.actual img {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="doc-meta">
        <span class="doc-title">${escapeHtml(displayTitle)}</span>
        <span class="pill">${escapeHtml(params.entry)}</span>
        <span class="pill">${escapeHtml(formatBytes(params.bytes))}</span>
        <span class="pill" id="dimPill" hidden></span>
      </div>
      <div class="actions">
        <button class="btn" id="checkerBtn" type="button">棋盘背景</button>
        <button class="btn" id="zoomBtn" type="button">100% 原尺寸</button>
        <a class="btn" href="?raw=1" target="_blank" rel="noopener noreferrer">打开原图 (?raw=1)</a>
        <a class="btn" href="${escapeHtml(imgSrc)}" download="${escapeHtml(fileName)}">下载</a>
        <button class="btn" id="themeBtn" type="button">深色</button>
      </div>
    </div>
  </header>
  <main class="stage-wrap">
    <div class="canvas checker" id="canvas">
      <img id="previewImg" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(displayTitle)}" />
    </div>
  </main>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <script>
    (function () {
      ${SHARED_VIEWER_SCRIPT}
      const canvas = document.getElementById("canvas");
      const img = document.getElementById("previewImg");
      const checkerBtn = document.getElementById("checkerBtn");
      const zoomBtn = document.getElementById("zoomBtn");
      const dimPill = document.getElementById("dimPill");

      if (checkerBtn && canvas) {
        checkerBtn.classList.add("active");
        checkerBtn.addEventListener("click", () => {
          const on = canvas.classList.toggle("checker");
          checkerBtn.classList.toggle("active", on);
        });
      }

      function toggleZoom() {
        if (!canvas || !zoomBtn) return;
        const actual = canvas.classList.toggle("actual");
        zoomBtn.classList.toggle("active", actual);
        zoomBtn.textContent = actual ? "适应屏幕" : "100% 原尺寸";
      }
      if (zoomBtn) zoomBtn.addEventListener("click", toggleZoom);
      if (img) {
        img.addEventListener("click", toggleZoom);
        const updateDims = () => {
          if (dimPill && img.naturalWidth > 0) {
            dimPill.textContent = img.naturalWidth + " × " + img.naturalHeight;
            dimPill.hidden = false;
          }
        };
        if (img.complete) updateDims();
        else img.addEventListener("load", updateDims);
      }
    })();
  </script>
</body>
</html>`;
}
