import type { CodeFontFamilyId, FontFamilyId } from "../types";

export interface FontFamilyOption {
  id: FontFamilyId;
  label: string;
  description: string;
  stack: string;
  preview: string;
}

export const FONT_FAMILIES: FontFamilyOption[] = [
  {
    id: "rounded",
    label: "圆润默认",
    description: "Outfit + Noto Sans SC Variable",
    stack:
      '"Outfit Variable", "Noto Sans SC Variable", "PingFang SC", "Hiragino Sans GB", sans-serif',
    preview: "温柔清晰，适合长时间中文写作",
  },
  {
    id: "pingfang",
    label: "苹方优先",
    description: "本机 PingFang SC，未安装时回退内置字体",
    stack:
      '"PingFang SC", "Hiragino Sans GB", "Outfit Variable", "Noto Sans SC Variable", sans-serif',
    preview: "清爽利落，接近 macOS 原生观感",
  },
  {
    id: "system",
    label: "系统默认",
    description: "跟随当前操作系统 UI 字体",
    stack:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "Outfit Variable", "Noto Sans SC Variable", sans-serif',
    preview: "最克制、最贴近系统界面",
  },
];

export const DEFAULT_FONT_FAMILY: FontFamilyId = "rounded";

export interface CodeFontFamilyOption {
  id: CodeFontFamilyId;
  label: string;
  description: string;
  stack: string;
  preview: string;
}

export const CODE_FONT_FAMILIES: CodeFontFamilyOption[] = [
  {
    id: "jetbrains",
    label: "JetBrains 优先",
    description: "本机 JetBrains Mono，未安装时回退 Cascadia Code / Consolas",
    stack:
      '"JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace',
    preview: "const maque = true;",
  },
  {
    id: "cascadia",
    label: "Cascadia 优先",
    description: "适合 Windows，优先使用 Cascadia Code / Mono",
    stack: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
    preview: "const maque = true;",
  },
  {
    id: "consolas",
    label: "Consolas",
    description: "经典 Windows 等宽字体，未安装时回退等宽字体",
    stack: 'Consolas, "Cascadia Code", "Courier New", monospace',
    preview: "const maque = true;",
  },
  {
    id: "system",
    label: "系统等宽",
    description: "跟随操作系统默认等宽字体",
    stack:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    preview: "const maque = true;",
  },
];

export const DEFAULT_CODE_FONT_FAMILY: CodeFontFamilyId = "jetbrains";

export const APPEARANCE_FONT_LIMITS = {
  ui: { min: 12, max: 17, default: 14 },
  editor: { min: 13, max: 24, default: 15 },
  code: { min: 11, max: 20, default: 13 },
  agent: { min: 11, max: 19, default: 13 },
} as const;

export function getFontFamilyOption(id: FontFamilyId): FontFamilyOption {
  return (
    FONT_FAMILIES.find((option) => option.id === id) ?? FONT_FAMILIES[0]
  );
}

export function getFontStack(id: FontFamilyId) {
  return getFontFamilyOption(id).stack;
}

export function getCodeFontFamilyOption(id: CodeFontFamilyId): CodeFontFamilyOption {
  return (
    CODE_FONT_FAMILIES.find((option) => option.id === id) ??
    CODE_FONT_FAMILIES[0]
  );
}

export function getCodeFontStack(id: CodeFontFamilyId) {
  return getCodeFontFamilyOption(id).stack;
}
