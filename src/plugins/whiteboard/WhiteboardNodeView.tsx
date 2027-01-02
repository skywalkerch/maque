import { useMemo } from "react";
import DOMPurify from "dompurify";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  Download,
  GripVertical,
  Maximize2,
  PencilRuler,
} from "../../components/ui/icons";
import { requestWhiteboardEditor } from "../../editor/bridge";
import { saveTextFile } from "../../lib/desktop";
import { useAppStore } from "../../store/useAppStore";
import "./whiteboard.css";

function sanitizeWhiteboardSvg(svg: string) {
  if (!svg.trim()) return "";
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "iframe", "object", "embed"],
  });
}

export function WhiteboardNodeView({
  node,
  getPos,
}: NodeViewProps) {
  const title = String(node.attrs.title ?? "自由画板");
  const scene = String(node.attrs.scene ?? "");
  const svg = String(node.attrs.svg ?? "");
  const safeSvg = useMemo(() => sanitizeWhiteboardSvg(svg), [svg]);

  const openEditor = () => {
    const pos = getPos();
    requestWhiteboardEditor({
      mode: "edit",
      pos: typeof pos === "number" ? pos : undefined,
      title,
      scene,
      svg,
    });
  };

  const exportSvg = async () => {
    if (!safeSvg) return;
    const filename = `${title.replace(/[\\/:*?"<>|]/g, "_").trim() || "自由画板"}.svg`;
    const saved = await saveTextFile(
      filename,
      safeSvg,
      "image/svg+xml;charset=utf-8",
    );
    if (saved) {
      useAppStore.getState().showToast("已导出 SVG", "success");
    }
  };

  return (
    <NodeViewWrapper
      className="whiteboard-node"
      contentEditable={false}
      data-type="whiteboard-block"
    >
      <div className="whiteboard-node-chrome">
        <span className="whiteboard-node-grip" data-drag-handle aria-hidden="true">
          <GripVertical size={16} />
        </span>
        <div className="whiteboard-node-meta">
          <PencilRuler size={14} />
          <span>{title}</span>
        </div>
        <div className="whiteboard-node-actions">
          {safeSvg && (
            <button
              type="button"
              className="whiteboard-node-action"
              title="导出 SVG"
              onClick={() => void exportSvg()}
            >
              <Download size={14} />
            </button>
          )}
          <button
            type="button"
            className="whiteboard-node-action"
            title="编辑自由画板"
            onClick={openEditor}
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>
      <div
        className="whiteboard-node-surface"
        onDoubleClick={openEditor}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openEditor();
          }
        }}
      >
        {safeSvg ? (
          <div
            className="whiteboard-node-svg"
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        ) : (
          <div className="whiteboard-node-empty">
            <PencilRuler size={20} />
            <span>点击编辑自由画板</span>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}
