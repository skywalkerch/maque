import { useMemo } from "react";
import { common, createLowlight } from "lowlight";
import { markdownToHtml, sanitizeEditorHtml } from "../../lib/markdown";

const chatLowlight = createLowlight(common);

const LANGUAGE_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  vue: "xml",
  html: "xml",
  htm: "xml",
  svg: "xml",
  svelte: "xml",
  sh: "bash",
  zsh: "bash",
  shellscript: "bash",
  shell: "bash",
  py: "python",
  yml: "yaml",
  md: "markdown",
  mdx: "markdown",
  toml: "ini",
  "c++": "cpp",
  cs: "csharp",
  rs: "rust",
  kt: "kotlin",
  kts: "kotlin",
  golang: "go",
  rb: "ruby",
  pl: "perl",
};

interface HastNode {
  type?: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hastToHtml(node: HastNode): string {
  if (node.type === "text") return escapeHtml(node.value ?? "");
  const children = (node.children ?? []).map(hastToHtml).join("");
  if (node.type !== "element" || !node.tagName) return children;
  const rawClass = node.properties?.className;
  const className = Array.isArray(rawClass)
    ? rawClass.filter(Boolean).join(" ")
    : typeof rawClass === "string"
      ? rawClass
      : "";
  const attrs = className ? ` class="${escapeHtml(className)}"` : "";
  return `<${node.tagName}${attrs}>${children}</${node.tagName}>`;
}

function highlightCodeBlocks(html: string) {
  if (!html.includes("<pre")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("pre > code").forEach((node) => {
    const element = node as HTMLElement;
    const code = element.textContent ?? "";
    if (!code.trim()) return;
    const match = /(?:^|\s)language-([\w+#.-]+)/i.exec(element.className);
    if (!match) return;
    const rawLanguage = match[1].toLowerCase();
    const language = LANGUAGE_ALIASES[rawLanguage] ?? rawLanguage;
    if (!chatLowlight.listLanguages().includes(language)) return;
    try {
      const tree = chatLowlight.highlight(language, code);
      element.innerHTML = hastToHtml(tree as unknown as HastNode);
    } catch {
      // Keep plain text if a language grammar fails.
    }
  });
  return doc.body.innerHTML;
}

export function ChatMarkdown({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  const html = useMemo(() => {
    const raw = markdownToHtml(text);
    const body = streaming ? raw : highlightCodeBlocks(raw);
    return sanitizeEditorHtml(body);
  }, [streaming, text]);
  return (
    <div
      className="agent-message-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
