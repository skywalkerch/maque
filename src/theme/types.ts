export type ThemeBase = "light" | "dark";

export type IconStyleId = "classic" | "line" | "soft" | "duotone";

export type BrandMarkId =
  | "sparrow"
  | "paper"
  | "jade"
  | "cloud"
  | "pine"
  | "mountain"
  | "minimal";

export interface ThemeColors {
  brand: string;
  brandContrast: string;
  bgMain: string;
  bgSidebar: string;
  bgSubtle: string;
  bgMuted: string;
  bgHover: string;
  bgElevated: string;
  bgInput: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  border: string;
  borderSubtle: string;
  borderStrong: string;
  danger: string;
  warning: string;
  success: string;
  info: string;
  codeBg: string;
  codeInline: string;
  syntaxComment: string;
  syntaxKeyword: string;
  syntaxString: string;
  syntaxTitle: string;
  syntaxNumber: string;
  syntaxBuiltIn: string;
  boardBg: string;
  boardDot: string;
}

export interface ThemeTokens {
  brand: string;
  brandHover: string;
  brandContrast: string;
  brandSoft: string;
  brandBorder: string;
  bgMain: string;
  bgSidebar: string;
  bgSubtle: string;
  bgMuted: string;
  bgHover: string;
  bgElevated: string;
  bgInput: string;
  border: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  success: string;
  info: string;
  codeBg: string;
  codeInline: string;
  syntaxComment: string;
  syntaxKeyword: string;
  syntaxString: string;
  syntaxTitle: string;
  syntaxNumber: string;
  syntaxBuiltIn: string;
  overlay: string;
  shadowSm: string;
  shadowMd: string;
  selection: string;
  calloutInfoBg: string;
  calloutInfoBorder: string;
  calloutTipBg: string;
  calloutTipBorder: string;
  calloutWarningBg: string;
  calloutWarningBorder: string;
  calloutDangerBg: string;
  calloutDangerBorder: string;
  boardBg: string;
  boardDot: string;
  boardSelection: string;
}

export interface CustomTheme {
  id: string;
  name: string;
  base: ThemeBase;
  iconStyle: IconStyleId;
  brandMark: BrandMarkId;
  colors: ThemeColors;
  createdAt: number;
  updatedAt: number;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  base: ThemeBase;
  iconStyle: IconStyleId;
  brandMark: BrandMarkId;
  colors: ThemeColors;
}

export interface ResolvedThemePalette {
  id: string;
  name: string;
  base: ThemeBase;
  source: "preset" | "custom";
  iconStyle: IconStyleId;
  brandMark: BrandMarkId;
  colors: ThemeColors;
  tokens: ThemeTokens;
}

export interface ThemeImportPayload {
  schemaVersion: 1;
  kind: "maque-theme";
  name: string;
  base: ThemeBase;
  iconStyle?: IconStyleId;
  brandMark?: BrandMarkId;
  colors: ThemeColors;
}
