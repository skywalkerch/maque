import DOMPurify from "dompurify";
import {
  Marked,
  type RendererObject,
  type TokenizerAndRendererExtension,
  type Tokens,
} from "marked";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import {
  formatWikiMarkdown,
  isImageWikiTarget,
  parseWikiImageSize,
  parseWikiInner,
} from "./wiki";

const CALLOUT_TYPE_ALIASES: Record<string, { type: string; emoji: string }> = {
  note: { type: "info", emoji: "💡" },
  info: { type: "info", emoji: "💡" },
  hint: { type: "tip", emoji: "✨" },
  tip: { type: "tip", emoji: "✨" },
  success: { type: "success", emoji: "✅" },
  check: { type: "success", emoji: "✅" },
  warning: { type: "warning", emoji: "⚠️" },
  attention: { type: "warning", emoji: "⚠️" },
  danger: { type: "danger", emoji: "🚨" },
  important: { type: "danger", emoji: "🚨" },
  caution: { type: "danger", emoji: "🚨" },
  error: { type: "danger", emoji: "🚨" },
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string) {
  return escapeHtml(value);
}

function encodeAttr(value: string) {
  return encodeURIComponent(value).replace(/'/g, "%27");
}

function decodeAttr(value: string | null) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function startAt(pattern: RegExp, src: string) {
  const match = pattern.exec(src);
  return match ? match.index : undefined;
}

const markdownExtensions: TokenizerAndRendererExtension[] = [
  {
    name: "mathBlock",
    level: "block",
    start(src: string) {
      return startAt(
        /^ {0,3}(?:\$\$(?!\$)|\\\[|\\begin\{[A-Za-z*]+\})/m,
        src,
      );
    },
    tokenizer(src: string) {
      let match =
        /^ {0,3}\$\$(?!\$)[ \t]*(?:\n[ \t]*)?([\s\S]*?)\$\$[ \t]*(?:\n+|$)/.exec(
          src,
        );
      if (match) {
        return {
          type: "mathBlock",
          raw: match[0],
          text: match[1].replace(/^\n+|\n+$/g, "").trim(),
        };
      }
      match =
        /^ {0,3}\\\[[ \t]*(?:\n[ \t]*)?([\s\S]*?)\\\][ \t]*(?:\n+|$)/.exec(
          src,
        );
      if (match) {
        return {
          type: "mathBlock",
          raw: match[0],
          text: match[1].replace(/^\n+|\n+$/g, "").trim(),
        };
      }
      match =
        /^ {0,3}\\begin\{([A-Za-z*]+)\}([\s\S]*?)\\end\{\1\}[ \t]*(?:\n+|$)/.exec(
          src,
        );
      if (match) {
        return {
          type: "mathBlock",
          raw: match[0],
          text: `\\begin{${match[1]}}${match[2]}\\end{${match[1]}}`,
        };
      }
      return undefined;
    },
    renderer(token) {
      const latex = String(token.text ?? "");
      return `<div data-type="math" data-latex="${encodeAttr(latex)}">${escapeHtml(latex)}</div>`;
    },
  },
  {
    name: "mathInline",
    level: "inline",
    start(src: string) {
      const candidates = [
        src.indexOf("$"),
        src.indexOf("\\("),
        src.indexOf("\\["),
      ].filter((index) => index >= 0);
      return candidates.length ? Math.min(...candidates) : undefined;
    },
    tokenizer(src: string) {
      let match = /^\$\$([^\n$]+?)\$\$/.exec(src);
      if (match) {
        return {
          type: "mathInline",
          raw: match[0],
          text: match[1].trim(),
          display: true,
        };
      }
      match = /^\\\((.+?)\\\)/.exec(src);
      if (match) {
        return {
          type: "mathInline",
          raw: match[0],
          text: match[1].trim(),
          display: false,
        };
      }
      match = /^\\\[(.+?)\\\]/.exec(src);
      if (match) {
        return {
          type: "mathInline",
          raw: match[0],
          text: match[1].trim(),
          display: true,
        };
      }
      match = /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<![\s\\])\$(?!\d)/.exec(src);
      if (match) {
        return {
          type: "mathInline",
          raw: match[0],
          text: match[1].trim(),
          display: false,
        };
      }
      return undefined;
    },
    renderer(token) {
      const latex = String(token.text ?? "");
      const display = token.display ? ' data-display="true"' : "";
      return `<span data-type="math-inline"${display} data-latex="${encodeAttr(latex)}">${escapeHtml(latex)}</span>`;
    },
  },
  {
    name: "wikiLink",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("[[");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      if (src.startsWith("![[")) return undefined;
      const match = /^\[\[([^\]\n]+)\]\]/.exec(src);
      if (!match) return undefined;
      const parsed = parseWikiInner(match[1]);
      if (!parsed.target) return undefined;
      return {
        type: "wikiLink",
        raw: match[0],
        target: parsed.target,
        label: parsed.label,
      };
    },
    renderer(token) {
      const target = String(token.target ?? "");
      const label = String(token.label ?? "");
      return `<span data-type="wiki-link" data-target="${encodeAttr(target)}" data-label="${encodeAttr(label)}">${escapeHtml(label || target)}</span>`;
    },
  },
  {
    name: "wikiEmbedInline",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("![[");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      const match = /^!\[\[([^\]\n]+)\]\]/.exec(src);
      if (!match) return undefined;
      const parsed = parseWikiInner(match[1]);
      if (!parsed.target) return undefined;
      if (isImageWikiTarget(parsed.target)) {
        const size = parseWikiImageSize(parsed.label);
        return {
          type: "wikiEmbedInline",
          raw: match[0],
          image: true,
          target: parsed.target,
          label: size.alt,
          width: size.width,
          height: size.height,
        };
      }
      return {
        type: "wikiEmbedInline",
        raw: match[0],
        image: false,
        target: parsed.target,
        label: parsed.label,
      };
    },
    renderer(token) {
      if (token.image) {
        const width = token.width ? ` width="${token.width}"` : "";
        const height = token.height ? ` height="${token.height}"` : "";
        return `<img src="${escapeAttr(String(token.target ?? ""))}" alt="${escapeAttr(String(token.label ?? ""))}"${width}${height}>`;
      }
      const target = String(token.target ?? "");
      const label = String(token.label ?? "");
      return `<span data-type="wiki-link" data-target="${encodeAttr(target)}" data-label="${encodeAttr(label)}" data-embed="true">${escapeHtml(label || target)}</span>`;
    },
  },
  {
    name: "wikiEmbedBlock",
    level: "block",
    start(src: string) {
      return startAt(/^ {0,3}!\[\[/m, src);
    },
    tokenizer(src: string) {
      const match = /^ {0,3}!\[\[([^\]\n]+)\]\][ \t]*(?:\n+|$)/.exec(src);
      if (!match) return undefined;
      const parsed = parseWikiInner(match[1]);
      if (!parsed.target) return undefined;
      const image = isImageWikiTarget(parsed.target);
      if (image) {
        const size = parseWikiImageSize(parsed.label);
        return {
          type: "wikiEmbedBlock",
          raw: match[0],
          kind: "image",
          target: parsed.target,
          label: parsed.label,
          alt: size.alt,
          width: size.width,
          height: size.height,
        };
      }
      return {
        type: "wikiEmbedBlock",
        raw: match[0],
        kind: "doc",
        target: parsed.target,
        label: parsed.label,
      };
    },
    renderer(token) {
      const target = String(token.target ?? "");
      const label = String(token.label ?? "");
      if (token.kind === "image") {
        const width = token.width ? ` data-width="${token.width}"` : "";
        const height = token.height ? ` data-height="${token.height}"` : "";
        const widthAttr = token.width ? ` width="${token.width}"` : "";
        const heightAttr = token.height ? ` height="${token.height}"` : "";
        return `<div data-type="wiki-embed" data-target="${encodeAttr(target)}" data-label="${encodeAttr(label)}" data-kind="image" data-src="${encodeAttr(target)}"${width}${height}><img src="${escapeAttr(target)}" alt="${escapeAttr(String(token.alt ?? target))}"${widthAttr}${heightAttr}></div>`;
      }
      return `<div data-type="wiki-embed" data-target="${encodeAttr(target)}" data-label="${encodeAttr(label)}" data-kind="doc"><span class="wiki-embed-fallback">${escapeHtml(label || target)}</span></div>`;
    },
  },
  {
    name: "footnoteDef",
    level: "block",
    start(src: string) {
      return startAt(/^ {0,3}\[\^[^\]\s]+\]:/m, src);
    },
    tokenizer(src: string) {
      const first = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)(?:\n|$)/.exec(src);
      if (!first) return undefined;
      let raw = first[0];
      let rest = src.slice(first[0].length);
      const bodyLines = [first[2] ?? ""];
      while (rest) {
        const lineMatch = /^([^\n]*)(?:\n|$)/.exec(rest);
        if (!lineMatch) break;
        const line = lineMatch[1];
        if (!/^(?: {2,}|\t)\S/.test(line)) break;
        raw += lineMatch[0];
        bodyLines.push(line.replace(/^(?: {1,4}|\t)/, ""));
        rest = rest.slice(lineMatch[0].length);
      }
      const inner = bodyLines.join("\n").trim();
      return {
        type: "footnoteDef",
        raw,
        id: first[1],
        tokens: inner ? this.lexer.blockTokens(inner, []) : [],
      };
    },
    renderer(token) {
      const id = String(token.id ?? "");
      const content = this.parser.parse(token.tokens ?? []);
      return `<div data-type="footnote-def" data-footnote-id="${encodeAttr(id)}">${content || "<p></p>"}</div>`;
    },
  },
  {
    name: "footnoteRef",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("[^");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      const match = /^\[\^([^\]\s]+)\]/.exec(src);
      if (!match) return undefined;
      return { type: "footnoteRef", raw: match[0], id: match[1] };
    },
    renderer(token) {
      const id = String(token.id ?? "");
      return `<sup data-type="footnote-ref" data-footnote-id="${encodeAttr(id)}">[${escapeHtml(id)}]</sup>`;
    },
  },
  {
    name: "superscript",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("^");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      const match = /^\^([^\s^](?:[^\n^]*?[^\s^])?)\^(?!\^)/.exec(src);
      if (!match) return undefined;
      return {
        type: "superscript",
        raw: match[0],
        text: match[1],
        tokens: this.lexer.inlineTokens(match[1]),
      };
    },
    renderer(token) {
      return `<sup>${this.parser.parseInline(token.tokens ?? [])}</sup>`;
    },
  },
  {
    name: "subscript",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("~");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      if (src.startsWith("~~")) return undefined;
      const match = /^~([^\s~](?:[^\n~]*?[^\s~])?)~(?!~)/.exec(src);
      if (!match) return undefined;
      return {
        type: "subscript",
        raw: match[0],
        text: match[1],
        tokens: this.lexer.inlineTokens(match[1]),
      };
    },
    renderer(token) {
      return `<sub>${this.parser.parseInline(token.tokens ?? [])}</sub>`;
    },
  },
  {
    name: "highlight",
    level: "inline",
    start(src: string) {
      const index = src.indexOf("==");
      return index >= 0 ? index : undefined;
    },
    tokenizer(src: string) {
      const match = /^==(?![\s=])([^=\n]*[^\s=\n])==(?!=)/.exec(src);
      if (!match) return undefined;
      return {
        type: "highlight",
        raw: match[0],
        text: match[1],
        tokens: this.lexer.inlineTokens(match[1]),
      };
    },
    renderer(token) {
      return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`;
    },
  },
  {
    name: "detailsBlock",
    level: "block",
    start(src: string) {
      return startAt(/^ {0,3}<details(?:[\s>])/im, src);
    },
    tokenizer(src: string) {
      const match =
        /^ {0,3}<details(\s[^>]*)?>([\s\S]*?)<\/details>[ \t]*(?:\n+|$)/i.exec(
          src,
        );
      if (!match) return undefined;
      const attributes = match[1] ?? "";
      const body = match[2] ?? "";
      const summaryMatch = /<summary[^>]*>([\s\S]*?)<\/summary>/i.exec(body);
      const summary = (summaryMatch?.[1] ?? "")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .trim();
      const inner = (summaryMatch ? body.replace(summaryMatch[0], "") : body)
        .replace(/^\n+|\n+$/g, "");
      return {
        type: "detailsBlock",
        raw: match[0],
        summary: summary || "折叠内容",
        open: /\bopen\b/i.test(attributes),
        tokens: inner ? this.lexer.blockTokens(inner, []) : [],
      };
    },
    renderer(token) {
      const summary = String(token.summary ?? "折叠内容");
      return `<div data-type="details-block" data-summary="${encodeAttr(summary)}" data-open="${token.open ? "true" : "false"}">${this.parser.parse(token.tokens ?? []) || "<p></p>"}</div>`;
    },
  },
];

const markdownRenderer: RendererObject = {
  image(token: Tokens.Image) {
    const rawAlt = token.text ?? "";
    const sizeMatch = /\|(\d{1,5})(?:x(\d{1,5}))?$/.exec(rawAlt);
    const alt = sizeMatch ? rawAlt.slice(0, sizeMatch.index).trim() : rawAlt;
    const width = sizeMatch ? Number(sizeMatch[1]) : null;
    const height = sizeMatch?.[2] ? Number(sizeMatch[2]) : null;
    const widthAttr = width ? ` width="${width}"` : "";
    const heightAttr = height ? ` height="${height}"` : "";
    const title = token.title
      ? ` title="${escapeAttr(String(token.title))}"`
      : "";
    return `<img src="${escapeAttr(String(token.href ?? ""))}" alt="${escapeAttr(alt)}"${title}${widthAttr}${heightAttr}>`;
  },
  code(token: Tokens.Code) {
    const language = String(token.lang ?? "")
      .trim()
      .split(/\s+/)[0]
      ?.toLowerCase();
    if (language === "mermaid") {
      return `<div data-type="diagram-block" data-code="${encodeAttr(token.text.trim())}"></div>`;
    }
    return false;
  },
};

const markdownParser = new Marked({
  gfm: true,
  breaks: true,
  renderer: markdownRenderer,
  extensions: markdownExtensions,
});

const ALLOWED_ATTRIBUTES = [
  "class",
  "href",
  "src",
  "alt",
  "title",
  "colspan",
  "rowspan",
  "width",
  "height",
  "target",
  "rel",
  "style",
  "align",
  "open",
  "checked",
  "disabled",
  "type",
  "start",
  "data-type",
  "data-display",
  "data-callout-type",
  "data-emoji",
  "data-latex",
  "data-code",
  "data-url",
  "data-title",
  "data-provider",
  "data-kind",
  "data-iframe",
  "data-render",
  "data-scene",
  "data-svg",
  "data-stickers",
  "data-emojis",
  "data-language",
  "data-tabs",
  "data-active-tab",
  "data-collapsed",
  "data-wrap",
  "data-line-numbers",
  "data-memo-id",
  "data-memo-title",
  "data-memo-excerpt",
  "data-memo-updated-at",
  "data-doc-id",
  "data-doc-title",
  "data-doc-excerpt",
  "data-doc-book",
  "data-doc-updated-at",
  "data-table-id",
  "data-table-title",
  "data-table-icon",
  "data-summary",
  "data-open",
  "data-images",
  "data-variant",
  "data-month",
  "data-events",
  "data-date",
  "data-question",
  "data-options",
  "data-records",
  "data-salt",
  "data-iv",
  "data-cipher",
  "data-hint",
  "data-file-name",
  "data-file-path",
  "data-file-size",
  "data-file-mime",
  "data-file-data",
  "data-columns",
  "data-target-type",
  "data-target-id",
  "data-label",
  "data-embed",
  "data-footnote-id",
  "data-src",
  "data-width",
  "data-height",
];

export function sanitizeEditorHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ["input", "iframe"],
    ADD_ATTR: ALLOWED_ATTRIBUTES,
    ADD_DATA_URI_TAGS: ["img"],
  });
}

function normalizeTaskListHtml(html: string) {
  if (!/type=["']?checkbox/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const findOwnCheckbox = (item: Element) =>
    Array.from(item.querySelectorAll('input[type="checkbox"]')).find(
      (checkbox) => checkbox.closest("li") === item,
    ) ?? null;
  const convertTaskItem = (item: Element, checkbox: Element) => {
    const checked = checkbox.hasAttribute("checked");
    const nextSibling = checkbox.nextSibling;
    if (nextSibling?.nodeType === Node.TEXT_NODE) {
      nextSibling.textContent = (nextSibling.textContent ?? "").replace(
        /^\s+/,
        "",
      );
    }
    checkbox.remove();
    item.setAttribute("data-type", "taskItem");
    item.setAttribute("data-checked", String(checked));
    const content = doc.createElement("div");
    let paragraph: HTMLParagraphElement | null = null;
    const ensureParagraph = () => {
      if (!paragraph) {
        paragraph = doc.createElement("p");
        content.appendChild(paragraph);
      }
      return paragraph;
    };
    Array.from(item.childNodes).forEach((child) => {
      if (
        child.nodeType === 1 &&
        ["UL", "OL", "P", "DIV", "PRE", "BLOCKQUOTE"].includes(
          child.nodeName,
        )
      ) {
        paragraph = null;
        content.appendChild(child);
        return;
      }
      ensureParagraph().appendChild(child);
    });
    if (!content.firstChild) {
      content.appendChild(doc.createElement("p"));
    }
    item.appendChild(content);
  };
  let changed = false;
  Array.from(doc.querySelectorAll("ul")).forEach((list) => {
    const items = Array.from(list.children).filter(
      (child) => child.nodeName === "LI",
    );
    const taskItems = items.filter((item) => Boolean(findOwnCheckbox(item)));
    if (!taskItems.length) return;
    changed = true;
    const replacements: Element[] = [];
    let currentList: HTMLUListElement | null = null;
    let currentIsTaskList = false;
    const startList = (isTaskList: boolean) => {
      const nextList = doc.createElement("ul");
      if (isTaskList) {
        nextList.setAttribute("data-type", "taskList");
      } else {
        Array.from(list.attributes).forEach((attribute) => {
          if (attribute.name !== "data-type") {
            nextList.setAttribute(attribute.name, attribute.value);
          }
        });
      }
      replacements.push(nextList);
      currentList = nextList;
      currentIsTaskList = isTaskList;
    };
    items.forEach((item) => {
      const checkbox = findOwnCheckbox(item);
      const isTaskItem = Boolean(checkbox);
      if (!currentList || currentIsTaskList !== isTaskItem) {
        startList(isTaskItem);
      }
      if (checkbox && currentList) {
        convertTaskItem(item, checkbox);
      }
      currentList?.appendChild(item);
    });
    list.replaceWith(...replacements);
  });
  return changed ? doc.body.innerHTML : html;
}

function fenceMarkerForLine(line: string) {
  return /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1] ?? null;
}

function closesFenceLine(line: string, opener: string) {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match) return false;
  return (
    match[1][0] === opener[0] && match[1].length >= opener.length
  );
}

function preprocessMarkdown(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const result: string[] = [];
  let lineIndex = 0;
  while (lineIndex < lines.length) {
    const opener = fenceMarkerForLine(lines[lineIndex]);
    if (opener) {
      result.push(lines[lineIndex]);
      lineIndex += 1;
      while (lineIndex < lines.length) {
        const line = lines[lineIndex];
        result.push(line);
        lineIndex += 1;
        if (closesFenceLine(line, opener)) break;
      }
      continue;
    }
    result.push(
      lines[lineIndex].replace(
        /^(\s*)[-*+]\s+\[([ xX])\]\s*$/,
        (_match, indent: string, mark: string) =>
          `${indent}- [${mark}] \u200b`,
      ),
    );
    lineIndex += 1;
  }
  return result.join("\n");
}

function leadingLineText(paragraph: Element) {
  let text = "";
  for (const child of Array.from(paragraph.childNodes)) {
    if (child.nodeName === "BR") break;
    text += child.textContent ?? "";
  }
  return text;
}

function stripLeadingLine(paragraph: Element) {
  for (const child of Array.from(paragraph.childNodes)) {
    paragraph.removeChild(child);
    if (child.nodeName === "BR") break;
  }
  const first = paragraph.firstChild;
  if (first?.nodeType === Node.TEXT_NODE) {
    first.textContent = (first.textContent ?? "").replace(/^[ \t]+/, "");
  }
}

function normalizeCalloutsAndDetails(html: string) {
  if (!/\[!|<\s*details/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  let changed = false;

  Array.from(doc.querySelectorAll("blockquote")).forEach((quote) => {
    const firstParagraph = Array.from(quote.children).find(
      (child) => child.tagName === "P",
    );
    if (!firstParagraph) return;
    const firstLine = leadingLineText(firstParagraph).trim();
    const match = /^\[!([A-Za-z]+)\][+-]?(?:[ \t]+(.*))?$/.exec(firstLine);
    if (!match) return;
    const meta =
      CALLOUT_TYPE_ALIASES[match[1].toLowerCase()] ??
      CALLOUT_TYPE_ALIASES.info;
    const title = (match[2] ?? "").trim();
    stripLeadingLine(firstParagraph);
    const hasContent =
      (firstParagraph.textContent ?? "").trim().length > 0 ||
      firstParagraph.querySelector("*") !== null;
    if (!hasContent) firstParagraph.remove();
    const callout = doc.createElement("div");
    callout.setAttribute("data-type", "callout");
    callout.setAttribute("data-callout-type", meta.type);
    callout.setAttribute("data-emoji", meta.emoji);
    callout.setAttribute("data-title", encodeAttr(title));
    Array.from(quote.childNodes).forEach((child) => {
      callout.appendChild(child);
    });
    if (!callout.firstChild) callout.appendChild(doc.createElement("p"));
    quote.replaceWith(callout);
    changed = true;
  });

  Array.from(doc.querySelectorAll("details")).forEach((details) => {
    const summaryElement = Array.from(details.children).find(
      (child) => child.tagName === "SUMMARY",
    );
    const summary =
      (summaryElement?.textContent ?? "").trim() || "折叠内容";
    const block = doc.createElement("div");
    block.setAttribute("data-type", "details-block");
    block.setAttribute("data-summary", encodeAttr(summary));
    block.setAttribute("data-open", String(details.hasAttribute("open")));
    Array.from(details.childNodes).forEach((child) => {
      if (child !== summaryElement) block.appendChild(child);
    });
    if (!block.firstChild) block.appendChild(doc.createElement("p"));
    details.replaceWith(block);
    changed = true;
  });

  return changed ? doc.body.innerHTML : html;
}

export function markdownToHtml(markdown: string) {
  if (!markdown) return "";
  const source = preprocessMarkdown(markdown);
  const rawHtml = markdownParser.parse(source, { async: false }) as string;
  return normalizeTaskListHtml(
    sanitizeEditorHtml(normalizeCalloutsAndDetails(rawHtml)),
  );
}

function createTurndown() {
  const service = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    fence: "```",
    emDelimiter: "*",
    strongDelimiter: "**",
    hr: "---",
    br: "\n",
  });
  service.use(gfm);

  service.addRule("strikethrough", {
    filter: (node) => ["DEL", "S", "STRIKE"].includes(node.nodeName),
    replacement: (content) => `~~${content}~~`,
  });

  service.addRule("highlight", {
    filter: ["mark"],
    replacement: (content) => `==${content}==`,
  });

  service.addRule("superscript", {
    filter: (node) =>
      node.nodeName === "SUP" &&
      (node as HTMLElement).getAttribute("data-type") !== "footnote-ref",
    replacement: (content) => `^${content}^`,
  });

  service.addRule("subscript", {
    filter: ["sub"],
    replacement: (content) => `~${content}~`,
  });

  service.addRule("wikiLink", {
    filter: (node) =>
      node.nodeName === "SPAN" &&
      (node as HTMLElement).getAttribute("data-type") === "wiki-link",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      return formatWikiMarkdown(
        decodeAttr(element.getAttribute("data-target")),
        decodeAttr(element.getAttribute("data-label")),
        element.getAttribute("data-embed") === "true",
      );
    },
  });

  service.addRule("wikiEmbed", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "wiki-embed",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      return `\n\n${formatWikiMarkdown(
        decodeAttr(element.getAttribute("data-target")),
        decodeAttr(element.getAttribute("data-label")),
        true,
      )}\n\n`;
    },
  });

  service.addRule("footnoteRef", {
    filter: (node) =>
      node.nodeName === "SUP" &&
      (node as HTMLElement).getAttribute("data-type") === "footnote-ref",
    replacement: (_content, node) => {
      const id = decodeAttr(
        (node as HTMLElement).getAttribute("data-footnote-id"),
      );
      return `[^${id}]`;
    },
  });

  service.addRule("footnoteDef", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "footnote-def",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const id = decodeAttr(element.getAttribute("data-footnote-id"));
      const body = service.turndown(element.innerHTML).trim();
      const lines = body ? body.split("\n") : [""];
      const [first = "", ...rest] = lines;
      const formatted = [
        `[^${id}]: ${first}`.trimEnd(),
        ...rest.map((line) => (line ? `    ${line}` : "")),
      ].join("\n");
      return `\n\n${formatted}\n\n`;
    },
  });

  service.addRule("imageWithSize", {
    filter: "img",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const src = element.getAttribute("src") ?? "";
      const title = element.getAttribute("title");
      const rawAlt = element.getAttribute("alt") ?? "";
      const width = Number.parseInt(
        element.getAttribute("width") || element.style.width || "",
        10,
      );
      const height = Number.parseInt(
        element.getAttribute("height") || element.style.height || "",
        10,
      );
      let alt = rawAlt;
      if (Number.isFinite(width) && width > 0) {
        alt = `${rawAlt}|${width}${
          Number.isFinite(height) && height > 0 ? `x${height}` : ""
        }`;
      }
      const titlePart = title
        ? ` "${title.replace(/["\\]/g, "\\$&")}"`
        : "";
      return `![${alt.replace(/\]/g, "\\]")}](${src}${titlePart})`;
    },
  });

  service.addRule("tableRowAlignment", {
    filter: "tr",
    replacement: (content, node) => {
      const row = node as HTMLTableRowElement;
      const cells = Array.from(row.childNodes).filter(
        (child): child is HTMLTableCellElement =>
          child.nodeType === 1 &&
          ["TH", "TD"].includes((child as Element).nodeName),
      );
      const isHeadingRow =
        row.parentElement?.nodeName === "THEAD" ||
        (cells.length > 0 && cells.every((cell) => cell.nodeName === "TH"));
      if (!isHeadingRow) return `\n${content}`;
      const borderCells = cells
        .map((cell) => {
          const align = (
            cell.getAttribute("align") ||
            cell.style.textAlign ||
            ""
          ).toLowerCase();
          const border =
            align === "left"
              ? ":--"
              : align === "right"
                ? "--:"
                : align === "center"
                  ? ":-:"
                  : "---";
          return ` ${border} |`;
        })
        .join("");
      return `\n${content}\n|${borderCells}`;
    },
  });

  service.addRule("linkAutolink", {
    filter: (node) => {
      if (node.nodeName !== "A") return false;
      const element = node as HTMLElement;
      const href = element.getAttribute("href") ?? "";
      const title = element.getAttribute("title");
      return Boolean(
        !title &&
        href &&
        element.textContent === href &&
        /^(?:https?:\/\/|mailto:)/i.test(href),
      );
    },
    replacement: (_content, node) => {
      const href = (node as HTMLElement).getAttribute("href") ?? "";
      return `<${href}>`;
    },
  });

  service.addRule("taskListItemLabel", {
    filter: (node) => {
      if (node.nodeName !== "LABEL") return false;
      const parent = (node as HTMLElement).parentElement;
      if (!parent || parent.nodeName !== "LI") return false;
      return (
        parent.getAttribute("data-type") === "taskItem" ||
        parent.hasAttribute("data-checked")
      );
    },
    replacement: () => "",
  });

  service.addRule("taskItem", {
    filter: (node) =>
      node.nodeName === "LI" &&
      ((node as HTMLElement).getAttribute("data-type") === "taskItem" ||
        (node as HTMLElement).hasAttribute("data-checked")),
    replacement: (content, node) => {
      const element = node as HTMLElement;
      const checked =
        element.getAttribute("data-checked") === "true" ||
        Boolean(element.querySelector('input[type="checkbox"]:checked'));
      const prefix = checked ? "- [x] " : "- [ ] ";
      const normalized = content.replace(/^\n+|\n+$/g, "");
      const indented = normalized
        .split("\n")
        .map((line, index) =>
          index === 0 ? line : `${" ".repeat(prefix.length)}${line}`,
        )
        .join("\n");
      return `${prefix}${indented}${element.nextSibling ? "\n" : ""}`;
    },
  });

  service.addRule("callout", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "callout",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const internalType = element.getAttribute("data-callout-type") || "info";
      const markdownType =
        {
          info: "note",
          tip: "tip",
          success: "success",
          warning: "warning",
          danger: "danger",
        }[internalType] ?? "note";
      const title = decodeAttr(element.getAttribute("data-title")).trim();
      const body = service.turndown(element.innerHTML).trim();
      const header = `> [!${markdownType}]${title ? ` ${title}` : ""}`;
      const quotedBody = body
        ? body
            .split("\n")
            .map((line) => (line ? `> ${line}` : ">"))
            .join("\n")
        : "";
      return `\n\n${header}${quotedBody ? `\n${quotedBody}` : ""}\n\n`;
    },
  });

  service.addRule("embed", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "embed",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const title = decodeAttr(element.getAttribute("data-title")) || "嵌入内容";
      const url = decodeAttr(element.getAttribute("data-url"));
      const kind = element.getAttribute("data-kind") || "bookmark";
      const provider = element.getAttribute("data-provider") || "web";
      if (kind === "bookmark") return `\n\n[${title}](${url})\n\n`;
      const iframeSrc = decodeAttr(element.getAttribute("data-iframe"));
      const renderMode = element.getAttribute("data-render") || "";
      return `\n\n<div data-type="embed" data-url="${encodeAttr(
        url,
      )}" data-title="${encodeAttr(title)}" data-provider="${encodeAttr(
        provider,
      )}" data-kind="embed" data-iframe="${encodeAttr(
        iframeSrc,
      )}" data-render="${encodeAttr(renderMode)}"></div>\n\n`;
    },
  });

  service.addRule("drawingBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "drawing-block",
    replacement: (_content, node) => {
      const kind =
        (node as HTMLElement).getAttribute("data-kind") === "mindmap"
          ? "脑图"
          : "画板";
      const title =
        decodeAttr((node as HTMLElement).getAttribute("data-title")) ||
        `未命名${kind}`;
      return `\n\n> ${kind === "脑图" ? "🧠" : "🖊"} ${kind}：${title}\n\n`;
    },
  });

  service.addRule("whiteboardBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "whiteboard-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const title =
        decodeAttr(element.getAttribute("data-title")) || "自由画板";
      const scene = element.getAttribute("data-scene") || "";
      const svg = element.getAttribute("data-svg") || "";
      return `\n\n<div data-type="whiteboard-block" data-title="${encodeAttr(
        title,
      )}" data-scene="${scene}" data-svg="${svg}"></div>\n\n`;
    },
  });

  service.addRule("diagramBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "diagram-block",
    replacement: (_content, node) => {
      const code = decodeAttr((node as HTMLElement).getAttribute("data-code"));
      return `\n\n\`\`\`mermaid\n${code}\n\`\`\`\n\n`;
    },
  });

  service.addRule("mathBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "math-block",
    replacement: (_content, node) => {
      const latex = decodeAttr((node as HTMLElement).getAttribute("data-latex"));
      return `\n\n$$\n${latex}\n$$\n\n`;
    },
  });

  service.addRule("math", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "math",
    replacement: (_content, node) => {
      const latex = decodeAttr((node as HTMLElement).getAttribute("data-latex"));
      return `\n\n$$\n${latex}\n$$\n\n`;
    },
  });

  service.addRule("mathInline", {
    filter: (node) =>
      node.nodeName === "SPAN" &&
      (node as HTMLElement).getAttribute("data-type") === "math-inline",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const latex = decodeAttr(element.getAttribute("data-latex"));
      const display = element.getAttribute("data-display") === "true";
      const canUseDollarInline =
        Boolean(latex) &&
        !/[\n$]/.test(latex) &&
        latex.trim() === latex &&
        !latex.endsWith("\\");
      if (display) {
        return !/[\n$]/.test(latex) && latex.trim() === latex
          ? `$$${latex}$$`
          : `\\[${latex}\\]`;
      }
      return canUseDollarInline ? `$${latex}$` : `\\(${latex}\\)`;
    },
  });

  service.addRule("memoBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "memo-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const memoId = decodeAttr(element.getAttribute("data-memo-id"));
      const title = decodeAttr(element.getAttribute("data-memo-title"));
      const excerpt = decodeAttr(element.getAttribute("data-memo-excerpt"));
      const updatedAt = element.getAttribute("data-memo-updated-at") || "0";
      return `\n\n<div data-type="memo-block" data-memo-id="${encodeAttr(
        memoId,
      )}" data-memo-title="${encodeAttr(title)}" data-memo-excerpt="${encodeAttr(
        excerpt,
      )}" data-memo-updated-at="${encodeAttr(updatedAt)}"></div>\n\n`;
    },
  });

  service.addRule("docReference", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "doc-reference",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const docId = decodeAttr(element.getAttribute("data-doc-id"));
      const title = decodeAttr(element.getAttribute("data-doc-title"));
      const excerpt = decodeAttr(element.getAttribute("data-doc-excerpt"));
      const book = decodeAttr(element.getAttribute("data-doc-book"));
      const updatedAt = element.getAttribute("data-doc-updated-at") || "0";
      return `\n\n<div data-type="doc-reference" data-doc-id="${encodeAttr(
        docId,
      )}" data-doc-title="${encodeAttr(title)}" data-doc-excerpt="${encodeAttr(
        excerpt,
      )}" data-doc-book="${encodeAttr(book)}" data-doc-updated-at="${encodeAttr(
        updatedAt,
      )}"></div>\n\n`;
    },
  });

  service.addRule("databaseBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "database-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const tableId = decodeAttr(element.getAttribute("data-table-id"));
      const title = decodeAttr(element.getAttribute("data-table-title"));
      const icon = decodeAttr(element.getAttribute("data-table-icon"));
      return `\n\n<div data-type="database-block" data-table-id="${encodeAttr(
        tableId,
      )}" data-table-title="${encodeAttr(title)}" data-table-icon="${encodeAttr(
        icon,
      )}"></div>\n\n`;
    },
  });

  service.addRule("stickerBoard", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "sticker-board",
    replacement: (_content, node) => {
      const stickers = decodeAttr(
        (node as HTMLElement).getAttribute("data-stickers"),
      );
      return `\n\n<div data-type="sticker-board" data-stickers="${encodeAttr(
        stickers,
      )}"></div>\n\n`;
    },
  });

  service.addRule("emojiRow", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "emoji-row",
    replacement: (_content, node) => {
      const emojis = decodeAttr(
        (node as HTMLElement).getAttribute("data-emojis"),
      );
      return `\n\n<div data-type="emoji-row" data-emojis="${encodeAttr(
        emojis || "[]",
      )}"></div>\n\n`;
    },
  });

  service.addRule("detailsBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "details-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const summary =
        decodeAttr(element.getAttribute("data-summary")) || "折叠内容";
      const open = element.getAttribute("data-open") !== "false";
      const body = service.turndown(element.innerHTML).trim();
      return `\n\n<details${open ? " open" : ""}>\n<summary>${escapeHtml(
        summary,
      )}</summary>\n\n${body}\n\n</details>\n\n`;
    },
  });

  service.addRule("columnsBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "columns-block",
    replacement: (_content, node) =>
      `\n\n<div data-type="columns-block">${(node as HTMLElement).innerHTML}</div>\n\n`,
  });

  service.addRule("galleryBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "gallery-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const variant = element.getAttribute("data-variant") || "gallery";
      const images = decodeAttr(element.getAttribute("data-images")) || "[]";
      return `\n\n<div data-type="gallery-block" data-variant="${encodeAttr(
        variant,
      )}" data-images="${encodeAttr(images)}"></div>\n\n`;
    },
  });

  service.addRule("calendarBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "calendar-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const month = decodeAttr(element.getAttribute("data-month"));
      const events = decodeAttr(element.getAttribute("data-events")) || "[]";
      return `\n\n<div data-type="calendar-block" data-month="${encodeAttr(
        month,
      )}" data-events="${encodeAttr(events)}"></div>\n\n`;
    },
  });

  service.addRule("pollBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "poll-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const question = decodeAttr(element.getAttribute("data-question"));
      const options = decodeAttr(element.getAttribute("data-options")) || "[]";
      return `\n\n<div data-type="poll-block" data-question="${encodeAttr(
        question,
      )}" data-options="${encodeAttr(options)}"></div>\n\n`;
    },
  });

  service.addRule("checkinBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "checkin-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const title = decodeAttr(element.getAttribute("data-title"));
      const records = decodeAttr(element.getAttribute("data-records")) || "[]";
      return `\n\n<div data-type="checkin-block" data-title="${encodeAttr(
        title,
      )}" data-records="${encodeAttr(records)}"></div>\n\n`;
    },
  });

  service.addRule("encryptedBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "encrypted-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const salt = decodeAttr(element.getAttribute("data-salt"));
      const iv = decodeAttr(element.getAttribute("data-iv"));
      const cipher = decodeAttr(element.getAttribute("data-cipher"));
      const hint = decodeAttr(element.getAttribute("data-hint"));
      return `\n\n<div data-type="encrypted-block" data-salt="${encodeAttr(
        salt,
      )}" data-iv="${encodeAttr(iv)}" data-cipher="${encodeAttr(
        cipher,
      )}" data-hint="${encodeAttr(hint)}"></div>\n\n`;
    },
  });

  service.addRule("fileBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "file-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const name = decodeAttr(element.getAttribute("data-file-name"));
      const path = decodeAttr(element.getAttribute("data-file-path"));
      const size = element.getAttribute("data-file-size") || "0";
      const mime = decodeAttr(element.getAttribute("data-file-mime"));
      const data = decodeAttr(element.getAttribute("data-file-data"));
      return `\n\n<div data-type="file-block" data-file-name="${encodeAttr(
        name,
      )}" data-file-path="${encodeAttr(path)}" data-file-size="${encodeAttr(
        size,
      )}" data-file-mime="${encodeAttr(mime)}" data-file-data="${encodeAttr(
        data,
      )}"></div>\n\n`;
    },
  });

  service.addRule("kanbanBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "kanban-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const columns = decodeAttr(element.getAttribute("data-columns")) || "[]";
      return `\n\n<div data-type="kanban-block" data-columns="${encodeAttr(
        columns,
      )}"></div>\n\n`;
    },
  });

  service.addRule("dateInline", {
    filter: (node) =>
      node.nodeName === "SPAN" &&
      (node as HTMLElement).getAttribute("data-type") === "date-inline",
    replacement: (_content, node) => {
      const date = decodeAttr((node as HTMLElement).getAttribute("data-date"));
      return `<span data-type="date-inline" data-date="${encodeAttr(date)}"></span>`;
    },
  });

  service.addRule("mention", {
    filter: (node) =>
      node.nodeName === "SPAN" &&
      (node as HTMLElement).getAttribute("data-type") === "mention",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const targetType =
        element.getAttribute("data-target-type") === "memo" ? "memo" : "doc";
      const targetId = decodeAttr(element.getAttribute("data-target-id"));
      const label = decodeAttr(element.getAttribute("data-label"));
      return `<span data-type="mention" data-target-type="${targetType}" data-target-id="${encodeAttr(
        targetId,
      )}" data-label="${encodeAttr(label)}"></span>`;
    },
  });

  service.addRule("multiTabCodeBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "code-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const codeElement = element.querySelector("pre code") ?? element;
      const codeText = (codeElement.textContent ?? "").replace(/\n+$/, "");
      const language =
        element.getAttribute("data-language")?.trim() || "plaintext";
      const rawTabs = element.getAttribute("data-tabs");
      let tabs: Array<{
        label?: unknown;
        language?: unknown;
        code?: unknown;
      }> = [];
      if (rawTabs) {
        try {
          const parsed = JSON.parse(decodeURIComponent(rawTabs));
          if (Array.isArray(parsed)) tabs = parsed;
        } catch {
          tabs = [];
        }
      }
      const fenceFor = (code: string) => {
        const longest = (code.match(/`+/g) ?? []).reduce(
          (max, run) => Math.max(max, run.length),
          0,
        );
        return "`".repeat(Math.max(3, longest + 1));
      };
      if (tabs.length <= 1) {
        const fence = fenceFor(codeText);
        return `\n\n${fence}${language}\n${codeText}\n${fence}\n\n`;
      }
      const activeIndex = Math.max(
        0,
        Number(element.getAttribute("data-active-tab")) || 0,
      );
      const blocks = tabs.map((tab, index) => {
        const tabCode =
          index === activeIndex
            ? codeText
            : String(tab.code ?? "").replace(/\n+$/, "");
        const tabLanguage = String(tab.language || language).trim() || language;
        const tabLabel = String(tab.label || `Tab ${index + 1}`).trim();
        const fence = fenceFor(tabCode);
        return `**${tabLabel}**\n\n${fence}${tabLanguage}\n${tabCode}\n${fence}`;
      });
      return `\n\n${blocks.join("\n\n")}\n\n`;
    },
  });

  return service;
}

