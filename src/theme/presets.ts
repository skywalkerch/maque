import type {
  BrandMarkId,
  CustomTheme,
  IconStyleId,
  ResolvedThemePalette,
  ThemeBase,
  ThemeColors,
  ThemeImportPayload,
  ThemePreset,
  ThemeTokens,
} from "./types";

type Rgb = [number, number, number];

const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseHex(value: string): Rgb | null {
  const normalized = value.trim();
  if (!HEX_PATTERN.test(normalized)) return null;
  let hex = normalized.replace(/^#/, "");
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((char) => char + char)
      .join("");
  }
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function toHex(rgb: Rgb) {
  return `#${rgb
    .map((channel) =>
      Math.max(0, Math.min(255, Math.round(channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function normalizeHexColor(value: string): string | null {
  const rgb = parseHex(value);
  return rgb ? toHex(rgb).toUpperCase() : null;
}

function mix(first: string, second: string, amount: number) {
  const a = parseHex(first) ?? [0, 0, 0];
  const b = parseHex(second) ?? [255, 255, 255];
  const ratio = Math.max(0, Math.min(1, amount));
  return toHex([
    a[0] + (b[0] - a[0]) * ratio,
    a[1] + (b[1] - a[1]) * ratio,
    a[2] + (b[2] - a[2]) * ratio,
  ]);
}

function rgba(value: string, alpha: number) {
  const rgb = parseHex(value) ?? [0, 0, 0];
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function channelLuminance(channel: number) {
  const normalized = channel / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function contrastRatio(foreground: string, background: string) {
  const foregroundRgb = parseHex(foreground) ?? [0, 0, 0];
  const backgroundRgb = parseHex(background) ?? [255, 255, 255];
  const foregroundLuminance =
    0.2126 * channelLuminance(foregroundRgb[0]) +
    0.7152 * channelLuminance(foregroundRgb[1]) +
    0.0722 * channelLuminance(foregroundRgb[2]);
  const backgroundLuminance =
    0.2126 * channelLuminance(backgroundRgb[0]) +
    0.7152 * channelLuminance(backgroundRgb[1]) +
    0.0722 * channelLuminance(backgroundRgb[2]);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickContrastText(background: string) {
  return contrastRatio("#FFFFFF", background) >= contrastRatio("#111714", background)
    ? "#FFFFFF"
    : "#111714";
}

function makeColors(
  base: ThemeBase,
  input: Partial<ThemeColors> & Pick<
    ThemeColors,
    | "brand"
    | "bgMain"
    | "bgSidebar"
    | "bgSubtle"
    | "bgMuted"
    | "bgHover"
    | "bgElevated"
    | "bgInput"
    | "textPrimary"
    | "textSecondary"
    | "textTertiary"
    | "border"
    | "borderSubtle"
    | "borderStrong"
    | "danger"
    | "warning"
    | "success"
    | "info"
  >,
): ThemeColors {
  const dark = base === "dark";
  return {
    ...input,
    brandContrast: input.brandContrast ?? pickContrastText(input.brand),
    codeBg: input.codeBg ?? input.bgMuted,
    codeInline:
      input.codeInline ?? (dark ? mix(input.warning, "#FFFFFF", 0.22) : mix(input.danger, "#000000", 0.12)),
    syntaxComment: input.syntaxComment ?? input.textTertiary,
    syntaxKeyword: input.syntaxKeyword ?? (dark ? "#D58CF2" : "#A626A4"),
    syntaxString: input.syntaxString ?? (dark ? "#88C98B" : "#3F8A4A"),
    syntaxTitle: input.syntaxTitle ?? (dark ? "#7FB7FF" : "#2F6FC4"),
    syntaxNumber: input.syntaxNumber ?? (dark ? "#E6B367" : "#9A6500"),
    syntaxBuiltIn: input.syntaxBuiltIn ?? (dark ? "#6BC7E8" : "#087F9E"),
    boardBg: input.boardBg ?? input.bgMain,
    boardDot: input.boardDot ?? (dark ? "#B9C6BF" : "#30343B"),
  };
}

export const ICON_STYLE_OPTIONS: Array<{
  id: IconStyleId;
  label: string;
  description: string;
}> = [
  {
    id: "classic",
    label: "经典",
    description: "接近默认的清晰线性图标",
  },
  {
    id: "line",
    label: "轻描",
    description: "更细的笔触与更轻的视觉重量",
  },
  {
    id: "soft",
    label: "柔润",
    description: "略圆润的线条与柔和底色",
  },
  {
    id: "duotone",
    label: "双色",
    description: "线性轮廓叠加主题色淡彩填充",
  },
];

export const BRAND_MARK_OPTIONS: Array<{
  id: BrandMarkId;
  label: string;
  description: string;
}> = [
  { id: "sparrow", label: "经典麻雀", description: "圆润饱满的默认徽记" },
  { id: "paper", label: "折纸雀", description: "纸感折线与几何切面" },
  { id: "jade", label: "青玉雀", description: "玉环与剪影的温润组合" },
  { id: "cloud", label: "云纹燕", description: "流云与展翼的轻盈线条" },
  { id: "pine", label: "松枝雀", description: "松针枝头停栖的安静意象" },
  { id: "mountain", label: "山日雀", description: "远山、暖日与掠过的飞鸟" },
  { id: "minimal", label: "几何雀", description: "极简几何的现代标识" },
];

const ICON_STYLE_IDS = new Set<IconStyleId>(
  ICON_STYLE_OPTIONS.map((item) => item.id),
);
const BRAND_MARK_IDS = new Set<BrandMarkId>(
  BRAND_MARK_OPTIONS.map((item) => item.id),
);

export function normalizeIconStyle(
  value: unknown,
  fallback: IconStyleId = "classic",
): IconStyleId {
  return typeof value === "string" && ICON_STYLE_IDS.has(value as IconStyleId)
    ? (value as IconStyleId)
    : fallback;
}

export function normalizeBrandMark(
  value: unknown,
  fallback: BrandMarkId = "sparrow",
): BrandMarkId {
  return typeof value === "string" &&
    BRAND_MARK_IDS.has(value as BrandMarkId)
    ? (value as BrandMarkId)
    : fallback;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "maque-light",
    name: "麻雀",
    description: "清透绿白，默认外观",
    base: "light",
    iconStyle: "classic",
    brandMark: "sparrow",
    colors: makeColors("light", {
      brand: "#00B96B",
      brandContrast: "#FFFFFF",
      bgMain: "#FFFFFF",
      bgSidebar: "#F7F8F8",
      bgSubtle: "#FAFAFA",
      bgMuted: "#F4F5F5",
      bgHover: "#EFF0F0",
      bgElevated: "#FFFFFF",
      bgInput: "#FFFFFF",
      textPrimary: "#262626",
      textSecondary: "#585A5A",
      textTertiary: "#8A8F8D",
      border: "#E7E9E8",
      borderSubtle: "#EEF0EF",
      borderStrong: "#D8DAD9",
      danger: "#DF2A3F",
      warning: "#C78300",
      success: "#00B96B",
      info: "#3370FF",
      codeBg: "#F6F8FA",
      codeInline: "#C53A17",
      syntaxComment: "#8A8F8D",
      syntaxKeyword: "#A626A4",
      syntaxString: "#50A14F",
      syntaxTitle: "#4078F2",
      syntaxNumber: "#986801",
      syntaxBuiltIn: "#0184BC",
      boardBg: "#FFFFFF",
      boardDot: "#30343B",
    }),
  },
  {
    id: "maque-dark",
    name: "麻雀",
    description: "沉稳墨色，默认深色",
    base: "dark",
    iconStyle: "classic",
    brandMark: "sparrow",
    colors: makeColors("dark", {
      brand: "#2ED790",
      brandContrast: "#062B1C",
      bgMain: "#141414",
      bgSidebar: "#1A1A1A",
      bgSubtle: "#1F1F1F",
      bgMuted: "#252525",
      bgHover: "#292929",
      bgElevated: "#1F1F1F",
      bgInput: "#1F1F1F",
      textPrimary: "#E2E2E2",
      textSecondary: "#B3B3B3",
      textTertiary: "#848484",
      border: "#303332",
      borderSubtle: "#272A29",
      borderStrong: "#3D4240",
      danger: "#FF6B7D",
      warning: "#F2B84B",
      success: "#2ED790",
      info: "#5B93FF",
      codeBg: "#1F1F1F",
      codeInline: "#FFAD66",
      syntaxComment: "#7F8683",
      syntaxKeyword: "#D58CF2",
      syntaxString: "#88C98B",
      syntaxTitle: "#7FB7FF",
      syntaxNumber: "#E6B367",
      syntaxBuiltIn: "#6BC7E8",
      boardBg: "#1D201F",
      boardDot: "#B9C6BF",
    }),
  },
  {
    id: "xuanzhi-light",
    name: "宣纸",
    description: "暖白纸感，柔和沉静",
    base: "light",
    iconStyle: "line",
    brandMark: "paper",
    colors: makeColors("light", {
      brand: "#A25A32",
      brandContrast: "#FFFAF2",
      bgMain: "#FBF7EF",
      bgSidebar: "#F4ECDF",
      bgSubtle: "#FDFAF4",
      bgMuted: "#F0E7D7",
      bgHover: "#E9DECB",
      bgElevated: "#FFFDF8",
      bgInput: "#FFFAF1",
      textPrimary: "#3B3024",
      textSecondary: "#675A48",
      textTertiary: "#938571",
      border: "#DED2BE",
      borderSubtle: "#EBE2D3",
      borderStrong: "#CDBDA4",
      danger: "#B8422F",
      warning: "#A06B19",
      success: "#53805A",
      info: "#426F8D",
      boardBg: "#FFFDF8",
      boardDot: "#746550",
    }),
  },
  {
    id: "xuanzhi-dark",
    name: "宣纸",
    description: "暖褐夜色，低光阅读",
    base: "dark",
    iconStyle: "line",
    brandMark: "paper",
    colors: makeColors("dark", {
      brand: "#D9A066",
      brandContrast: "#27180D",
      bgMain: "#1B1815",
      bgSidebar: "#211D19",
      bgSubtle: "#24201B",
      bgMuted: "#2B251F",
      bgHover: "#332B23",
      bgElevated: "#26211C",
      bgInput: "#241F1A",
      textPrimary: "#E9DFD1",
      textSecondary: "#BDAE98",
      textTertiary: "#897C69",
      border: "#3D352C",
      borderSubtle: "#302921",
      borderStrong: "#514538",
      danger: "#F17D6B",
      warning: "#E2B15E",
      success: "#82B589",
      info: "#79ACD0",
      boardBg: "#1F1B17",
      boardDot: "#BAA98F",
    }),
  },
  {
    id: "qingci-light",
    name: "青瓷",
    description: "淡青玉色，清爽克制",
    base: "light",
    iconStyle: "duotone",
    brandMark: "jade",
    colors: makeColors("light", {
      brand: "#2C8978",
      brandContrast: "#F7FFFC",
      bgMain: "#F7FBF9",
      bgSidebar: "#EEF5F2",
      bgSubtle: "#FBFDFC",
      bgMuted: "#E7F0EC",
      bgHover: "#DFEBE6",
      bgElevated: "#FFFFFF",
      bgInput: "#FBFEFD",
      textPrimary: "#20342E",
      textSecondary: "#4F665E",
      textTertiary: "#7B9088",
      border: "#D5E2DD",
      borderSubtle: "#E4EEEA",
      borderStrong: "#BFD2CA",
      danger: "#C3484F",
      warning: "#B07A24",
      success: "#2C8978",
      info: "#417B9B",
      boardBg: "#F9FCFB",
      boardDot: "#48635A",
    }),
  },
  {
    id: "qingci-dark",
    name: "青瓷",
    description: "深潭青黛，安静专注",
    base: "dark",
    iconStyle: "duotone",
    brandMark: "jade",
    colors: makeColors("dark", {
      brand: "#58C9B6",
      brandContrast: "#08241F",
      bgMain: "#111917",
      bgSidebar: "#15201D",
      bgSubtle: "#192420",
      bgMuted: "#1F2B27",
      bgHover: "#26342F",
      bgElevated: "#1B2622",
      bgInput: "#18221F",
      textPrimary: "#DFEDE7",
      textSecondary: "#AEC7BE",
      textTertiary: "#7D9A90",
      border: "#30443D",
      borderSubtle: "#25352F",
      borderStrong: "#40594F",
      danger: "#EF7D81",
      warning: "#E2B35E",
      success: "#58C9B6",
      info: "#72B1D3",
      boardBg: "#121B18",
      boardDot: "#8FB4A8",
    }),
  },
  {
    id: "wulan-light",
    name: "雾蓝",
    description: "冷雾蓝灰，清晰冷静",
    base: "light",
    iconStyle: "soft",
    brandMark: "cloud",
    colors: makeColors("light", {
      brand: "#4A76B5",
      brandContrast: "#F8FBFF",
      bgMain: "#F8FAFD",
      bgSidebar: "#EFF3F8",
      bgSubtle: "#FBFCFE",
      bgMuted: "#E8EEF5",
      bgHover: "#DFE8F2",
      bgElevated: "#FFFFFF",
      bgInput: "#FBFDFF",
      textPrimary: "#24303F",
      textSecondary: "#556579",
      textTertiary: "#8291A3",
      border: "#D6E0EA",
      borderSubtle: "#E6EDF4",
      borderStrong: "#C1CFDD",
      danger: "#CC4B55",
      warning: "#B37C24",
      success: "#44806D",
      info: "#4A76B5",
      boardBg: "#FAFCFF",
      boardDot: "#51647B",
    }),
  },
  {
    id: "wulan-dark",
    name: "雾蓝",
    description: "深海蓝黑，沉静通透",
    base: "dark",
    iconStyle: "soft",
    brandMark: "cloud",
    colors: makeColors("dark", {
      brand: "#7AA7E8",
      brandContrast: "#0B1A2E",
      bgMain: "#11161E",
      bgSidebar: "#161C26",
      bgSubtle: "#1A212C",
      bgMuted: "#202936",
      bgHover: "#283342",
      bgElevated: "#1D2531",
      bgInput: "#19212C",
      textPrimary: "#E1E8F2",
      textSecondary: "#B0BDCF",
      textTertiary: "#7F8FA3",
      border: "#334052",
      borderSubtle: "#283342",
      borderStrong: "#44546B",
      danger: "#F07D86",
      warning: "#E1B563",
      success: "#7CC5AD",
      info: "#7AA7E8",
      boardBg: "#121923",
      boardDot: "#96ACC8",
    }),
  },
  {
    id: "songyan-light",
    name: "松烟",
    description: "冷灰竹青，朴素耐看",
    base: "light",
    iconStyle: "line",
    brandMark: "pine",
    colors: makeColors("light", {
      brand: "#4D6D59",
      brandContrast: "#F8FBF9",
      bgMain: "#F8F9F6",
      bgSidebar: "#EFF2EC",
      bgSubtle: "#FBFCF9",
      bgMuted: "#E8EDE5",
      bgHover: "#DFE6DD",
      bgElevated: "#FFFFFF",
      bgInput: "#FBFCF9",
      textPrimary: "#27322C",
      textSecondary: "#56675D",
      textTertiary: "#84938A",
      border: "#D6DFD8",
      borderSubtle: "#E6ECE7",
      borderStrong: "#C0CDC3",
      danger: "#C14B50",
      warning: "#AA7927",
      success: "#5A8268",
      info: "#4D7188",
      boardBg: "#FAFBF8",
      boardDot: "#506359",
    }),
  },
  {
    id: "songyan-dark",
    name: "松烟",
    description: "墨绿深林，安静专注",
    base: "dark",
    iconStyle: "line",
    brandMark: "pine",
    colors: makeColors("dark", {
      brand: "#83B095",
      brandContrast: "#0C1A12",
      bgMain: "#131815",
      bgSidebar: "#171E1A",
      bgSubtle: "#1B231F",
      bgMuted: "#212B26",
      bgHover: "#29352F",
      bgElevated: "#1D2621",
      bgInput: "#19211D",
      textPrimary: "#E0EAE3",
      textSecondary: "#B1C0B6",
      textTertiary: "#819188",
      border: "#33413A",
      borderSubtle: "#28332D",
      borderStrong: "#45564D",
      danger: "#EF7E80",
      warning: "#DFB25F",
      success: "#83B095",
      info: "#75A3BA",
      boardBg: "#141B17",
      boardDot: "#96AD9F",
    }),
  },
  {
    id: "mushan-light",
    name: "暮山",
    description: "暖陶赭石，柔和温润",
    base: "light",
    iconStyle: "duotone",
    brandMark: "mountain",
    colors: makeColors("light", {
      brand: "#A65D4E",
      brandContrast: "#FFF9F6",
      bgMain: "#FCF9F6",
      bgSidebar: "#F5EDE8",
      bgSubtle: "#FEFBF9",
      bgMuted: "#F2E8E2",
      bgHover: "#EBDFD8",
      bgElevated: "#FFFFFF",
      bgInput: "#FEFBF8",
      textPrimary: "#3B2F2C",
      textSecondary: "#675955",
      textTertiary: "#93827C",
      border: "#E2D5CF",
      borderSubtle: "#EEE4DF",
      borderStrong: "#D1BFB7",
      danger: "#BD423F",
      warning: "#AB762E",
      success: "#64826A",
      info: "#5B718F",
      boardBg: "#FDFAF7",
      boardDot: "#705B54",
    }),
  },
  {
    id: "mushan-dark",
    name: "暮山",
    description: "暮色暖棕，低饱和护眼",
    base: "dark",
    iconStyle: "duotone",
    brandMark: "mountain",
    colors: makeColors("dark", {
      brand: "#DF917F",
      brandContrast: "#2D120D",
      bgMain: "#1A1415",
      bgSidebar: "#21191A",
      bgSubtle: "#251D1E",
      bgMuted: "#2D2324",
      bgHover: "#372A2B",
      bgElevated: "#281F20",
      bgInput: "#241B1C",
      textPrimary: "#ECDFDC",
      textSecondary: "#C6B1AD",
      textTertiary: "#917D79",
      border: "#443536",
      borderSubtle: "#352829",
      borderStrong: "#5A4647",
      danger: "#F48075",
      warning: "#E4B361",
      success: "#90B997",
      info: "#82A7C5",
      boardBg: "#1E1718",
      boardDot: "#BEA5A0",
    }),
  },
  {
    id: "taoyao-light",
    name: "桃夭",
    description: "柔雾桃粉，温柔清透",
    base: "light",
    iconStyle: "soft",
    brandMark: "paper",
    colors: makeColors("light", {
      brand: "#C14E78",
      brandContrast: "#FFFFFF",
      bgMain: "#FFF7FA",
      bgSidebar: "#FCECF2",
      bgSubtle: "#FFFAFC",
      bgMuted: "#F7E4EC",
      bgHover: "#F2D7E2",
      bgElevated: "#FFFFFF",
      bgInput: "#FFFAFC",
      textPrimary: "#3A2530",
      textSecondary: "#6A4E5B",
      textTertiary: "#9C7A89",
      border: "#EBD3DE",
      borderSubtle: "#F4E3EB",
      borderStrong: "#D9B6C6",
      danger: "#C53A4D",
      warning: "#A76A16",
      success: "#4E8062",
      info: "#4A6FA5",
      boardBg: "#FFF9FB",
      boardDot: "#735260",
    }),
  },
  {
    id: "taoyao-dark",
    name: "桃夭",
    description: "莓粉夜幕，柔和专注",
    base: "dark",
    iconStyle: "soft",
    brandMark: "paper",
    colors: makeColors("dark", {
      brand: "#F28AB0",
      brandContrast: "#2A1020",
      bgMain: "#1B1317",
      bgSidebar: "#22171C",
      bgSubtle: "#261A20",
      bgMuted: "#2F2028",
      bgHover: "#392631",
      bgElevated: "#291C22",
      bgInput: "#251920",
      textPrimary: "#F2E4EA",
      textSecondary: "#CBB0BC",
      textTertiary: "#9B7E8C",
      border: "#47323C",
      borderSubtle: "#35252D",
      borderStrong: "#5D4350",
      danger: "#FF7F8C",
      warning: "#E8B45F",
      success: "#88C6A3",
      info: "#85A8D9",
      boardBg: "#1F151A",
      boardDot: "#C4A4B2",
    }),
  },
  {
    id: "xuanmo-light",
    name: "玄墨",
    description: "黑白极简，克制利落",
    base: "light",
    iconStyle: "line",
    brandMark: "minimal",
    colors: makeColors("light", {
      brand: "#1F2328",
      brandContrast: "#FFFFFF",
      bgMain: "#FFFFFF",
      bgSidebar: "#F7F7F8",
      bgSubtle: "#FAFAFA",
      bgMuted: "#F1F1F3",
      bgHover: "#E9E9EC",
      bgElevated: "#FFFFFF",
      bgInput: "#FFFFFF",
      textPrimary: "#17181B",
      textSecondary: "#52555C",
      textTertiary: "#858992",
      border: "#E2E3E7",
      borderSubtle: "#EDEEF1",
      borderStrong: "#CDCED4",
      danger: "#C63C45",
      warning: "#A56A0F",
      success: "#3F7A57",
      info: "#3C6EA5",
      boardBg: "#FFFFFF",
      boardDot: "#3A3D45",
    }),
  },
  {
    id: "xuanmo-dark",
    name: "玄墨",
    description: "纯黑高对比，专注沉浸",
    base: "dark",
    iconStyle: "line",
    brandMark: "minimal",
    colors: makeColors("dark", {
      brand: "#EDEDED",
      brandContrast: "#171717",
      bgMain: "#0D0D0F",
      bgSidebar: "#131316",
      bgSubtle: "#17171A",
      bgMuted: "#202024",
      bgHover: "#29292E",
      bgElevated: "#18181B",
      bgInput: "#161619",
      textPrimary: "#F2F2F3",
      textSecondary: "#B8B8BE",
      textTertiary: "#85858D",
      border: "#303036",
      borderSubtle: "#242429",
      borderStrong: "#44444C",
      danger: "#FF7A82",
      warning: "#E9B35C",
      success: "#7FC49B",
      info: "#8AB4F0",
      boardBg: "#111114",
      boardDot: "#B8B8C2",
    }),
  },
  {
    id: "haiyan-light",
    name: "海盐",
    description: "清澈钴蓝，明亮理性",
    base: "light",
    iconStyle: "duotone",
    brandMark: "cloud",
    colors: makeColors("light", {
      brand: "#2563EB",
      brandContrast: "#FFFFFF",
      bgMain: "#F8FAFF",
      bgSidebar: "#EEF3FF",
      bgSubtle: "#FBFDFF",
      bgMuted: "#E6EEFF",
      bgHover: "#DBE6FF",
      bgElevated: "#FFFFFF",
      bgInput: "#FBFDFF",
      textPrimary: "#1E2A44",
      textSecondary: "#4F5F7D",
      textTertiary: "#7E8DA9",
      border: "#D4DFF4",
      borderSubtle: "#E5ECFA",
      borderStrong: "#BECDEA",
      danger: "#CC4753",
      warning: "#A97019",
      success: "#3D806E",
      info: "#2563EB",
      boardBg: "#FAFCFF",
      boardDot: "#4A5F85",
    }),
  },
  {
    id: "haiyan-dark",
    name: "海盐",
    description: "深蓝夜空，沉静通透",
    base: "dark",
    iconStyle: "duotone",
    brandMark: "cloud",
    colors: makeColors("dark", {
      brand: "#6C9BFF",
      brandContrast: "#0C1830",
      bgMain: "#0D1422",
      bgSidebar: "#111A2B",
      bgSubtle: "#152034",
      bgMuted: "#1B2941",
      bgHover: "#223452",
      bgElevated: "#172236",
      bgInput: "#141F32",
      textPrimary: "#E3EBF9",
      textSecondary: "#AFC0DE",
      textTertiary: "#7E92B3",
      border: "#2B3C5C",
      borderSubtle: "#21304A",
      borderStrong: "#3B5177",
      danger: "#F27F89",
      warning: "#E3B45F",
      success: "#7CCBB4",
      info: "#6C9BFF",
      boardBg: "#0F1727",
      boardDot: "#93A8CB",
    }),
  },
  {
    id: "yuanwei-light",
    name: "鸢尾",
    description: "柔紫微光，安静灵气",
    base: "light",
    iconStyle: "line",
    brandMark: "jade",
    colors: makeColors("light", {
      brand: "#5B5BD6",
      brandContrast: "#FFFFFF",
      bgMain: "#F8F8FF",
      bgSidebar: "#EFEFFA",
      bgSubtle: "#FBFAFF",
      bgMuted: "#E8E7F8",
      bgHover: "#DFDEF3",
      bgElevated: "#FFFFFF",
      bgInput: "#FCFBFF",
      textPrimary: "#282844",
      textSecondary: "#5B5B7F",
      textTertiary: "#8989A9",
      border: "#DAD9EE",
      borderSubtle: "#E9E8F7",
      borderStrong: "#C5C3E4",
      danger: "#C74655",
      warning: "#A87116",
      success: "#4A8068",
      info: "#5B5BD6",
      boardBg: "#FAFAFF",
      boardDot: "#5F5F8A",
    }),
  },
  {
    id: "yuanwei-dark",
    name: "鸢尾",
    description: "暗夜紫罗兰，沉静专注",
    base: "dark",
    iconStyle: "line",
    brandMark: "jade",
    colors: makeColors("dark", {
      brand: "#B49BF0",
      brandContrast: "#1C1233",
      bgMain: "#131120",
      bgSidebar: "#19162A",
      bgSubtle: "#1E1A30",
      bgMuted: "#26203B",
      bgHover: "#2F2748",
      bgElevated: "#211C35",
      bgInput: "#1C1830",
      textPrimary: "#EAE4F8",
      textSecondary: "#BFB3DB",
      textTertiary: "#8D80AC",
      border: "#3A3158",
      borderSubtle: "#2B2443",
      borderStrong: "#4E4171",
      danger: "#F27E89",
      warning: "#E3B560",
      success: "#84C7AE",
      info: "#B49BF0",
      boardBg: "#151222",
      boardDot: "#A596C9",
    }),
  },
  {
    id: "hupo-light",
    name: "琥珀",
    description: "暖金蜜色，温润明朗",
    base: "light",
    iconStyle: "soft",
    brandMark: "sparrow",
    colors: makeColors("light", {
      brand: "#A2660D",
      brandContrast: "#FFFFFF",
      bgMain: "#FFFBF2",
      bgSidebar: "#FFF3DF",
      bgSubtle: "#FFFDF8",
      bgMuted: "#F8EDDA",
      bgHover: "#F2E2C8",
      bgElevated: "#FFFFFF",
      bgInput: "#FFFCF6",
      textPrimary: "#382C1C",
      textSecondary: "#665540",
      textTertiary: "#94816A",
      border: "#E6D8C0",
      borderSubtle: "#F1E7D5",
      borderStrong: "#D5C09F",
      danger: "#C04539",
      warning: "#9A6A12",
      success: "#54805C",
      info: "#4C7090",
      boardBg: "#FFFCF6",
      boardDot: "#76644A",
    }),
  },
  {
    id: "hupo-dark",
    name: "琥珀",
    description: "琥珀夜色，暖光护眼",
    base: "dark",
    iconStyle: "soft",
    brandMark: "sparrow",
    colors: makeColors("dark", {
      brand: "#E3B35E",
      brandContrast: "#281B0A",
      bgMain: "#18140E",
      bgSidebar: "#1F1912",
      bgSubtle: "#231D15",
      bgMuted: "#2B2319",
      bgHover: "#352B1E",
      bgElevated: "#261F17",
      bgInput: "#211A13",
      textPrimary: "#EFE5D5",
      textSecondary: "#C8B79D",
      textTertiary: "#95846C",
      border: "#43372A",
      borderSubtle: "#33291F",
      borderStrong: "#594A38",
      danger: "#F27C6F",
      warning: "#E3B35E",
      success: "#8CBE96",
      info: "#7BAECB",
      boardBg: "#1C1711",
      boardDot: "#C0AD91",
    }),
  },
  {
    id: "chixia-light",
    name: "赤霞",
    description: "朱砂暖红，明快雅致",
    base: "light",
    iconStyle: "soft",
    brandMark: "mountain",
    colors: makeColors("light", {
      brand: "#C24C3E",
      brandContrast: "#FFFFFF",
      bgMain: "#FEF9F7",
      bgSidebar: "#FBEDE8",
      bgSubtle: "#FFFBF9",
      bgMuted: "#F8E8E3",
      bgHover: "#F3DDD6",
      bgElevated: "#FFFFFF",
      bgInput: "#FFFBF9",
      textPrimary: "#3B2824",
      textSecondary: "#6B524B",
      textTertiary: "#987F77",
      border: "#E8D4CE",
      borderSubtle: "#F2E4DF",
      borderStrong: "#D7BBB2",
      danger: "#B93B32",
      warning: "#A8741F",
      success: "#568061",
      info: "#4D708F",
      boardBg: "#FFFBF9",
      boardDot: "#775C54",
    }),
  },
  {
    id: "chixia-dark",
    name: "赤霞",
    description: "赤霞暗红，沉稳热烈",
    base: "dark",
    iconStyle: "soft",
    brandMark: "mountain",
    colors: makeColors("dark", {
      brand: "#F08775",
      brandContrast: "#2D100C",
      bgMain: "#1C1413",
      bgSidebar: "#231918",
      bgSubtle: "#281C1B",
      bgMuted: "#312221",
      bgHover: "#3B2928",
      bgElevated: "#2B1E1D",
      bgInput: "#261A19",
      textPrimary: "#F2E3DF",
      textSecondary: "#CEB5AE",
      textTertiary: "#9D837B",
      border: "#493533",
      borderSubtle: "#382928",
      borderStrong: "#604745",
      danger: "#F26B62",
      warning: "#E5B45F",
      success: "#8CC49A",
      info: "#80A9C8",
      boardBg: "#201615",
      boardDot: "#C7ABA3",
    }),
  },
  {
    id: "taiyuan-light",
    name: "苔原",
    description: "橄榄苔绿，自然素雅",
    base: "light",
    iconStyle: "classic",
    brandMark: "pine",
    colors: makeColors("light", {
      brand: "#5F7F3C",
      brandContrast: "#FFFFFF",
      bgMain: "#F9FAF3",
      bgSidebar: "#F1F4E7",
      bgSubtle: "#FCFCF8",
      bgMuted: "#ECEFDF",
      bgHover: "#E3E8D2",
      bgElevated: "#FFFFFF",
      bgInput: "#FCFCF8",
      textPrimary: "#2A3220",
      textSecondary: "#596449",
      textTertiary: "#879077",
      border: "#D9DFC9",
      borderSubtle: "#E8ECDB",
      borderStrong: "#C5CEB0",
      danger: "#BF473E",
      warning: "#A3721D",
      success: "#5B803F",
      info: "#4D7085",
      boardBg: "#FBFCF6",
      boardDot: "#606B4D",
    }),
  },
  {
    id: "taiyuan-dark",
    name: "苔原",
    description: "苔藓深林，安静耐看",
    base: "dark",
    iconStyle: "classic",
    brandMark: "pine",
    colors: makeColors("dark", {
      brand: "#A3C46E",
      brandContrast: "#16210A",
      bgMain: "#131710",
      bgSidebar: "#181E14",
      bgSubtle: "#1C2317",
      bgMuted: "#232C1C",
      bgHover: "#2C3723",
      bgElevated: "#1F2719",
      bgInput: "#1A2116",
      textPrimary: "#E7ECD9",
      textSecondary: "#B9C4A4",
      textTertiary: "#889476",
      border: "#38442F",
      borderSubtle: "#2A3424",
      borderStrong: "#4A5B3E",
      danger: "#EF7D72",
      warning: "#E0B25F",
      success: "#A3C46E",
      info: "#7CAFC9",
      boardBg: "#161B12",
      boardDot: "#A8B59A",
    }),
  },
  {
    id: "bingchuan-light",
    name: "冰川",
    description: "冰川青蓝，清冽通透",
    base: "light",
    iconStyle: "classic",
    brandMark: "jade",
    colors: makeColors("light", {
      brand: "#187B9C",
      brandContrast: "#FFFFFF",
      bgMain: "#F5FBFC",
      bgSidebar: "#E8F4F7",
      bgSubtle: "#FAFDFE",
      bgMuted: "#E1F0F4",
      bgHover: "#D3E8EE",
      bgElevated: "#FFFFFF",
      bgInput: "#FAFDFE",
      textPrimary: "#1C3138",
      textSecondary: "#4C6670",
      textTertiary: "#7B949D",
      border: "#D0E2E8",
      borderSubtle: "#E1EEF2",
      borderStrong: "#B8D2DA",
      danger: "#C3484E",
      warning: "#A6731F",
      success: "#2E8375",
      info: "#187B9C",
      boardBg: "#F8FCFD",
      boardDot: "#4A6C77",
    }),
  },
  {
    id: "bingchuan-dark",
    name: "冰川",
    description: "极夜深蓝，冷静沉浸",
    base: "dark",
    iconStyle: "classic",
    brandMark: "jade",
    colors: makeColors("dark", {
      brand: "#5DC3E0",
      brandContrast: "#0A2230",
      bgMain: "#0D161B",
      bgSidebar: "#111D23",
      bgSubtle: "#152229",
      bgMuted: "#1B2C34",
      bgHover: "#223740",
      bgElevated: "#18262D",
      bgInput: "#142127",
      textPrimary: "#E0EFF4",
      textSecondary: "#ADC5CE",
      textTertiary: "#7E99A3",
      border: "#2C424C",
      borderSubtle: "#21323A",
      borderStrong: "#3D5965",
      danger: "#F07F86",
      warning: "#E3B45F",
      success: "#6CC7B6",
      info: "#5DC3E0",
      boardBg: "#0F191F",
      boardDot: "#8FB0BC",
    }),
  },
];

const PRESET_BY_ID = new Map(THEME_PRESETS.map((preset) => [preset.id, preset]));

export const DEFAULT_LIGHT_THEME_ID = "maque-light";
export const DEFAULT_DARK_THEME_ID = "maque-dark";

export function getThemePresets(base?: ThemeBase) {
  return base
    ? THEME_PRESETS.filter((preset) => preset.base === base)
    : THEME_PRESETS;
}

export function getDefaultThemePreset(base: ThemeBase) {
  return (
    PRESET_BY_ID.get(base === "dark" ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID) ??
    THEME_PRESETS[0]
  );
}

export function deriveThemeTokens(
  base: ThemeBase,
  colors: ThemeColors,
): ThemeTokens {
  const dark = base === "dark";
  const brand = colors.brand;
  const brandHover = mix(brand, dark ? "#FFFFFF" : "#000000", dark ? 0.16 : 0.14);
  const shadowColor = dark ? "0, 0, 0" : "20, 34, 28";
  return {
    brand,
    brandHover,
    brandContrast: colors.brandContrast,
    brandSoft: rgba(brand, dark ? 0.14 : 0.1),
    brandBorder: rgba(brand, dark ? 0.36 : 0.3),
    bgMain: colors.bgMain,
    bgSidebar: colors.bgSidebar,
    bgSubtle: colors.bgSubtle,
    bgMuted: colors.bgMuted,
    bgHover: colors.bgHover,
    bgElevated: colors.bgElevated,
    bgInput: colors.bgInput,
    border: colors.border,
    borderSubtle: colors.borderSubtle,
    borderStrong: colors.borderStrong,
    textPrimary: colors.textPrimary,
    textSecondary: colors.textSecondary,
    textTertiary: colors.textTertiary,
    danger: colors.danger,
    dangerSoft: rgba(colors.danger, dark ? 0.12 : 0.09),
    warning: colors.warning,
    success: colors.success,
    info: colors.info,
    codeBg: colors.codeBg,
    codeInline: colors.codeInline,
    syntaxComment: colors.syntaxComment,
    syntaxKeyword: colors.syntaxKeyword,
    syntaxString: colors.syntaxString,
    syntaxTitle: colors.syntaxTitle,
    syntaxNumber: colors.syntaxNumber,
    syntaxBuiltIn: colors.syntaxBuiltIn,
    overlay: dark ? "rgba(0, 0, 0, 0.64)" : "rgba(20, 24, 22, 0.48)",
    shadowSm: dark
      ? `0 1px 2px rgba(${shadowColor}, 0.28), 0 6px 18px rgba(${shadowColor}, 0.16)`
      : `0 1px 2px rgba(${shadowColor}, 0.04), 0 4px 12px rgba(${shadowColor}, 0.04)`,
    shadowMd: dark
      ? `0 18px 48px rgba(${shadowColor}, 0.54), 0 4px 12px rgba(${shadowColor}, 0.22)`
      : `0 18px 46px rgba(${shadowColor}, 0.14), 0 4px 12px rgba(${shadowColor}, 0.07)`,
    selection: rgba(brand, dark ? 0.28 : 0.22),
    calloutInfoBg: rgba(colors.info, dark ? 0.12 : 0.07),
    calloutInfoBorder: rgba(colors.info, dark ? 0.28 : 0.22),
    calloutTipBg: rgba(colors.success, dark ? 0.1 : 0.07),
    calloutTipBorder: rgba(colors.success, dark ? 0.26 : 0.24),
    calloutWarningBg: rgba(colors.warning, dark ? 0.11 : 0.08),
    calloutWarningBorder: rgba(colors.warning, dark ? 0.28 : 0.25),
    calloutDangerBg: rgba(colors.danger, dark ? 0.11 : 0.07),
    calloutDangerBorder: rgba(colors.danger, dark ? 0.28 : 0.25),
    boardBg: colors.boardBg,
    boardDot: rgba(colors.boardDot, dark ? 0.24 : 0.2),
    boardSelection: brand,
  };
}

function toResolvedPalette(
  id: string,
  name: string,
  base: ThemeBase,
  colors: ThemeColors,
  source: "preset" | "custom",
  iconStyle: IconStyleId,
  brandMark: BrandMarkId,
): ResolvedThemePalette {
  return {
    id,
    name,
    base,
    source,
    iconStyle,
    brandMark,
    colors,
    tokens: deriveThemeTokens(base, colors),
  };
}

export function presetToPalette(preset: ThemePreset): ResolvedThemePalette {
  return toResolvedPalette(
    preset.id,
    preset.name,
    preset.base,
    preset.colors,
    "preset",
    normalizeIconStyle(preset.iconStyle),
    normalizeBrandMark(preset.brandMark),
  );
}

export function customThemeToPalette(theme: CustomTheme): ResolvedThemePalette {
  return toResolvedPalette(
    theme.id,
    theme.name,
    theme.base,
    theme.colors,
    "custom",
    normalizeIconStyle(theme.iconStyle),
    normalizeBrandMark(theme.brandMark),
  );
}

export function getThemePaletteById(
  id: string,
  customThemes: CustomTheme[],
): ResolvedThemePalette | null {
  const preset = PRESET_BY_ID.get(id);
  if (preset) return presetToPalette(preset);
  const custom = customThemes.find((theme) => theme.id === id);
  return custom ? customThemeToPalette(custom) : null;
}

export function resolveThemePalette(
  base: ThemeBase,
  lightThemeId: string,
  darkThemeId: string,
  customThemes: CustomTheme[],
): ResolvedThemePalette {
  const requestedId = base === "dark" ? darkThemeId : lightThemeId;
  const selected = getThemePaletteById(requestedId, customThemes);
  if (selected?.base === base) return selected;
  return presetToPalette(getDefaultThemePreset(base));
}

export function getDefaultThemeId(base: ThemeBase) {
  return base === "dark" ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID;
}

export function getPresetById(id: string) {
  return PRESET_BY_ID.get(id) ?? null;
}

function cloneColors(colors: ThemeColors): ThemeColors {
  return { ...colors };
}

export function normalizeThemeColors(
  raw: Partial<ThemeColors> | null | undefined,
  base: ThemeBase,
): ThemeColors {
  const fallback = getDefaultThemePreset(base).colors;
  const result = cloneColors(fallback);
  if (!raw) return result;
  (Object.keys(fallback) as Array<keyof ThemeColors>).forEach((key) => {
    const value = raw[key];
    if (typeof value === "string") {
      const normalized = normalizeHexColor(value);
      if (normalized) result[key] = normalized;
    }
  });
  return result;
}

export function createCustomTheme(
  name: string,
  base: ThemeBase,
  colors: ThemeColors,
  options: {
    id?: string;
    iconStyle?: IconStyleId;
    brandMark?: BrandMarkId;
  } = {},
): CustomTheme {
  const now = Date.now();
  return {
    id:
      options.id ??
      `custom-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim() || (base === "dark" ? "我的深色主题" : "我的浅色主题"),
    base,
    iconStyle: normalizeIconStyle(options.iconStyle),
    brandMark: normalizeBrandMark(options.brandMark),
    colors: normalizeThemeColors(colors, base),
    createdAt: now,
    updatedAt: now,
  };
}

