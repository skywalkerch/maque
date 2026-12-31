import { useState, type CSSProperties } from "react";
import { Popover } from "antd";
import { Highlighter, Palette } from "lucide-react";
import { cn } from "../../lib/utils";

const TEXT_COLORS = [
  { label: "默认", value: "", color: "var(--text-primary)" },
  { label: "柔灰", value: "#666c69", color: "#666c69" },
  { label: "朱红", value: "#e5484d", color: "#e5484d" },
  { label: "暖橙", value: "#f76b15", color: "#f76b15" },
  { label: "琥珀", value: "#e5a000", color: "#e5a000" },
  { label: "雀羽绿", value: "#00a870", color: "#00a870" },
  { label: "湖蓝", value: "#0b7dda", color: "#0b7dda" },
  { label: "紫藤", value: "#8e4ec6", color: "#8e4ec6" },
  { label: "莓果", value: "#e93d82", color: "#e93d82" },
];

const HIGHLIGHT_COLORS = [
  { label: "无高亮", value: "", color: "transparent" },
  { label: "奶油黄", value: "#fff0a6", color: "#fff0a6" },
  { label: "薄荷绿", value: "#c9f7d0", color: "#c9f7d0" },
  { label: "天空蓝", value: "#cce7ff", color: "#cce7ff" },
  { label: "樱花粉", value: "#ffd6e7", color: "#ffd6e7" },
  { label: "丁香紫", value: "#e9ddff", color: "#e9ddff" },
  { label: "蜜桃橙", value: "#ffe2bf", color: "#ffe2bf" },
];

export function ColorControl({
  type,
  value,
  onSelect,
}: {
  type: "text" | "highlight";
  value: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const palette = type === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const normalized = value.toLowerCase();
  const activeSwatch =
    palette.find((item) => item.value && item.value === normalized) ??
    palette[0];

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottom"
      arrow={false}
      content={
        <div className="toolbar-color-popover">
          <span>{type === "text" ? "文字颜色" : "文字高亮"}</span>
          <div className="toolbar-swatches">
            {palette.map((item) => (
              <button
                key={item.label}
                type="button"
                className={cn(
                  "toolbar-swatch",
                  activeSwatch.value === item.value && "active",
                  !item.value && "clear",
                )}
                style={{ "--swatch": item.color } as CSSProperties}
                aria-label={item.label}
                data-tooltip={item.label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(item.value);
                  setOpen(false);
                }}
              />
            ))}
          </div>
        </div>
      }
    >
      <button
        type="button"
        className={cn("toolbar-color", open && "active")}
        title={type === "text" ? "文字颜色" : "文字高亮"}
        aria-label={type === "text" ? "文字颜色" : "文字高亮"}
        onMouseDown={(event) => event.preventDefault()}
      >
        {type === "text" ? <Palette size={15} /> : <Highlighter size={15} />}
        <span
          className="toolbar-color-indicator"
          style={{
            background:
              type === "text" && !activeSwatch.value
                ? "var(--text-primary)"
                : activeSwatch.color,
          }}
        />
      </button>
    </Popover>
  );
}
