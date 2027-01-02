import { Tooltip } from "antd";
import { cn } from "../../lib/utils";
import {
  STICKER_COLORS,
  STICKER_PATTERNS,
  type StickerColorId,
  type StickerPatternId,
} from "./model";

export function StickerDesignPicker({
  color,
  pattern,
  onColorChange,
  onPatternChange,
}: {
  color: StickerColorId;
  pattern: StickerPatternId;
  onColorChange: (color: StickerColorId) => void;
  onPatternChange: (pattern: StickerPatternId) => void;
}) {
  return (
    <>
      <div className="sticker-pattern-section">
        <span>贴纸图案</span>
        <div className="sticker-pattern-grid">
          {STICKER_PATTERNS.map((item) => (
            <Tooltip key={item.id} title={`${item.label} · ${item.description}`}>
              <button
                type="button"
                className={cn(
                  "sticker-pattern-option",
                  pattern === item.id && "active",
                )}
                onClick={() => onPatternChange(item.id)}
                aria-label={`选择贴纸图案：${item.label}`}
                aria-pressed={pattern === item.id}
              >
                <span
                  className={cn(
                    "sticker-pattern-preview",
                    `sticker-color-${color}`,
                    `sticker-pattern-${item.id}`,
                  )}
                  aria-hidden="true"
                >
                  <span>Aa</span>
                </span>
                <span className="sticker-pattern-option-label">
                  {item.label}
                </span>
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
      <div className="sticker-color-section">
        <span>贴纸配色</span>
        <div className="sticker-color-row">
          {STICKER_COLORS.map((item) => (
            <Tooltip key={item.id} title={item.label}>
              <button
                type="button"
                className={cn(
                  "sticker-color-dot",
                  color === item.id && "active",
                )}
                style={{ backgroundColor: item.swatch }}
                onClick={() => onColorChange(item.id)}
                aria-label={item.label}
                aria-pressed={color === item.id}
              />
            </Tooltip>
          ))}
        </div>
      </div>
    </>
  );
}
