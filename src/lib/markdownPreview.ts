import DOMPurify from "dompurify";
import katex from "katex";
import { renderMermaidSvg } from "../editor/mermaid";

function decodeAttribute(value: string | null) {
  const raw = value ?? "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function sanitizeLocalHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ADD_TAGS: [
      "details",
      "summary",
      "mark",
      "sup",
      "sub",
      "del",
      "ins",
      "input",
      "figure",
      "figcaption",
    ],
    ADD_ATTR: ["style", "target", "rel", "open", "checked", "disabled", "type"],
    FORBID_TAGS: [
      "script",
      "iframe",
      "object",
      "embed",
      "form",
      "button",
      "link",
      "meta",
    ],
  });
}

export interface HydrateMarkdownPreviewOptions {
  resolveImageSrc?: (src: string) => Promise<string | null> | string | null;
}

/**
 * Hydrates a sanitized markdown HTML string with KaTeX, callout/details chrome,
 * emoji rows and Mermaid diagrams. Shared by the Markdown source preview and
 * the read-only local document preview.
 */
export function hydrateMarkdownPreview(
  root: HTMLElement,
  options: HydrateMarkdownPreviewOptions = {},
) {
  let disposed = false;
  root
    .querySelectorAll<HTMLElement>(
      '[data-type="math-inline"], [data-type="math"]',
    )
    .forEach((element) => {
      const latex = decodeAttribute(element.getAttribute("data-latex"));
      if (!latex.trim()) return;
      try {
        katex.render(latex, element, {
          displayMode: element.getAttribute("data-type") === "math",
          throwOnError: false,
          strict: "ignore",
        });
      } catch {
        // Keep the raw LaTeX fallback text for invalid formulas.
      }
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="callout"]')
    .forEach((element) => {
      const title = decodeAttribute(element.getAttribute("data-title"));
      if (!title.trim() || element.querySelector(".callout-preview-head")) return;
      const heading = document.createElement("div");
      heading.className = "callout-preview-head";
      heading.textContent = title;
      element.prepend(heading);
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="details-block"]')
    .forEach((element) => {
      const summary = decodeAttribute(element.getAttribute("data-summary"));
      if (element.querySelector(".details-preview-head")) return;
      const heading = document.createElement("div");
      heading.className = "details-preview-head";
      heading.textContent = summary.trim() || "详情";
      element.prepend(heading);
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="wiki-link"]')
    .forEach((element) => {
      element.classList.add("wiki-link-static");
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="emoji-row"]')
    .forEach((element) => {
      const decoded = decodeAttribute(element.getAttribute("data-emojis"));
      try {
        const emojis = JSON.parse(decoded) as unknown;
        if (Array.isArray(emojis)) {
          element.textContent = emojis
            .map((item) => String(item ?? ""))
            .join(" ");
        }
      } catch {
        // Leave the row empty when the emoji list cannot be parsed.
      }
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="diagram-block"]')
    .forEach((element) => {
      const code = decodeAttribute(element.getAttribute("data-code"));
      if (!code.trim()) return;
      const placeholder = document.createElement("div");
      placeholder.className = "diagram-preview";
      placeholder.textContent = "正在渲染图表…";
      element.replaceWith(placeholder);
      void renderMermaidSvg(code)
        .then((svg) => {
          if (disposed || !placeholder.isConnected) return;
          placeholder.classList.add("mermaid-preview");
          placeholder.innerHTML = svg;
        })
        .catch(() => {
          if (disposed || !placeholder.isConnected) return;
          placeholder.classList.remove("mermaid-preview");
          placeholder.textContent = code;
        });
    });
  root
    .querySelectorAll<HTMLElement>('[data-type="whiteboard-block"]')
    .forEach((element) => {
      const svg = decodeAttribute(element.getAttribute("data-svg"));
      if (!svg.trim()) {
        element.classList.add("whiteboard-preview-empty");
        element.textContent =
          decodeAttribute(element.getAttribute("data-title")) || "自由画板";
        return;
      }
      const clean = DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        FORBID_TAGS: ["script", "foreignObject", "iframe", "object", "embed"],
      });
      element.classList.add("whiteboard-preview");
      element.innerHTML = clean;
    });
  if (options.resolveImageSrc) {
    const resolveImageSrc = options.resolveImageSrc;
    root.querySelectorAll<HTMLImageElement>("img[src]").forEach((image) => {
      const src = image.getAttribute("src") ?? "";
      if (
        !src ||
        /^(?:data:|blob:|https?:|tauri:|asset:)/i.test(src)
      ) {
        return;
      }
      void Promise.resolve(resolveImageSrc(src))
        .then((resolved) => {
          if (disposed || !resolved || !image.isConnected) return;
          image.src = resolved;
        })
        .catch(() => undefined);
    });
  }
  return () => {
    disposed = true;
  };
}
