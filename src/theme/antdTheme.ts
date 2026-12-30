import { theme as antdTheme, type ThemeConfig } from "antd";
import type { FontFamilyId } from "../types";
import { DEFAULT_FONT_FAMILY, getFontStack } from "./appearance";

export function getAntdTheme(
  resolved: "light" | "dark",
  fontFamily: FontFamilyId = DEFAULT_FONT_FAMILY,
): ThemeConfig {
  const dark = resolved === "dark";
  const brand = dark ? "#2ed790" : "#00b96b";
  const brandHover = dark ? "#52e6aa" : "#009456";

  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: brand,
      colorLink: brandHover,
      colorInfo: brand,
      colorSuccess: brand,
      colorBgBase: dark ? "#141414" : "#ffffff",
      colorBgContainer: dark ? "#1f1f1f" : "#ffffff",
      colorBgElevated: dark ? "#242625" : "#ffffff",
      colorBgLayout: dark ? "#181a19" : "#f7f8f8",
      colorText: dark ? "#e7e9e8" : "#242726",
      colorTextSecondary: dark ? "#b9bfbc" : "#5d6260",
      colorTextTertiary: dark ? "#888f8b" : "#8c9290",
      colorBorder: dark ? "#343837" : "#e5e9e7",
      colorBorderSecondary: dark ? "#2a2e2d" : "#eef1ef",
      colorFillAlter: dark ? "#252827" : "#f5f7f6",
      fontFamily: getFontStack(fontFamily),
      fontSize: 14,
      borderRadius: 11,
      borderRadiusLG: 16,
      borderRadiusSM: 9,
      borderRadiusXS: 7,
      controlHeight: 36,
      controlHeightSM: 30,
      controlHeightLG: 42,
      motionEaseInOut: "cubic-bezier(0.22, 1, 0.36, 1)",
      motionEaseOut: "cubic-bezier(0.16, 1, 0.3, 1)",
      motionEaseOutBack: "cubic-bezier(0.34, 1.56, 0.64, 1)",
      motionDurationFast: "0.14s",
      motionDurationMid: "0.24s",
      motionDurationSlow: "0.34s",
      boxShadowSecondary: dark
        ? "0 18px 48px rgba(0, 0, 0, 0.54), 0 4px 12px rgba(0, 0, 0, 0.22)"
        : "0 18px 46px rgba(24, 45, 35, 0.14), 0 4px 12px rgba(24, 45, 35, 0.07)",
    },
    components: {
      Dropdown: {
        paddingBlock: 6,
      },
      Modal: {
        contentBg: dark ? "#1f2221" : "#ffffff",
        headerBg: "transparent",
        footerBg: "transparent",
      },
      Segmented: {
        itemSelectedBg: dark ? "#333836" : "#ffffff",
        itemSelectedColor: dark ? "#f1f5f3" : "#202422",
        trackBg: dark ? "#202322" : "#eef1ef",
        trackPadding: 4,
      },
      Tooltip: {
        maxWidth: 280,
      },
    },
  };
}