const CUSTOM_ATOM_TYPES = new Set([
  "embed",
  "drawing-block",
  "whiteboard-block",
  "diagram-block",
  "math",
  "math-block",
  "math-inline",
  "wiki-link",
  "wiki-embed",
  "footnote-ref",
  "footnote-def",
  "emoji-row",
  "memo-block",
  "doc-reference",
  "database-block",
  "sticker-board",
  "details-block",
  "columns-block",
  "gallery-block",
  "calendar-block",
  "date-inline",
  "poll-block",
  "checkin-block",
  "encrypted-block",
  "file-block",
  "kanban-block",
  "mention",
  "code-block",
]);

function keepEmptyAtomsForTurndown(html: string) {
  if (!html.includes("data-type=")) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  let changed = false;
  template.content.querySelectorAll("[data-type]").forEach((element) => {
    const type = element.getAttribute("data-type") || "";
    if (!CUSTOM_ATOM_TYPES.has(type)) return;
    if ((element.textContent || "").trim()) return;
    element.appendChild(document.createTextNode("\u200b"));
    changed = true;
  });
  return changed ? template.innerHTML : html;
}

export function htmlToMarkdown(html: string) {
  const service = createTurndown();
  const markdown = service
    .turndown(keepEmptyAtomsForTurndown(html))
    .replace(/\u200b/g, "")
    .replace(/\n{3,}/g, "\n\n");
  const lines = markdown.split("\n");
  let fence: string | null = null;
  const normalized = lines.map((line) => {
    const trimmed = line.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fence) {
        fence = marker;
      } else if (
        trimmed.startsWith(fence) &&
        trimmed.slice(fence.length).trim() === ""
      ) {
        fence = null;
      }
      return line;
    }
    if (fence) return line;
    if (!trimmed) return "";
    return line
      .replace(/^(\s*)([-*+])\s{2,}(?=\S|$)/, "$1$2 ")
      .replace(/^(\s*)(\d+\.)\s{2,}(?=\S|$)/, "$1$2 ");
  });
  return normalized.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function htmlToPlainText(html: string) {
  const template = document.createElement("template");
  template.innerHTML = sanitizeEditorHtml(html);
  template.content
    .querySelectorAll("style,script")
    .forEach((node) => node.remove());
  return (template.content.textContent || "").replace(/\s+/g, " ").trim();
}

