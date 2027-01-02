import type { CSSProperties, ReactNode } from "react";
import type {
  BrandMarkId,
  IconStyleId,
  ResolvedThemePalette,
} from "../../theme/types";
import { useActiveThemePalette } from "../../theme/runtime";
import { cn } from "../../lib/utils";

function renderMark(mark: BrandMarkId): ReactNode {
  switch (mark) {
    case "paper":
      return (
        <>
          <path
            d="M1 44 44 1h-29A14 14 0 0 0 1 15Z"
            fill="var(--emblem-contrast)"
            opacity="0.1"
          />
          <path d="M8 43 25 22l22 5-10 22Z" fill="#FFF4DC" />
          <path d="m25 22 16-11 4 17Z" fill="#FFC466" />
          <path d="m47 27 11-4-5 10Z" fill="#FFE1A2" />
          <path d="m8 43 37-15-10 21Z" fill="#FFD07A" opacity="0.72" />
          <path
            d="M25 22 37 49M8 43l37-15"
            fill="none"
            stroke="var(--emblem-hover)"
            strokeWidth="1.2"
            strokeLinejoin="round"
            opacity="0.5"
          />
          <path d="M54 25.5 62 28.5l-8.5 2Z" fill="#FFA63C" />
          <circle cx="49.5" cy="27.3" r="1.35" fill="#173A2C" />
        </>
      );
    case "jade":
      return (
        <>
          <path
            d="M1 44 44 1h-29A14 14 0 0 0 1 15Z"
            fill="var(--emblem-contrast)"
            opacity="0.08"
          />
          <circle cx="32" cy="35" r="21" fill="#EAFBF3" />
          <circle
            cx="32"
            cy="35"
            r="16.5"
            fill="none"
            stroke="var(--emblem-brand)"
            strokeWidth="1.4"
            opacity="0.28"
          />
          <path
            d="M17 39c4-6 10-9 18-9 4 0 8 1 11 4-3 7-9 11-17 10-5-1-9-2-12-5Z"
            fill="var(--emblem-brand)"
          />
          <path
            d="M28 33c4-5 10-8 17-8-4 4-8 8-11 12Z"
            fill="var(--emblem-hover)"
          />
          <path
            d="M21 41c-3 2-5 4-6 7 4-1 7-3 9-5Z"
            fill="var(--emblem-brand)"
          />
          <circle cx="42.5" cy="32" r="1.2" fill="#EAFBF3" />
          <circle cx="32" cy="9" r="3.2" fill="#FFF4DC" />
          <path
            d="M32 12v7M27 20h10"
            fill="none"
            stroke="#FFF4DC"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.88"
          />
        </>
      );
    case "cloud":
      return (
        <>
          <path
            d="M7 16c6-5 14-5 20 0M6 50c7-6 16-6 23-1M41 55c6-4 12-4 18-1"
            fill="none"
            stroke="#FFF7E8"
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity="0.32"
          />
          <path
            d="M18 38c7-5 17-8 28-7 3 0 3 3-1 4-8 2-16 4-23 8Z"
            fill="#FFF7E8"
          />
          <path
            d="M30 34c3-10 12-17 25-19-7 7-12 14-15 21Z"
            fill="#FFC466"
          />
          <path
            d="M29 37c6 4 14 6 22 5-7 5-17 3-25-2Z"
            fill="#FFE1A2"
          />
          <path d="m46 31.5 8 1-8 2.5Z" fill="#FFA63C" />
          <circle cx="44.5" cy="33" r="1.3" fill="#173A2C" />
        </>
      );
    case "pine":
      return (
        <>
          <path
            d="M7 50c11-4 22-5 34-3 8 1 13-1 17-4"
            fill="none"
            stroke="#E8CBA2"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g
            fill="none"
            stroke="#9FD7B6"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path d="M14 48l-3-6M19 47l-2-7M24 46v-7M30 46l2-7M49 47l3-6M54 46l4-6" />
          </g>
          <path d="M17 37 7 43l11 0Z" fill="#FFE1A2" />
          <ellipse cx="28" cy="34" rx="12" ry="10" fill="#FFF7E8" />
          <circle cx="37.5" cy="29" r="7.5" fill="#FFF7E8" />
          <ellipse cx="28" cy="35" rx="7" ry="5" fill="#FFB85C" />
          <path d="m44.5 28.5 5.5 2-5.5 2Z" fill="#FFA63C" />
          <circle cx="39.5" cy="27.5" r="1.5" fill="#173A2C" />
          <circle cx="40" cy="27" r="0.6" fill="#FFFFFF" />
        </>
      );
    case "mountain":
      return (
        <>
          <circle cx="45" cy="19" r="8" fill="#FFE7B0" opacity="0.95" />
          <path
            d="M3 53 20 29l10 14 9-11 22 21Z"
            fill="#FFF3DA"
            opacity="0.34"
          />
          <path
            d="M10 55 27 35l11 12 10-8 12 16Z"
            fill="#14201C"
            opacity="0.38"
          />
          <path d="m27 35 4 5-4 2-3-2Z" fill="#FFF7E8" opacity="0.86" />
          <path
            d="M12 21c4-4 11-6 18-5-3 4-9 7-15 8l-7 3Z"
            fill="#FFF7E8"
          />
          <path
            d="M20 17c2-6 8-9 15-9-4 4-8 8-10 12Z"
            fill="#FFD07A"
          />
          <circle cx="27" cy="16.5" r="1.2" fill="#173A2C" />
        </>
      );
    case "minimal":
      return (
        <>
          <circle cx="38" cy="25" r="9" fill="#FFF7E8" />
          <path
            d="M20 38c0-8 6-13 14-13s12 5 12 12c0 7-6 12-14 12-7 0-12-5-12-11Z"
            fill="#FFF7E8"
          />
          <path
            d="M24 41c3-6 9-9 16-9 2 5 0 10-5 13-4 2-8 0-11-4Z"
            fill="#FFB85C"
          />
          <path d="m46.5 24 10 3-10 3Z" fill="#FFA63C" />
          <path d="M22 36 7 43l11 2Z" fill="#FFE1A2" />
          <circle cx="40.5" cy="23" r="1.7" fill="#173A2C" />
          <circle cx="41.1" cy="22.4" r="0.6" fill="#FFFFFF" />
        </>
      );
    case "sparrow":
    default:
      return (
        <>
          <ellipse
            cx="34"
            cy="54"
            rx="18"
            ry="3"
            fill="#123322"
            opacity="0.18"
          />
          <path
            d="M22 42c-7-1-13 1-17 4-1 1 0 3 2 3 6 1 12-1 18-4Z"
            fill="#FFE1A2"
          />
          <path
            d="M23 46c-6 0-11 2-15 6-1 1 0 2 2 2 6-1 12-4 16-7Z"
            fill="#FFD07A"
          />
          <path
            d="M18 43c0-9 6-18 16-23 6-2 13-3 18 1 5 3 6 9 4 15-2 6-5 11-10 15-7 4-17 4-23 0-3-2-5-5-5-8Z"
            fill="#FFF7E8"
          />
          <path
            d="M21 39c2-7 7-13 14-16 6-2 12-2 16 1 3 3 3 7 0 10-6 5-18 6-30 5Z"
            fill="#FFE9C0"
            opacity="0.74"
          />
          <path
            d="M24 47c2-4 5-7 9-9 5-2 10-2 13 1 2 3 1 7-3 9-6 3-14 3-19-1Z"
            fill="#FFB85C"
          />
          <path
            d="M29 45c3-2 8-2 13-1M31 48c3-1 6-1.5 9-1.5"
            fill="none"
            stroke="#FFF4D8"
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.86"
          />
          <path
            d="M55 29c3 1 6 2 8 3.5-3 1.5-6 2-8.5 1.5Z"
            fill="#FFA63C"
          />
          <circle cx="48.5" cy="26.5" r="2" fill="#173A2C" />
          <circle cx="49.1" cy="25.9" r="0.7" fill="#FFFFFF" />
        </>
      );
  }
}

