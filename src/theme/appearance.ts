import type { FontFamilyId } from "../types";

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

export function getFontFamilyOption(id: FontFamilyId): FontFamilyOption {
  return (
    FONT_FAMILIES.find((option) => option.id === id) ?? FONT_FAMILIES[0]
  );
}

export function getFontStack(id: FontFamilyId) {
  return getFontFamilyOption(id).stack;
}
