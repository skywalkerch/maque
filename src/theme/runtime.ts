import { useSyncExternalStore } from "react";
import type { CodeFontFamilyId, FontFamilyId } from "../types";
import { getCodeFontStack, getFontStack } from "./appearance";
import { getDefaultThemePreset, presetToPalette } from "./presets";
import type { ResolvedThemePalette, ThemeTokens } from "./types";

export const APPEARANCE_CACHE_KEY = "maque-appearance-cache";

export interface AppearanceFontSettings {
  uiFontFamily: FontFamilyId;
  uiFontSize: number;
  editorFontFamily: FontFamilyId;
  editorFontSize: number;
  codeFontFamily: CodeFontFamilyId;
  codeFontSize: number;
  agentFontFamily: FontFamilyId;
  agentFontSize: number;
}

const THEME_TOKEN_VARIABLES: Array<[keyof ThemeTokens, string]> = [
  ["brand", "--brand"],
  ["brandHover", "--brand-hover"],
  ["brandContrast", "--brand-contrast"],
  ["brandSoft", "--brand-soft"],
  ["brandBorder", "--brand-border"],
  ["bgMain", "--bg-main"],
  ["bgSidebar", "--bg-sidebar"],
  ["bgSubtle", "--bg-subtle"],
  ["bgMuted", "--bg-muted"],
  ["bgHover", "--bg-hover"],
  ["bgElevated", "--bg-elevated"],
  ["bgInput", "--bg-input"],
  ["border", "--border"],
  ["borderSubtle", "--border-subtle"],
  ["borderStrong", "--border-strong"],
  ["textPrimary", "--text-primary"],
  ["textSecondary", "--text-secondary"],
  ["textTertiary", "--text-tertiary"],
  ["danger", "--danger"],
  ["dangerSoft", "--danger-soft"],
  ["warning", "--warning"],
  ["success", "--success"],
  ["info", "--info"],
  ["codeBg", "--code-bg"],
  ["codeInline", "--code-inline"],
  ["syntaxComment", "--syntax-comment"],
  ["syntaxKeyword", "--syntax-keyword"],
  ["syntaxString", "--syntax-string"],
  ["syntaxTitle", "--syntax-title"],
  ["syntaxNumber", "--syntax-number"],
  ["syntaxBuiltIn", "--syntax-built-in"],
  ["overlay", "--overlay"],
  ["shadowSm", "--shadow-sm"],
  ["shadowMd", "--shadow-md"],
  ["selection", "--selection"],
  ["calloutInfoBg", "--callout-info-bg"],
  ["calloutInfoBorder", "--callout-info-border"],
  ["calloutTipBg", "--callout-tip-bg"],
  ["calloutTipBorder", "--callout-tip-border"],
  ["calloutWarningBg", "--callout-warning-bg"],
  ["calloutWarningBorder", "--callout-warning-border"],
  ["calloutDangerBg", "--callout-danger-bg"],
  ["calloutDangerBorder", "--callout-danger-border"],
  ["boardBg", "--board-bg"],
  ["boardDot", "--board-dot"],
  ["boardSelection", "--board-selection"],
];

const fallbackPalette = presetToPalette(getDefaultThemePreset("light"));
let activePalette = fallbackPalette;
let themeRevision = 0;
const themeListeners = new Set<() => void>();

function emitThemeChange() {
  themeListeners.forEach((listener) => listener());
}

export function buildThemeCssVariables(tokens: ThemeTokens) {
  return Object.fromEntries(
    THEME_TOKEN_VARIABLES.map(([key, cssName]) => [cssName, tokens[key]]),
  ) as Record<string, string>;
}

export function buildAppearanceCssVariables(
  palette: ResolvedThemePalette,
  fonts: AppearanceFontSettings,
) {
  const uiScale = fonts.uiFontSize / 14;
  const agentScale = fonts.agentFontSize / 13;
  return {
    ...buildThemeCssVariables(palette.tokens),
    "--font-ui": getFontStack(fonts.uiFontFamily),
    "--font-editor": getFontStack(fonts.editorFontFamily),
    "--editor-font-family": getFontStack(fonts.editorFontFamily),
    "--font-mono": getCodeFontStack(fonts.codeFontFamily),
    "--font-agent": getFontStack(fonts.agentFontFamily),
    "--ui-font-size": `${fonts.uiFontSize}px`,
    "--ui-font-scale": String(uiScale),
    "--editor-font-size": `${fonts.editorFontSize}px`,
    "--code-font-size": `${fonts.codeFontSize}px`,
    "--agent-font-size": `${fonts.agentFontSize}px`,
    "--agent-font-scale": String(agentScale),
  };
}

function samePalette(
  first: ResolvedThemePalette,
  second: ResolvedThemePalette,
) {
  if (
    first.id !== second.id ||
    first.name !== second.name ||
    first.base !== second.base ||
    first.source !== second.source ||
    first.iconStyle !== second.iconStyle ||
    first.brandMark !== second.brandMark
  ) {
    return false;
  }
  return (Object.keys(first.tokens) as Array<keyof ThemeTokens>).every(
    (key) => first.tokens[key] === second.tokens[key],
  );
}

export function applyAppearanceToDocument(
  palette: ResolvedThemePalette,
  fonts: AppearanceFontSettings,
) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const cssVars = buildAppearanceCssVariables(palette, fonts);
  Object.entries(cssVars).forEach(([name, value]) => {
    root.style.setProperty(name, value);
  });
  root.dataset.theme = palette.base;
  root.dataset.themeId = palette.id;
  root.dataset.font = fonts.uiFontFamily;
  root.dataset.iconStyle = palette.iconStyle;
  root.dataset.brandMark = palette.brandMark;
  root.style.colorScheme = palette.base;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", palette.tokens.bgMain);

  try {
    window.localStorage.setItem(
      APPEARANCE_CACHE_KEY,
      JSON.stringify({
        base: palette.base,
        themeId: palette.id,
        iconStyle: palette.iconStyle,
        brandMark: palette.brandMark,
        cssVars,
      }),
    );
  } catch {
    // The cache only prevents first-paint flicker; SQLite remains authoritative.
  }

  if (!samePalette(activePalette, palette)) {
    activePalette = { ...palette, tokens: { ...palette.tokens } };
    root.dataset.themeRevision = String(++themeRevision);
    emitThemeChange();
  }
}

export function getActiveThemePalette() {
  return activePalette;
}

function subscribeActiveThemePalette(listener: () => void) {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

export function useActiveThemePalette() {
  return useSyncExternalStore(
    subscribeActiveThemePalette,
    getActiveThemePalette,
    () => fallbackPalette,
  );
}