export function ThemeEmblem({
  mark,
  iconStyle,
  palette,
  className,
  title,
}: {
  mark?: BrandMarkId;
  iconStyle?: IconStyleId;
  palette?: Pick<ResolvedThemePalette, "brandMark" | "iconStyle" | "tokens">;
  className?: string;
  title?: string;
}) {
  const activePalette = useActiveThemePalette();
  const resolved = palette ?? activePalette;
  const activeMark = mark ?? resolved.brandMark ?? "sparrow";
  const activeStyle = iconStyle ?? resolved.iconStyle ?? "classic";
  const tokens = resolved.tokens;
  const style = {
    "--emblem-brand": tokens.brand,
    "--emblem-hover": tokens.brandHover,
    "--emblem-contrast": tokens.brandContrast,
    "--emblem-soft": tokens.brandSoft,
  } as CSSProperties;
  return (
    <span
      className={cn("theme-emblem", className)}
      data-icon-style={activeStyle}
      data-emblem={activeMark}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      title={title}
    >
      <svg viewBox="0 0 64 64" focusable="false">
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="14"
          fill="var(--emblem-brand)"
        />
        <path
          d="M1 27C15 17 34 9 63 7v9C41 15 20 22 1 37Z"
          fill="var(--emblem-contrast)"
          opacity="0.11"
        />
        {renderMark(activeMark)}
        <rect
          x="1.6"
          y="1.6"
          width="60.8"
          height="60.8"
          rx="13.4"
          fill="none"
          stroke="var(--emblem-contrast)"
          strokeWidth="1.2"
          opacity="0.16"
        />
      </svg>
    </span>
  );
}
