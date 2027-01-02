import DOMPurify from "dompurify";
import { getActiveThemePalette } from "../theme/runtime";

let renderCount = 0;

export async function renderMermaidSvg(code: string) {
  const trimmed = code.trim();
  if (!trimmed) return "";
  const palette = getActiveThemePalette();
  const tokens = palette.tokens;
  const fontFamily =
    typeof document !== "undefined"
      ? window
          .getComputedStyle(document.documentElement)
          .getPropertyValue("--font-ui")
          .trim()
      : "";
  const module = await import("mermaid");
  const mermaid = module.default;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    themeVariables: {
      darkMode: palette.base === "dark",
      background: tokens.bgMain,
      mainBkg: tokens.bgElevated,
      primaryColor: tokens.brandSoft,
      primaryTextColor: tokens.textPrimary,
      primaryBorderColor: tokens.brand,
      lineColor: tokens.textTertiary,
      secondaryColor: tokens.bgMuted,
      tertiaryColor: tokens.bgSubtle,
      textColor: tokens.textPrimary,
      nodeBorder: tokens.borderStrong,
      clusterBkg: tokens.bgSubtle,
      clusterBorder: tokens.border,
      titleColor: tokens.textPrimary,
      edgeLabelBackground: tokens.bgElevated,
      actorBkg: tokens.bgElevated,
      actorBorder: tokens.borderStrong,
      actorTextColor: tokens.textPrimary,
      signalColor: tokens.textSecondary,
      signalTextColor: tokens.textPrimary,
      labelBoxBkgColor: tokens.bgElevated,
      labelBoxBorderColor: tokens.border,
      noteBkgColor: tokens.bgMuted,
      noteTextColor: tokens.textPrimary,
      noteBorderColor: tokens.borderStrong,
    },
    fontFamily:
      fontFamily ||
      '"Outfit Variable", "Noto Sans SC Variable", "PingFang SC", sans-serif',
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
