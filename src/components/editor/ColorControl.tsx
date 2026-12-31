import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ColorPicker, Popover } from "antd";
import {
  DownOutlined,
  FontColorsOutlined,
  HighlightOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { cn } from "../../lib/utils";

type ColorControlType = "text" | "highlight";

const RECENT_STORAGE_KEY: Record<ColorControlType, string> = {
  text: "maque-recent-text-colors",
  highlight: "maque-recent-highlight-colors",
};

const RECENT_LIMIT = 8;

const GRAYSCALE_COLORS = [
  "#000000",
  "#262626",
  "#434343",
  "#595959",
  "#737373",
  "#8c8c8c",
  "#bfbfbf",
  "#d9d9d9",
  "#f0f0f0",
  "#ffffff",
];

const HUE_COLORS = [
  "#f5222d",
  "#fa541c",
  "#fa8c16",
  "#fadb14",
  "#a0d911",
  "#52c41a",
  "#13c2c2",
  "#1677ff",
  "#2f54eb",
  "#eb2f96",
];

const TEXT_GRADIENTS = [
  "linear-gradient(135deg, #36cfc9 0%, #597ef7 100%)",
  "linear-gradient(135deg, #597ef7 0%, #b37feb 100%)",
  "linear-gradient(135deg, #ff85c0 0%, #ff4d4f 100%)",
  "linear-gradient(135deg, #ffd666 0%, #ff7a45 100%)",
];

function parseHex(hex: string) {
  const normalized = hex.replace("#", "");
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => char + char)
          .join("")
      : normalized;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function mixHex(hex: string, target: [number, number, number], amount: number) {
  const [red, green, blue] = parseHex(hex);
  const mix = (channel: number, destination: number) =>
    Math.round(channel + (destination - channel) * amount);
  return `#${[mix(red, target[0]), mix(green, target[1]), mix(blue, target[2])]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

const COLOR_GRID = [
  HUE_COLORS,
  HUE_COLORS.map((color) => mixHex(color, [255, 255, 255], 0.68)),
  HUE_COLORS.map((color) => mixHex(color, [255, 255, 255], 0.44)),
  HUE_COLORS.map((color) => mixHex(color, [255, 255, 255], 0.18)),
  HUE_COLORS.map((color) => mixHex(color, [0, 0, 0], 0.2)),
  HUE_COLORS.map((color) => mixHex(color, [0, 0, 0], 0.42)),
];

function normalizeColor(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function readRecentColors(type: ColorControlType) {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(RECENT_STORAGE_KEY[type]) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string" && !!item)
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function writeRecentColors(type: ColorControlType, colors: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      RECENT_STORAGE_KEY[type],
      JSON.stringify(colors),
    );
  } catch {
    // Recent colors are a convenience; storage failures must not block editing.
  }
}

function getFirstColor(value: string, fallback: string) {
  const match = value.match(/#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)/i);
  return match?.[0] ?? fallback;
}

function isGradient(value: string) {
  return /gradient\(/i.test(value);
}

function getPickerValue(value: string, type: ColorControlType) {
  const fallback = type === "text" ? "#262626" : "#fadb14";
  if (!value) return fallback;
  if (isGradient(value)) return getFirstColor(value, fallback);
  return value;
}

function ColorSwatch({
  color,
  label,
  active,
  gradient,
  onSelect,
}: {
  color: string;
  label: string;
  active: boolean;
  gradient?: boolean;
  onSelect: (value: string) => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "color-picker-swatch",
        gradient && "is-gradient",
        active && "active",
      )}
      style={{ "--swatch-color": color } as CSSProperties}
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(color)}
    />
  );
}

export function ColorControl({
  type,
  value,
  onSelect,
}: {
  type: ColorControlType;
  value: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [recentColors, setRecentColors] = useState<string[]>(() =>
    readRecentColors(type),
  );
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const normalized = normalizeColor(value);
  const isDefault = !normalized;
  const activeColor = isDefault
    ? type === "text"
      ? "var(--text-primary)"
      : "#fadb14"
    : value;
  const pickerValue = getPickerValue(value, type);

  useEffect(() => {
    if (open) setRecentColors(readRecentColors(type));
  }, [open, type]);

  const closeAll = useCallback(() => {
    setPickerOpen(false);
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) {
      setPickerOpen(false);
      return;
    }
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".color-picker-panel")) return;
      if (triggerRef.current?.contains(target)) return;
      if (target.closest(".ant-color-picker")) return;
      if (target.closest(".toolbar-color-more-picker")) return;
      if (target.closest(".ant-select-dropdown")) return;
      closeAll();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAll();
    };
    document.addEventListener("mousedown", handleMouseDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [closeAll, open]);

  const selectColor = (next: string, remember = false) => {
    if (remember) {
      const nextRecent = [
        next,
        ...recentColors.filter(
          (color) => normalizeColor(color) !== normalizeColor(next),
        ),
      ].slice(0, RECENT_LIMIT);
      setRecentColors(nextRecent);
      writeRecentColors(type, nextRecent);
    }
    onSelect(next);
    closeAll();
  };

  const defaultLabel = type === "text" ? "默认" : "无填充色";
  const defaultPreviewClass =
    type === "text"
      ? "color-picker-default-preview"
      : "color-picker-clear-preview";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) closeAll();
      }}
      trigger={[]}
      placement="bottomLeft"
      arrow={false}
      destroyOnHidden
      rootClassName="color-picker-popover-root"
      content={
        <div className="color-picker-panel">
          <button
            type="button"
            className={cn("color-picker-default-row", isDefault && "active")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => selectColor("")}
          >
            <span className={defaultPreviewClass} />
            <span>{defaultLabel}</span>
          </button>

          <div className="color-picker-section">
            <div className="color-picker-grid grayscale">
              {GRAYSCALE_COLORS.map((color) => (
                <ColorSwatch
                  key={color}
                  color={color}
                  label={color}
                  active={normalized === normalizeColor(color)}
                  onSelect={selectColor}
                />
              ))}
            </div>
            <div className="color-picker-grid">
              {COLOR_GRID.flat().map((color) => (
                <ColorSwatch
                  key={color}
                  color={color}
                  label={color}
                  active={normalized === normalizeColor(color)}
                  onSelect={selectColor}
                />
              ))}
            </div>
          </div>

          {type === "text" && (
            <div className="color-picker-section">
              <span className="color-picker-section-title">渐变色</span>
              <div className="color-picker-gradient-row">
                {TEXT_GRADIENTS.map((gradient, index) => (
                  <ColorSwatch
                    key={gradient}
                    color={gradient}
                    label={`渐变色 ${index + 1}`}
                    active={normalized === normalizeColor(gradient)}
                    gradient
                    onSelect={selectColor}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="color-picker-section">
            <span className="color-picker-section-title">最近使用自定义颜色</span>
            {recentColors.length ? (
              <div className="color-picker-grid recent">
                {recentColors.map((color) => (
                  <ColorSwatch
                    key={color}
                    color={color}
                    label={`最近使用 ${color}`}
                    active={normalized === normalizeColor(color)}
                    onSelect={selectColor}
                  />
                ))}
              </div>
            ) : (
              <span className="color-picker-empty">暂无</span>
            )}
          </div>

          <ColorPicker
            open={pickerOpen}
            value={pickerValue}
            placement="leftBottom"
            trigger="click"
            arrow={false}
            showText={false}
            rootClassName="toolbar-color-more-picker"
            onOpenChange={setPickerOpen}
            onChangeComplete={(color) => {
              const rgb = color.toRgb();
              const next =
                rgb.a < 1
                  ? color.toRgbString()
                  : color.toHexString().toUpperCase();
              selectColor(next, true);
            }}
          >
            <button
              type="button"
              className={cn("color-picker-more-row", pickerOpen && "active")}
                aria-expanded={pickerOpen}
              onMouseDown={(event) => event.preventDefault()}
                onClickCapture={(event) => {
                  if (!pickerOpen) return;
                  event.preventDefault();
                  event.stopPropagation();
                  closeAll();
                }}
            >
              <span className="color-picker-rainbow" aria-hidden="true" />
              <span>更多颜色</span>
              <RightOutlined />
            </button>
          </ColorPicker>
        </div>
      }
    >
      <button
        ref={triggerRef}
        type="button"
        className={cn("toolbar-color", open && "active")}
        title={type === "text" ? "文字颜色" : "文字高亮"}
        aria-label={type === "text" ? "文字颜色" : "文字高亮"}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (open) {
            closeAll();
          } else {
            setOpen(true);
          }
        }}
      >
        {type === "text" ? (
          <FontColorsOutlined style={{ fontSize: 15 }} />
        ) : (
          <HighlightOutlined style={{ fontSize: 15 }} />
        )}
        <DownOutlined className="toolbar-color-chevron" />
        <span
          className="toolbar-color-indicator"
          style={{
            background: activeColor,
          }}
        />
      </button>
    </Popover>
  );
}
