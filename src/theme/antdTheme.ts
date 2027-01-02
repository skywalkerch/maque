import { theme as antdTheme, type ThemeConfig } from "antd";
import type { FontFamilyId } from "../types";
import { DEFAULT_FONT_FAMILY, getFontStack } from "./appearance";
import type { ResolvedThemePalette } from "./types";

export function getAntdTheme(
  palette: ResolvedThemePalette,
  fontFamily: FontFamilyId = DEFAULT_FONT_FAMILY,
  fontSize = 14,
): ThemeConfig {
  const dark = palette.base === "dark";
  const tokens = palette.tokens;

  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: tokens.brand,
      colorPrimaryHover: tokens.brandHover,
      colorLink: tokens.brandHover,
      colorInfo: tokens.info,
      colorSuccess: tokens.success,
      colorWarning: tokens.warning,
      colorError: tokens.danger,
      colorBgBase: tokens.bgMain,
      colorBgContainer: tokens.bgElevated,
      colorBgElevated: tokens.bgElevated,
      colorBgLayout: tokens.bgSubtle,
      colorText: tokens.textPrimary,
      colorTextSecondary: tokens.textSecondary,
      colorTextTertiary: tokens.textTertiary,
      colorTextPlaceholder: tokens.textTertiary,
      colorBorder: tokens.border,
      colorBorderSecondary: tokens.borderSubtle,
      colorFillAlter: tokens.bgMuted,
      colorFillSecondary: tokens.bgHover,
      colorFillTertiary: tokens.bgSubtle,
      fontFamily: getFontStack(fontFamily),
      fontSize,
      borderRadius: 11,
      borderRadiusLG: 16,
      borderRadiusSM: 9,
      borderRadiusXS: 7,
      controlHeight: 36,
      controlHeightSM: 30,
      controlHeightLG: 42,
      motionEaseInOut: "cubic-bezier(0.65, 0, 0.35, 1)",
      motionEaseOut: "cubic-bezier(0.16, 1, 0.3, 1)",
      motionEaseOutBack: "cubic-bezier(0.34, 1.3, 0.64, 1)",
      motionDurationFast: "0.14s",
      motionDurationMid: "0.2s",
      motionDurationSlow: "0.28s",
      boxShadowSecondary: tokens.shadowMd,
    },
    components: {
      Dropdown: {
        paddingBlock: 6,
      },
      Modal: {
        contentBg: tokens.bgElevated,
        headerBg: "transparent",
        footerBg: "transparent",
      },
      Segmented: {
        itemSelectedBg: tokens.bgElevated,
        itemSelectedColor: tokens.textPrimary,
        trackBg: tokens.bgMuted,
        trackPadding: 4,
      },
      Tooltip: {
        maxWidth: 280,
        colorBgSpotlight: tokens.bgElevated,
        colorTextLightSolid: tokens.textPrimary,
      },
    },
  };
}