export function parseCustomThemes(raw: string | undefined): CustomTheme[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: CustomTheme[] = [];
    parsed.slice(0, 80).forEach((item) => {
      if (!item || typeof item !== "object") return;
      const value = item as Partial<CustomTheme>;
      const base: ThemeBase = value.base === "dark" ? "dark" : "light";
      const id =
        typeof value.id === "string" && value.id.trim()
          ? value.id.trim()
          : undefined;
      if (!id || seen.has(id) || PRESET_BY_ID.has(id)) return;
      seen.add(id);
      const now = Date.now();
      result.push({
        id,
        name:
          typeof value.name === "string" && value.name.trim()
            ? value.name.trim().slice(0, 40)
            : base === "dark"
              ? "我的深色主题"
              : "我的浅色主题",
        base,
        iconStyle: normalizeIconStyle(value.iconStyle),
        brandMark: normalizeBrandMark(value.brandMark),
        colors: normalizeThemeColors(
          value.colors as Partial<ThemeColors> | undefined,
          base,
        ),
        createdAt: typeof value.createdAt === "number" ? value.createdAt : now,
        updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : now,
      });
    });
    return result;
  } catch {
    return [];
  }
}

export function serializeThemeExport(theme: CustomTheme): string {
  const payload: ThemeImportPayload = {
    schemaVersion: 1,
    kind: "maque-theme",
    name: theme.name,
    base: theme.base,
    iconStyle: theme.iconStyle,
    brandMark: theme.brandMark,
    colors: theme.colors,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseThemeImport(
  text: string,
): {
  name: string;
  base: ThemeBase;
  iconStyle: IconStyleId;
  brandMark: BrandMarkId;
  colors: ThemeColors;
} | null {
  try {
    const parsed = JSON.parse(text) as Partial<ThemeImportPayload>;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      parsed.kind !== "maque-theme"
    ) {
      return null;
    }
    const base: ThemeBase = parsed.base === "dark" ? "dark" : "light";
    if (parsed.base !== "light" && parsed.base !== "dark") return null;
    return {
      name:
        typeof parsed.name === "string" && parsed.name.trim()
          ? parsed.name.trim().slice(0, 40)
          : base === "dark"
            ? "导入的深色主题"
            : "导入的浅色主题",
      base,
      iconStyle: normalizeIconStyle(parsed.iconStyle),
      brandMark: normalizeBrandMark(parsed.brandMark),
      colors: normalizeThemeColors(
        parsed.colors as Partial<ThemeColors> | undefined,
        base,
      ),
    };
  } catch {
    return null;
  }
}

export interface ThemeContrastCheck {
  label: string;
  foreground: string;
  background: string;
  ratio: number;
  level: "good" | "ok" | "low";
}

export function getThemeContrastChecks(colors: ThemeColors): ThemeContrastCheck[] {
  const checks: Array<{
    label: string;
    foreground: string;
    background: string;
    good: number;
    ok: number;
  }> = [
    {
      label: "正文文字",
      foreground: colors.textPrimary,
      background: colors.bgMain,
      good: 7,
      ok: 4.5,
    },
    {
      label: "次级文字",
      foreground: colors.textSecondary,
      background: colors.bgMain,
      good: 4.5,
      ok: 3,
    },
    {
      label: "按钮文字",
      foreground: colors.brandContrast,
      background: colors.brand,
      good: 4.5,
      ok: 3,
    },
    {
      label: "代码文字",
      foreground: colors.textPrimary,
      background: colors.codeBg,
      good: 7,
      ok: 4.5,
    },
  ];
  return checks.map((item) => {
    const ratio = contrastRatio(item.foreground, item.background);
    return {
      label: item.label,
      foreground: item.foreground,
      background: item.background,
      ratio,
      level: ratio >= item.good ? "good" : ratio >= item.ok ? "ok" : "low",
    };
  });
}
