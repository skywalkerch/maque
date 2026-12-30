import DOMPurify from "dompurify";

let renderCount = 0;

export async function renderMermaidSvg(
  code: string,
  theme: "light" | "dark",
) {
  const trimmed = code.trim();
  if (!trimmed) return "";
  const module = await import("mermaid");
  const mermaid = module.default;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme === "dark" ? "dark" : "default",
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif',
    flowchart: { curve: "basis" },
    sequence: { useMaxWidth: true },
  });
  const id = `maque-mermaid-${Date.now()}-${++renderCount}`;
  try {
    const { svg } = await mermaid.render(id, trimmed);
    return DOMPurify.sanitize(svg, {
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
      ADD_TAGS: ["foreignObject", "style"],
    });
  } finally {
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
  }
}