export function markdownToPlainText(markdown: string) {
  if (!markdown || !markdown.trim()) return "";
  return htmlToPlainText(markdownToHtml(markdown));
}

export function looksLikeMarkdown(text: string) {
  if (!text || text.length > 500_000) return false;
  const patterns = [
    /^#{1,6}\s+\S/m,
    /^\s*[-*+]\s+\S/m,
    /^\s*\d+\.\s+\S/m,
    /^>\s+\S/m,
    /```[\s\S]+```/,
    /^\|.+\|\s*$/m,
    /\*\*[^*\n]+\*\*/,
    /\[[^\]\n]+\]\([^)\n]+\)/,
    /^\s*-\s+\[[ xX]\]\s+\S/m,
    /^\$\$[\s\S]+\$\$/m,
    /\$[^\s$](?:[^$\n]*?[^\s$])?\$/,
    /==[^=\n]+==/,
    /!?\[\[[^\]\n]+\]\]/,
    /\[\^[^\]\s]+\]/,
    /!\[[^\]\n]*\]\([^)\n]+\)/,
    /^ {0,3}> \[![A-Za-z]+\]/m,
    /^\s*<(?:div|span)\b[^>]*\bdata-type=["'](?:sticker-board|emoji-row|embed|drawing-block|whiteboard-block|diagram-block|math|math-block|math-inline|wiki-link|wiki-embed|footnote-ref|footnote-def|memo-block|doc-reference|database-block|details-block|columns-block|gallery-block|calendar-block|date-inline|poll-block|checkin-block|encrypted-block|file-block|kanban-block|mention|code-block)["']/m,
  ];
  return patterns.some((pattern) => pattern.test(text));
}
