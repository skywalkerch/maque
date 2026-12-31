import DOMPurify from "dompurify";
import { Marked } from "marked";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";

const markdownParser = new Marked({
  gfm: true,
  breaks: true,
  extensions: [
    {
      name: "highlight",
      level: "inline",
      start(src: string) {
        return src.indexOf("==");
      },
      tokenizer(src: string) {
        const match = /^==(?![\s=])([^=\n]+?)==(?![\s=])/.exec(src);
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
  ],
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
  "checked",
  "disabled",
  "type",
  "start",
  "data-type",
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
];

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

export function sanitizeEditorHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ["input", "iframe"],
    ADD_ATTR: ALLOWED_ATTRIBUTES,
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
  return line.trim().match(/^(`{3,}|~{3,})/)?.[1] ?? null;
}

function closesFenceLine(line: string, opener: string) {
  const trimmed = line.trim();
  if (trimmed.length < opener.length) return false;
  const marker = opener[0];
  return Array.from(trimmed).every((char) => char === marker);
}

export function markdownToHtml(markdown: string) {
  const protectedBlocks: string[] = [];
  const protectedCode: string[] = [];
  const hold = (html: string) => {
    const token = `MAQUEPROTECTEDBLOCK${protectedBlocks.length}TOKEN`;
    protectedBlocks.push(html);
    return token;
  };
  const maskCode = (code: string) => {
    const token = `MAQUECODEMASK${protectedCode.length}END`;
    protectedCode.push(code);
    return token;
  };

  let source = markdown.replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  const chunks: string[] = [];
  let lineIndex = 0;
  while (lineIndex < lines.length) {
    const opener = fenceMarkerForLine(lines[lineIndex]);
    if (opener) {
      const fenceLines = [lines[lineIndex]];
      let closed = false;
      lineIndex += 1;
      while (lineIndex < lines.length) {
        fenceLines.push(lines[lineIndex]);
        closed = closesFenceLine(lines[lineIndex], opener);
        lineIndex += 1;
        if (closed) break;
      }
      const language = fenceLines[0]
        ?.trim()
        .slice(opener.length)
        .trim()
        .split(/\s+/)[0]
        .toLowerCase();
      if (language === "mermaid") {
        const inner = fenceLines
          .slice(1, closed ? -1 : undefined)
          .join("\n");
        chunks.push(
          hold(
            `<div data-type="diagram-block" data-code="${encodeAttr(inner.trim())}"></div>`,
          ),
        );
      } else {
        chunks.push(maskCode(fenceLines.join("\n")));
      }
      continue;
    }
    const line = lines[lineIndex].replace(/(`+)([^\n]*?)\1/g, (match) =>
      maskCode(match),
    );
    chunks.push(
      line.replace(
        /^(\s*)[-*+]\s+\[([ xX])\]\s*$/,
        (_match, indent: string, mark: string) =>
          `${indent}- [${mark}] \u200b`,
      ),
    );
    lineIndex += 1;
  }
  source = chunks.join("\n");
  source = source.replace(/\$\$([\s\S]*?)\$\$/g, (_match, latex: string) => {
    return hold(
      `<div data-type="math" data-latex="${encodeAttr(latex.trim())}"></div>`,
    );
  });
  source = source.replace(/\\\[([\s\S]*?)\\\]/g, (_match, latex: string) => {
    return hold(
      `<div data-type="math" data-latex="${encodeAttr(latex.trim())}"></div>`,
    );
  });
  source = source.replace(/\\\((.+?)\\\)/g, (_match, latex: string) => {
    return hold(
      `<span data-type="math-inline" data-latex="${encodeAttr(latex.trim())}"></span>`,
    );
  });
  source = source.replace(
    /MAQUECODEMASK(\d+)END/g,
    (_match, index: string) => protectedCode[Number(index)] ?? "",
  );

  let rawHtml = markdownParser.parse(source, { async: false }) as string;

  protectedBlocks.forEach((html, index) => {
    const token = `MAQUEPROTECTEDBLOCK${index}TOKEN`;
    rawHtml = rawHtml.replace(new RegExp(`<p>${token}</p>`, "g"), html);
    rawHtml = rawHtml.replaceAll(token, html);
  });

  return normalizeTaskListHtml(sanitizeEditorHtml(rawHtml));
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
      const quote = service
        .turndown(element.innerHTML)
        .trim()
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      const emoji = element.getAttribute("data-emoji") || "💡";
      const lines = quote.split("\n");
      lines[0] = `${lines[0].replace(/^> /, `> ${emoji} `)}`;
      return `\n\n${lines.join("\n")}\n\n`;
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
      const latex = decodeAttr((node as HTMLElement).getAttribute("data-latex"));
      return `\\(${latex}\\)`;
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

  service.addRule("detailsBlock", {
    filter: (node) =>
      node.nodeName === "DIV" &&
      (node as HTMLElement).getAttribute("data-type") === "details-block",
    replacement: (_content, node) => {
      const element = node as HTMLElement;
      const summary =
        decodeAttr(element.getAttribute("data-summary")) || "折叠内容";
      const open = element.getAttribute("data-open") !== "false";
      return `\n\n<div data-type="details-block" data-summary="${encodeAttr(
        summary,
      )}" data-open="${open}">${element.innerHTML}</div>\n\n`;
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
  "diagram-block",
  "math",
  "math-block",
  "math-inline",
  "memo-block",
  "doc-reference",
  "database-block",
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
    /^\s*<(?:div|span)\b[^>]*\bdata-type=["'](?:embed|drawing-block|diagram-block|math|math-block|math-inline|memo-block|doc-reference|database-block|details-block|columns-block|gallery-block|calendar-block|date-inline|poll-block|checkin-block|encrypted-block|file-block|kanban-block|mention|code-block)["']/m,
  ];
  return patterns.some((pattern) => pattern.test(text));
}
