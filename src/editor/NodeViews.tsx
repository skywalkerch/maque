import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import DOMPurify from "dompurify";
import katex from "katex";
import { Popover, Select } from "antd";
import EmojiPickerReact, {
  EmojiStyle,
  type EmojiClickData,
} from "emoji-picker-react";
import zhEmojiData from "emoji-picker-react/data/emojis-zh";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CircleHelp,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe2,
  GripVertical,
  Hash,
  Link2,
  LoaderCircle,
  Maximize2,
  Music2,
  Pencil,
  Pin,
  Play,
  RefreshCw,
  Smile,
  StickyNote,
  Table2,
  Trash2,
  X,
} from "../components/ui/icons";
import { requestEmbedEditor, requestDrawingEditor } from "./bridge";
import { getEmbedDomain, resolveEmbed } from "./embed";
import { renderMermaidSvg } from "./mermaid";
import { useResolvedTheme } from "./theme";
import { useActiveThemePalette } from "../theme/runtime";
import { openExternalUrl, saveTextFile } from "../lib/desktop";
import {
  cn,
  formatRelativeTime,
  getMemoTitle,
  isSafeHttpUrl,
  makeExcerpt,
} from "../lib/utils";
import { useAppStore } from "../store/useAppStore";
import { api } from "../lib/api";
import {
  markdownToHtml,
  markdownToPlainText,
  sanitizeEditorHtml,
} from "../lib/markdown";
import {
  extractHtmlSection,
  resolveWikiDocument,
  splitWikiTarget,
} from "../lib/wiki";
import {
  MAX_BLOCK_EMOJIS,
  parseBlockEmojis,
  addBlockEmoji,
} from "../lib/emojiRow";
import type { DrawingCanvasResult } from "./DrawingCanvas";

const InlineDrawingCanvas = lazy(() => import("./DrawingCanvas"));

const CALLOUT_OPTIONS = [
  { value: "info", label: "信息", emoji: "💡" },
  { value: "tip", label: "提示", emoji: "✨" },
  { value: "success", label: "成功", emoji: "✅" },
  { value: "warning", label: "注意", emoji: "⚠️" },
  { value: "danger", label: "重要", emoji: "🚨" },
];

export function CalloutNodeView({ node, updateAttributes, editor }: NodeViewProps) {
  const type = String(node.attrs.type ?? "info");
  const emoji = String(node.attrs.emoji ?? "💡");
  const storedTitle = String(node.attrs.title ?? "");
  const [title, setTitle] = useState(storedTitle);
  const currentIndex = Math.max(
    0,
    CALLOUT_OPTIONS.findIndex((option) => option.value === type),
  );
  useEffect(() => {
    setTitle(storedTitle);
  }, [storedTitle]);
  const commitTitle = () => {
    const next = title.trim();
    setTitle(next);
    if (next !== storedTitle) updateAttributes({ title: next });
  };
  const cycleEmoji = () => {
    const current = CALLOUT_OPTIONS.findIndex((option) => option.emoji === emoji);
    const next =
      CALLOUT_OPTIONS[(current + 1 + CALLOUT_OPTIONS.length) % CALLOUT_OPTIONS.length];
    updateAttributes({ emoji: next.emoji });
    editor.commands.focus();
  };
  return (
    <NodeViewWrapper
      className={`callout-node callout-${type}`}
      data-type="callout"
    >
      <div className="callout-tools" contentEditable={false}>
        <button
          type="button"
          className="callout-emoji-button"
          onClick={cycleEmoji}
          title="切换图标"
        >
          {emoji}
        </button>
        <Select
          className="callout-type-select"
          size="small"
          variant="borderless"
          value={CALLOUT_OPTIONS[currentIndex].value}
          popupMatchSelectWidth={false}
          options={CALLOUT_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
          }))}
          onChange={(value) => {
            const next = CALLOUT_OPTIONS.find(
              (option) => option.value === value,
            );
            if (next) updateAttributes({ type: next.value, emoji: next.emoji });
            editor.commands.focus();
          }}
          aria-label="提示块类型"
        />
        <input
          className="callout-title-input"
          value={title}
          placeholder="标题（可选）"
          aria-label="提示块标题"
          onChange={(event) => setTitle(event.target.value)}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              commitTitle();
              event.currentTarget.blur();
              editor.commands.focus();
            }
          }}
        />
      </div>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  );
}

function normalizeHeadingForMatch(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

async function revealWikiHeading(heading: string) {
  const wanted = normalizeHeadingForMatch(heading);
  if (!wanted) return;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const root =
      document.querySelector<HTMLElement>(".document-view") ?? document.body;
    const target = Array.from(
      root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
    ).find(
      (element) =>
        normalizeHeadingForMatch(element.textContent ?? "") === wanted,
    );
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.add("wiki-heading-focus");
      window.setTimeout(() => target.classList.remove("wiki-heading-focus"), 1400);
      return;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
  }
}

export function WikiLinkNodeView({
  node,
  updateAttributes,
  selected,
}: NodeViewProps) {
  const target = String(node.attrs.target ?? "");
  const label = String(node.attrs.label ?? "");
  const targetId = String(node.attrs.targetId ?? "");
  const targetTitle = String(node.attrs.targetTitle ?? "");
  const embed = Boolean(node.attrs.embed);
  const documents = useAppStore((state) => state.documents);
  const currentDocId = useAppStore((state) => state.document?.id ?? null);
  const currentDocTitle = useAppStore((state) => state.document?.title ?? "");
  const openDocument = useAppStore((state) => state.openDocument);
  const showToast = useAppStore((state) => state.showToast);
  const { title: targetName, heading } = useMemo(
    () => splitWikiTarget(target),
    [target],
  );
  const resolved = useMemo(
    () =>
      resolveWikiDocument(
        documents,
        target,
        currentDocId,
        currentDocTitle,
        targetId,
      ),
    [currentDocId, currentDocTitle, documents, target, targetId],
  );

  useEffect(() => {
    const nextId = resolved?.id ?? "";
    const nextTitle = resolved?.title ?? "";
    if (nextId !== targetId || nextTitle !== targetTitle) {
      updateAttributes({ targetId: nextId, targetTitle: nextTitle });
    }
  }, [resolved?.id, resolved?.title, targetId, targetTitle, updateAttributes]);

  const displayText =
    label ||
    (heading && !targetName
      ? heading
      : resolved?.title || targetTitle || targetName || target || "未命名文档");
  const headingSuffix =
    heading && (label || Boolean(targetName)) ? heading : "";
  const missing = !resolved;

  const openTarget = async (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!resolved) {
      showToast(`未找到文档「${targetName || target}」`, "error");
      return;
    }
    await openDocument(resolved.id);
    if (heading) await revealWikiHeading(heading);
  };

  return (
    <NodeViewWrapper
      as="span"
      className={cn(
        "wiki-link-node",
        embed && "is-embed",
        missing && "is-missing",
        selected && "is-selected",
      )}
      contentEditable={false}
      data-type="wiki-link"
      data-doc-id={resolved?.id ?? ""}
      data-doc-title={resolved?.title ?? ""}
      data-target={target}
      data-label={label}
      title={
        missing
          ? `未找到文档：${targetName || target}`
          : embed
            ? "嵌入的文档引用"
            : "打开文档"
      }
      onMouseDown={(event: ReactMouseEvent) => event.preventDefault()}
      onClick={(event: ReactMouseEvent) => void openTarget(event)}
    >
      {embed ? (
        <BookOpen size={12} aria-hidden="true" />
      ) : (
        <Link2 size={12} aria-hidden="true" />
      )}
      <span>{displayText}</span>
      {headingSuffix && (
        <span className="wiki-link-heading">#{headingSuffix}</span>
      )}
    </NodeViewWrapper>
  );
}

export function WikiEmbedNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const target = String(node.attrs.target ?? "");
  const label = String(node.attrs.label ?? "");
  const targetId = String(node.attrs.targetId ?? "");
  const targetTitle = String(node.attrs.targetTitle ?? "");
  const kind = node.attrs.kind === "image" ? "image" : "doc";
  const src = String(node.attrs.src ?? "") || (kind === "image" ? target : "");
  const width = Number(node.attrs.width) || 0;
  const height = Number(node.attrs.height) || 0;
  const documents = useAppStore((state) => state.documents);
  const currentDocId = useAppStore((state) => state.document?.id ?? null);
  const currentDocTitle = useAppStore((state) => state.document?.title ?? "");
  const openDocument = useAppStore((state) => state.openDocument);
  const showToast = useAppStore((state) => state.showToast);
  const { title: targetName, heading } = useMemo(
    () => splitWikiTarget(target),
    [target],
  );
  const resolved = useMemo(
    () =>
      kind === "doc"
        ? resolveWikiDocument(
            documents,
            target,
            currentDocId,
            currentDocTitle,
            targetId,
          )
        : null,
    [currentDocId, currentDocTitle, documents, kind, target, targetId],
  );
  const [preview, setPreview] = useState({
    loading: kind === "doc",
    html: "",
    missingHeading: false,
    error: "",
  });

  useEffect(() => {
    if (kind !== "doc") return;
    const nextId = resolved?.id ?? "";
    const nextTitle = resolved?.title ?? "";
    if (nextId !== targetId || nextTitle !== targetTitle) {
      updateAttributes({ targetId: nextId, targetTitle: nextTitle });
    }
  }, [kind, resolved?.id, resolved?.title, targetId, targetTitle, updateAttributes]);

  useEffect(() => {
    if (kind !== "doc" || !resolved?.id) {
      setPreview({
        loading: false,
        html: "",
        missingHeading: false,
        error: resolved ? "" : "未找到要嵌入的文档",
      });
      return;
    }
    let cancelled = false;
    setPreview({
      loading: true,
      html: "",
      missingHeading: false,
      error: "",
    });
    api
      .getDocument(resolved.id)
      .then((doc) => {
        if (cancelled) return;
        const fullHtml =
          doc.contentHtml?.trim() ||
          (doc.contentMarkdown?.trim()
            ? markdownToHtml(doc.contentMarkdown)
            : "");
        let html = fullHtml;
        let missingHeading = false;
        if (heading) {
          const section = extractHtmlSection(fullHtml, heading);
          if (section) {
            html = section;
          } else {
            html = "";
            missingHeading = true;
          }
        }
        setPreview({
          loading: false,
          html: html ? sanitizeEditorHtml(html) : "",
          missingHeading,
          error: "",
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setPreview({
          loading: false,
          html: "",
          missingHeading: false,
          error: reason instanceof Error ? reason.message : "读取文档失败",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [heading, kind, resolved?.id]);

  const openTarget = async () => {
    if (!resolved) {
      showToast(`未找到文档「${targetName || target}」`, "error");
      return;
    }
    await openDocument(resolved.id);
    if (heading) await revealWikiHeading(heading);
  };

  if (kind === "image") {
    return (
      <NodeViewWrapper
        className={cn("wiki-embed-node", "is-image", selected && "is-selected")}
        contentEditable={false}
        data-type="wiki-embed"
        data-target={target}
        data-label={label}
        data-kind="image"
        data-src={src}
      >
        {src ? (
          <img
            src={src}
            alt=""
            width={width > 0 ? width : undefined}
            height={height > 0 ? height : undefined}
            style={{
              width: width > 0 ? `${width}px` : undefined,
              height: height > 0 ? `${height}px` : undefined,
              maxWidth: "100%",
            }}
          />
        ) : (
          <div className="wiki-embed-empty">图片地址为空</div>
        )}
        <button
          type="button"
          className="wiki-embed-remove"
          onClick={() => deleteNode?.()}
          title="移除图片嵌入"
          aria-label="移除图片嵌入"
        >
          <Trash2 size={13} />
        </button>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className={cn(
        "wiki-embed-node",
        "is-doc",
        !resolved && "is-missing",
        selected && "is-selected",
      )}
      contentEditable={false}
      data-type="wiki-embed"
      data-doc-id={resolved?.id ?? ""}
      data-doc-title={resolved?.title ?? ""}
      data-target={target}
      data-label={label}
      data-kind="doc"
    >
      <div className="wiki-embed-head">
        <span className="wiki-embed-label">
          <BookOpen size={13} />
          嵌入文档
          {label ? ` · ${label}` : ""}
        </span>
        <div className="wiki-embed-actions">
          <button
            type="button"
            onClick={() => void openTarget()}
            disabled={!resolved}
          >
            <ArrowUpRight size={13} />
            打开
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => deleteNode?.()}
            title="移除文档嵌入"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <button
        type="button"
        className="wiki-embed-title"
        onClick={() => void openTarget()}
        disabled={!resolved}
      >
        <FileText size={17} />
        <strong>
          {resolved?.title ||
            targetTitle ||
            targetName ||
            target ||
            (target.startsWith("#") ? currentDocTitle : "") ||
            "未命名文档"}
        </strong>
        {heading && <span>#{heading}</span>}
      </button>
      <div className="wiki-embed-preview">
        {preview.loading && (
          <div className="wiki-embed-state">
            <LoaderCircle size={16} className="spin" />
            正在读取嵌入内容…
          </div>
        )}
        {!preview.loading && preview.missingHeading && (
          <div className="wiki-embed-state">
            <Hash size={15} />
            未找到标题「{heading}」
          </div>
        )}
        {!preview.loading && preview.error && (
          <div className="wiki-embed-state is-error">{preview.error}</div>
        )}
        {!preview.loading && !preview.error && preview.html && (
          <div
            className="wiki-embed-content"
            dangerouslySetInnerHTML={{ __html: preview.html }}
          />
        )}
        {!preview.loading &&
          !preview.missingHeading &&
          !preview.error &&
          !preview.html &&
          resolved && <div className="wiki-embed-state">这篇文档暂无内容</div>}
      </div>
    </NodeViewWrapper>
  );
}

function findFootnoteDefinition(footnoteId: string) {
  const roots: ParentNode[] = [];
  const editorRoot = document.querySelector<HTMLElement>(".tiptap-editor");
  if (editorRoot) roots.push(editorRoot);
  roots.push(document);
  for (const root of roots) {
    const definitions = Array.from(
      root.querySelectorAll<HTMLElement>('[data-type="footnote-def"]'),
    );
    const match = definitions.find((element) => {
      const raw = element.getAttribute("data-footnote-id") ?? "";
      try {
        return decodeURIComponent(raw) === footnoteId;
      } catch {
        return raw === footnoteId;
      }
    });
    if (match) return match;
  }
  return null;
}

export function FootnoteRefNodeView({
  node,
  selected,
}: NodeViewProps) {
  const footnoteId = String(node.attrs.footnoteId ?? "");
  const jumpToDefinition = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const definition = findFootnoteDefinition(footnoteId);
    if (!definition) return;
    definition.scrollIntoView({ behavior: "smooth", block: "center" });
    definition.classList.add("footnote-highlight");
    window.setTimeout(
      () => definition.classList.remove("footnote-highlight"),
      1400,
    );
  };
  return (
    <NodeViewWrapper
      as="span"
      className={cn("footnote-ref-node", selected && "is-selected")}
      contentEditable={false}
      data-type="footnote-ref"
      data-footnote-id={footnoteId}
      role="link"
      tabIndex={0}
      title={`查看脚注 ${footnoteId}`}
      onMouseDown={(event: ReactMouseEvent) => event.preventDefault()}
      onClick={jumpToDefinition}
    >
      [{footnoteId}]
    </NodeViewWrapper>
  );
}

export function FootnoteDefNodeView({
  node,
  deleteNode,
  selected,
}: NodeViewProps) {
  const footnoteId = String(node.attrs.footnoteId ?? "");
  return (
    <NodeViewWrapper
      className={cn("footnote-def-node", selected && "is-selected")}
      data-type="footnote-def"
      data-footnote-id={footnoteId}
    >
      <div className="footnote-def-head" contentEditable={false}>
        <span className="footnote-def-label">脚注 [^{footnoteId}]</span>
        <button
          type="button"
          className="footnote-def-remove"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => deleteNode?.()}
          title="移除脚注"
          aria-label="移除脚注"
        >
          <Trash2 size={13} />
        </button>
      </div>
      <NodeViewContent className="footnote-def-content" />
    </NodeViewWrapper>
  );
}

type ResizeCorner = "nw" | "ne" | "sw" | "se";

interface ImageResizeDrag {
  startX: number;
  startY: number;
  startWidth: number;
  startHeight: number;
  currentWidth: number;
  currentHeight: number;
  corner: ResizeCorner;
}

function clampImageDimension(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function ImageNodeView({
  node,
  updateAttributes,
  selected,
  editor,
  getPos,
}: NodeViewProps) {
  const src = String(node.attrs.src ?? "");
  const alt = String(node.attrs.alt ?? "");
  const title = String(node.attrs.title ?? "");
  const align =
    node.attrs.textAlign === "center" || node.attrs.textAlign === "right"
      ? String(node.attrs.textAlign)
      : "left";
  const storedWidth = Number(node.attrs.width) || 0;
  const storedHeight = Number(node.attrs.height) || 0;
  const [preview, setPreview] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<ImageResizeDrag | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      event.preventDefault();
      const horizontal =
        (event.clientX - drag.startX) *
        (drag.corner === "nw" || drag.corner === "sw" ? -1 : 1);
      const vertical =
        (event.clientY - drag.startY) *
        (drag.corner === "nw" || drag.corner === "ne" ? -1 : 1);
      let nextWidth = drag.startWidth + horizontal;
      let nextHeight = drag.startHeight + vertical;
      if (!event.shiftKey) {
        const ratio = drag.startWidth / Math.max(1, drag.startHeight);
        const relativeX = Math.abs(horizontal) / Math.max(1, drag.startWidth);
        const relativeY = Math.abs(vertical) / Math.max(1, drag.startHeight);
        if (relativeX >= relativeY) {
          nextHeight = nextWidth / Math.max(0.01, ratio);
        } else {
          nextWidth = nextHeight * ratio;
        }
      }
      nextWidth = clampImageDimension(nextWidth, 48, 2400);
      nextHeight = clampImageDimension(nextHeight, 36, 2400);
      drag.currentWidth = nextWidth;
      drag.currentHeight = nextHeight;
      setPreview({ width: nextWidth, height: nextHeight });
    };
    const finish = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setResizing(false);
      setPreview(null);
      const width = Math.round(drag.currentWidth);
      const height = Math.round(drag.currentHeight);
      if (
        width !== Math.round(drag.startWidth) ||
        height !== Math.round(drag.startHeight)
      ) {
        updateAttributes({ width, height });
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [updateAttributes]);

  const selectSelf = () => {
    const pos = getPos();
    if (typeof pos === "number") {
      editor.chain().focus().setNodeSelection(pos).run();
    }
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    corner: ResizeCorner,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    selectSelf();
    const startWidth =
      rect.width || (storedWidth > 0 ? storedWidth : 360);
    const startHeight =
      rect.height ||
      (storedHeight > 0
        ? storedHeight
        : storedWidth > 0
          ? storedWidth * 0.62
          : 220);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth,
      startHeight,
      currentWidth: startWidth,
      currentHeight: startHeight,
      corner,
    };
    setResizing(true);
    setPreview({ width: startWidth, height: startHeight });
  };

  const displayWidth = preview?.width ?? (storedWidth > 0 ? storedWidth : null);
  const displayHeight =
    preview?.height ?? (storedHeight > 0 ? storedHeight : null);
  const fixedHeight = resizing || (storedWidth > 0 && storedHeight > 0);

  return (
    <NodeViewWrapper
      as="figure"
      className={cn(
        "image-node",
        selected && "is-selected",
        resizing && "is-resizing",
      )}
      contentEditable={false}
      data-type="image"
      data-align={align}
      style={{ textAlign: align }}
    >
      <div
        ref={frameRef}
        className="image-node-frame"
        onMouseDown={(event: ReactMouseEvent) => {
          if (event.button !== 0) return;
          if (
            event.target instanceof Element &&
            event.target.closest(".image-resize-handle")
          ) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          selectSelf();
        }}
        style={{
          width: displayWidth ? `${displayWidth}px` : undefined,
        }}
      >
        <img
          src={src}
          alt={alt}
          title={title || undefined}
          draggable={false}
          style={{
            height:
              displayHeight && fixedHeight ? `${displayHeight}px` : "auto",
          }}
        />
        {selected &&
          (["nw", "ne", "sw", "se"] as ResizeCorner[]).map((corner) => (
            <button
              key={corner}
              type="button"
              className={cn("image-resize-handle", `is-${corner}`)}
              aria-label="拖动调整图片大小"
              title="拖动调整大小，按住 Shift 可自由比例"
              onPointerDown={(event) => startResize(event, corner)}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            />
          ))}
        <span className="image-node-size-label" aria-hidden="true">
          {Math.round(displayWidth ?? 0)} × {Math.round(displayHeight ?? 0)}
        </span>
      </div>
    </NodeViewWrapper>
  );
}

export function EmojiRowNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const emojis = useMemo(
    () => parseBlockEmojis(node.attrs.emojis),
    [node.attrs.emojis],
  );
  const [open, setOpen] = useState(false);
  const theme = useResolvedTheme();
  const showToast = useAppStore((state) => state.showToast);

  const applyEmojis = (next: string[]) => {
    if (!next.length) {
      deleteNode?.();
      return;
    }
    updateAttributes({ emojis: JSON.stringify(next) });
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    const result = addBlockEmoji(emojis, emojiData.emoji);
    if (result.limited) {
      showToast(`每行最多添加 ${MAX_BLOCK_EMOJIS} 个表情`, "default");
      return;
    }
    if (result.duplicate) {
      showToast("这个表情已经添加过了", "default");
      return;
    }
    if (result.changed) applyEmojis(result.emojis);
  };

  return (
    <NodeViewWrapper
      className={cn(
        "block-emoji-row",
        selected && "is-selected",
        !emojis.length && "is-empty",
      )}
      contentEditable={false}
      data-type="emoji-row"
      data-emojis={JSON.stringify(emojis)}
    >
      <div className="block-emoji-row-inner">
        {emojis.map((emoji) => (
          <span className="block-emoji-chip" key={emoji}>
            <span>{emoji}</span>
            <button
              type="button"
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                applyEmojis(emojis.filter((item) => item !== emoji));
              }}
              aria-label={`移除表情 ${emoji}`}
              title="移除"
            >
              <X size={10} />
            </button>
          </span>
        ))}
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="click"
          placement="bottomLeft"
          arrow={false}
          rootClassName="block-emoji-popover-root"
          content={
            <div
              className="block-emoji-picker-panel"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <EmojiPickerReact
                className="maque-emoji-picker"
                emojiData={zhEmojiData}
                colorScheme={theme}
                emojiStyle={EmojiStyle.NATIVE}
                width={320}
                height={350}
                previewConfig={{ showPreview: false }}
                lazyLoadEmojis={false}
                labels={{
                  searchPlaceholder: "搜索表情，例如：开心、点赞",
                  searchLabel: "搜索表情",
                  categoryNavigation: "表情分类",
                }}
                onEmojiClick={handleEmojiClick}
              />
            </div>
          }
        >
          <button
            type="button"
            className="block-emoji-add"
            onMouseDown={(event) => event.stopPropagation()}
            title="添加表情"
          >
            <Smile size={14} />
            <span>{emojis.length ? "添加" : "添加表情"}</span>
          </button>
        </Popover>
        {!emojis.length && (
          <span className="block-emoji-empty-hint">为上方内容添加表情</span>
        )}
        <button
          type="button"
          className="block-emoji-row-remove"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            deleteNode?.();
          }}
          title="移除表情行"
          aria-label="移除表情行"
        >
          <X size={12} />
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function sanitizeDrawingSvg(svg: string) {
  if (!svg.trim()) return "";
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ["foreignObject", "style"],
  });
}

export function DrawingNodeView({
  node,
  getPos,
  updateAttributes,
}: NodeViewProps) {
  const scene = String(node.attrs.scene ?? "");
  const svg = String(node.attrs.svg ?? "");
  const kind = node.attrs.kind === "mindmap" ? "mindmap" : "board";
  const title = String(node.attrs.title ?? "") || "未命名画布";
  const label = "画布";
  const theme = useResolvedTheme();
  const safeSvg = useMemo(() => sanitizeDrawingSvg(svg), [svg]);
  const [exporting, setExporting] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const allowNativeDragRef = useRef(false);
  const getCanvasResultRef = useRef<(() => DrawingCanvasResult) | null>(null);
  const latestResultRef = useRef<DrawingCanvasResult>({
    kind,
    scene,
    svg,
    title,
  });
  latestResultRef.current = { kind, scene, svg, title };

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const host = wrapper?.parentElement;
    if (!wrapper || !host) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      allowNativeDragRef.current = Boolean(
        target?.closest("[data-drag-handle]"),
      );
    };
    const handleDragStart = (event: DragEvent) => {
      if (allowNativeDragRef.current) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const handleDragEnd = () => {
      allowNativeDragRef.current = false;
    };
    host.addEventListener("pointerdown", handlePointerDown, true);
    host.addEventListener("dragstart", handleDragStart);
    host.addEventListener("dragend", handleDragEnd);
    return () => {
      host.removeEventListener("pointerdown", handlePointerDown, true);
      host.removeEventListener("dragstart", handleDragStart);
      host.removeEventListener("dragend", handleDragEnd);
    };
  }, []);

  const applyResult = useCallback(
    (result: DrawingCanvasResult) => {
      latestResultRef.current = result;
      updateAttributes({
        kind: result.kind,
        scene: result.scene,
        svg: result.svg,
        title: result.title,
      });
    },
    [updateAttributes],
  );

  const handleChange = useCallback(
    (result: DrawingCanvasResult) => {
      applyResult(result);
    },
    [applyResult],
  );

  const openEditor = () => {
    const latest = getCanvasResultRef.current?.() ?? latestResultRef.current;
    applyResult(latest);
    const pos = getPos();
    requestDrawingEditor({
      mode: "edit",
      pos: typeof pos === "number" ? pos : undefined,
      kind: latest.kind,
      scene: latest.scene,
      svg: latest.svg,
      title: latest.title,
    });
  };
  const exportSvg = async () => {
    const latest = getCanvasResultRef.current?.() ?? latestResultRef.current;
    const exportable = sanitizeDrawingSvg(latest.svg || safeSvg);
    if (!exportable || exporting) return;
    setExporting(true);
    try {
      const filename = `${latest.title.replace(/[\\/:*?"<>|]/g, "_").trim() || label}.svg`;
      const saved = await saveTextFile(
        filename,
        exportable,
        "image/svg+xml;charset=utf-8",
      );
      if (saved) {
        useAppStore.getState().showToast("已导出 SVG", "success");
      }
    } catch (error) {
      useAppStore
        .getState()
        .showToast(
          `导出失败：${error instanceof Error ? error.message : "未知错误"}`,
          "error",
        );
    } finally {
      setExporting(false);
    }
  };
  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className="drawing-node is-inline"
      contentEditable={false}
    >
      <div className="drawing-node-chrome">
        <span
          className="drawing-node-grip"
          data-drag-handle
          aria-hidden="true"
        >
          <GripVertical size={16} />
        </span>
        <div className="drawing-node-actions">
          <button
            type="button"
            className="drawing-node-action"
            onClick={() => void exportSvg()}
            disabled={exporting}
            title={
              exporting
                ? "正在导出…"
                : "导出 SVG"
            }
          >
            <Download size={14} />
          </button>
          <button
            type="button"
            className="drawing-node-action"
            onClick={openEditor}
            title={`全屏编辑${label}`}
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>
      <div className="drawing-inline-surface">
        <Suspense
          fallback={
            <div className="drawing-inline-fallback">
              <LoaderCircle size={18} className="spin" />
              正在加载画布…
            </div>
          }
        >
          <InlineDrawingCanvas
            variant="inline"
            scene={scene}
            svg={svg}
            title={title}
            kind={kind}
            theme={theme}
            onCancel={() => undefined}
            onSave={applyResult}
            onChange={handleChange}
            resultGetterRef={getCanvasResultRef}
          />
        </Suspense>
      </div>
    </NodeViewWrapper>
  );
}

export function DiagramNodeView({ node, updateAttributes, editor }: NodeViewProps) {
  const code = String(node.attrs.code ?? "");
  const firstLine = code.trim().split(/\r?\n/, 1)[0]?.toLowerCase() ?? "";
  const diagramTitle =
    firstLine.startsWith("flowchart") || firstLine.startsWith("graph")
      ? "流程图"
      : firstLine.startsWith("sequencediagram")
        ? "时序图"
      : firstLine.startsWith("classdiagram") ||
          firstLine.startsWith("statediagram") ||
          firstLine.startsWith("usecase")
        ? "UML 图"
        : firstLine.startsWith("gantt")
          ? "甘特图"
        : "文本绘图";
  const palette = useActiveThemePalette();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setDraft(code);
  }, [code]);

  useEffect(() => {
    if (editing) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    renderMermaidSvg(code)
      .then((rendered) => {
        if (cancelled) return;
        setSvg(rendered);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setSvg("");
        setError(reason instanceof Error ? reason.message : "图表渲染失败");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, palette, editing]);

  const commit = () => {
    const next = draft.trim();
    if (next !== code.trim()) {
      updateAttributes({ code: next, svg: "" });
    }
    setEditing(false);
  };
  const cancel = () => {
    setDraft(code);
    setEditing(false);
    editor.commands.focus();
  };

  return (
    <NodeViewWrapper
      className="diagram-node"
      contentEditable={false}
      data-type="diagram-block"
    >
      <div className="media-node-toolbar">
        <span className="media-node-title">{diagramTitle}</span>
        {!editing && (
          <button
            type="button"
            className="media-node-action"
            onClick={() => setEditing(true)}
          >
            <Pencil size={14} />
            编辑代码
          </button>
        )}
      </div>
      {editing ? (
        <div className="diagram-editor">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            spellCheck={false}
            autoFocus
            onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Escape") {
                event.preventDefault();
                cancel();
              } else if (
                event.key === "Enter" &&
                (event.ctrlKey || event.metaKey)
              ) {
                event.preventDefault();
                commit();
              }
            }}
            placeholder="输入 Mermaid 代码"
          />
          <div className="diagram-editor-actions">
            <span>Ctrl + Enter 应用</span>
            <div>
              <button type="button" className="button small" onClick={cancel}>
                <X size={14} />
                取消
              </button>
              <button
                type="button"
                className="button small primary"
                onClick={commit}
              >
                <Check size={14} />
                应用
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="diagram-preview">
          {loading && (
            <div className="diagram-state">
              <LoaderCircle size={18} className="spin" />
              正在渲染图表…
            </div>
          )}
          {!loading && error && (
            <div className="diagram-error">
              <strong>Mermaid 语法错误</strong>
              <span>{error}</span>
              <button
                type="button"
                className="button small"
                onClick={() => setEditing(true)}
              >
                <Pencil size={14} />
                修改代码
              </button>
            </div>
          )}
          {!loading && !error && svg && (
            <div
              className="diagram-svg"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          )}
          {!loading && !error && !svg && (
            <button
              type="button"
              className="diagram-empty"
              onClick={() => setEditing(true)}
            >
              输入 Mermaid 代码生成图表
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

function renderLatexHtml(latex: string, displayMode: boolean) {
  const value = latex.trim();
  if (!value) return "";
  try {
    return katex.renderToString(value, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      output: "htmlAndMathml",
    });
  } catch {
    return "";
  }
}

function MathEditor({
  node,
  updateAttributes,
  editor,
  getPos,
  displayMode,
}: NodeViewProps & { displayMode: boolean }) {
  const latex = String(node.attrs.latex ?? "");
  const rawAlign = String(node.attrs.textAlign ?? "left");
  const align: "left" | "center" | "right" | "justify" =
    rawAlign === "center" ||
    rawAlign === "right" ||
    rawAlign === "justify"
      ? rawAlign
      : "left";
  const [editing, setEditing] = useState(() => !latex.trim());
  const [draft, setDraft] = useState(latex);
  const [placement, setPlacement] = useState<"above" | "below">("below");
  const [popoverPosition, setPopoverPosition] = useState<{
    left: number;
    top: number;
    width: number;
  }>({ left: 12, top: 0, width: 560 });
  const composingRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const nodeSizeRef = useRef(node.nodeSize);
  nodeSizeRef.current = node.nodeSize;
  const previewHtml = useMemo(
    () => renderLatexHtml(draft, displayMode),
    [displayMode, draft],
  );
  const committedHtml = useMemo(
    () => renderLatexHtml(latex, displayMode),
    [displayMode, latex],
  );

  useEffect(() => {
    if (editing) return;
    setDraft(latex);
  }, [editing, latex]);

  const removeNode = useCallback(() => {
    const pos = getPos();
    if (typeof pos !== "number") {
      editor.commands.focus();
      return;
    }
    editor
      .chain()
      .focus()
      .deleteRange({ from: pos, to: pos + nodeSizeRef.current })
      .run();
  }, [editor, getPos]);

  const finishEditing = useCallback(() => {
    const pos = getPos();
    if (typeof pos !== "number") {
      editor.commands.focus();
      return;
    }
    editor.chain().focus().setNodeSelection(pos).run();
  }, [editor, getPos]);

  const commit = useCallback(() => {
    const next = draft.trim();
    setEditing(false);
    if (!next) {
      removeNode();
      return;
    }
    if (next !== latex.trim()) {
      updateAttributes({ latex: next });
    }
    window.setTimeout(finishEditing, 0);
  }, [draft, finishEditing, latex, removeNode, updateAttributes]);

  const cancel = useCallback(() => {
    setDraft(latex);
    setEditing(false);
    if (!latex.trim()) {
      removeNode();
      return;
    }
    window.setTimeout(finishEditing, 0);
  }, [finishEditing, latex, removeNode]);

  const commitRef = useRef(commit);
  commitRef.current = commit;

  useLayoutEffect(() => {
    if (!editing) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const focusTextarea = (select: boolean) => {
      if (!textarea.isConnected) return;
      const active = document.activeElement;
      const focusIsStillOurs =
        !active ||
        active === document.body ||
        active === editor.view.dom ||
        popoverRef.current?.contains(active) ||
        wrapperRef.current?.contains(active);
      if (!select && !focusIsStillOurs) return;
      textarea.focus({ preventScroll: true });
      if (select) textarea.select();
    };
    focusTextarea(true);
    const immediate = window.setTimeout(() => focusTextarea(true), 0);
    const settle = window.setTimeout(() => focusTextarea(false), 90);
    return () => {
      window.clearTimeout(immediate);
      window.clearTimeout(settle);
    };
  }, [editing, editor]);

  useEffect(() => {
    if (!editing) return;
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (popoverRef.current?.contains(target)) return;
      if (wrapperRef.current?.contains(target)) return;
      commitRef.current();
    };
    window.addEventListener("pointerdown", handleOutsidePointer, true);
    return () =>
      window.removeEventListener("pointerdown", handleOutsidePointer, true);
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    const measure = () => {
      const wrapper = wrapperRef.current;
      const popover = popoverRef.current;
      if (!wrapper || !popover) return;
      const rect = wrapper.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const width = Math.min(560, window.innerWidth - margin * 2);
      const height = Math.min(
        popover.offsetHeight || 238,
        window.innerHeight - margin * 2,
      );
      const left = Math.min(
        Math.max(margin, rect.left + rect.width / 2 - width / 2),
        Math.max(margin, window.innerWidth - width - margin),
      );
      const belowTop = rect.bottom + gap;
      const aboveTop = rect.top - height - gap;
      const fitsBelow = belowTop + height <= window.innerHeight - margin;
      const fitsAbove = aboveTop >= margin;
      let nextPlacement: "above" | "below" = "below";
      let top = belowTop;
      if (!fitsBelow) {
        if (fitsAbove) {
          nextPlacement = "above";
          top = aboveTop;
        } else if (rect.top > window.innerHeight / 2) {
          nextPlacement = "above";
          top = Math.max(margin, aboveTop);
        } else {
          top = Math.min(
            belowTop,
            Math.max(margin, window.innerHeight - height - margin),
          );
        }
      }
      setPlacement(nextPlacement);
      setPopoverPosition((current) =>
        Math.abs(current.left - left) < 0.5 &&
        Math.abs(current.top - top) < 0.5 &&
        Math.abs(current.width - width) < 0.5
          ? current
          : { left, top, width },
      );
    };
    measure();
    const frame = window.requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    if (popoverRef.current) observer.observe(popoverRef.current);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [draft, editing, previewHtml]);

  return (
    <NodeViewWrapper
      as={displayMode ? "div" : "span"}
      ref={wrapperRef as never}
      className={cn(
        "math-node",
        "math-unified-node",
        displayMode ? "math-block-node" : "math-inline-node",
        editing && "editing",
      )}
      contentEditable={false}
      title={editing ? undefined : "点击编辑公式"}
      data-align={displayMode ? align : undefined}
      style={displayMode ? { textAlign: align } : undefined}
      onClick={() => {
        if (!editing) setEditing(true);
      }}
    >
      <span
        className="math-rendered"
        dangerouslySetInnerHTML={{ __html: committedHtml }}
      />
      {editing && (
        <div
          ref={popoverRef}
          className={cn(
            "math-editor-popover",
            placement === "below" ? "is-below" : "is-above",
          )}
          style={{
            left: `${popoverPosition.left}px`,
            top: `${popoverPosition.top}px`,
            width: `${popoverPosition.width}px`,
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="math-editor-box">
            <textarea
              ref={textareaRef}
              className="math-editor-input"
              value={draft}
              rows={3}
              spellCheck={false}
              placeholder="输入 LaTeX 公式"
              onChange={(event) => setDraft(event.target.value)}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                composingRef.current = false;
                setDraft(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229 ||
                  composingRef.current
                ) {
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancel();
                } else if (
                  event.key === "Enter" &&
                  (event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  commit();
                }
              }}
            />
            <div className="math-editor-footer">
              <span className="math-editor-hint">
                <CircleHelp size={14} />
                支持常用 LaTeX 语法
              </span>
              <button
                type="button"
                className="math-editor-confirm"
                onMouseDown={(event) => event.preventDefault()}
                onClick={commit}
              >
                确定 (Ctrl + Enter)
              </button>
            </div>
          </div>
          <div
            className="math-editor-preview"
            style={displayMode ? { textAlign: align } : undefined}
          >
            {draft.trim() ? (
              <span
                className="math-rendered"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <span className="math-editor-placeholder">
                输入 LaTeX 后在此实时预览
              </span>
            )}
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export function MathNodeView(props: NodeViewProps) {
  return <MathEditor {...props} displayMode />;
}

export function MathBlockNodeView(props: NodeViewProps) {
  return <MathEditor {...props} displayMode />;
}

export function MathInlineNodeView(props: NodeViewProps) {
  return <MathEditor {...props} displayMode={false} />;
}

export function EmbedNodeView({ node, updateAttributes, getPos }: NodeViewProps) {
  const url = String(node.attrs.url ?? "");
  const title = String(node.attrs.title ?? "") || getEmbedDomain(url);
  const requestedKind = node.attrs.kind === "bookmark" ? "bookmark" : "embed";
  const iframeSrc = String(node.attrs.iframeSrc ?? "");
  const provider = String(node.attrs.provider ?? "web");
  const renderMode = (() => {
    const stored = String(node.attrs.renderMode ?? "");
    if (stored) return stored;
    if (provider === "audio") return "audio";
    if (provider === "video") return "video";
    if (provider === "pdf") return "pdf";
    return "iframe";
  })();
  const isAudio = renderMode === "audio" && isSafeHttpUrl(url);
  const isVideo = renderMode === "video" && isSafeHttpUrl(url);
  const isPdf = renderMode === "pdf" && isSafeHttpUrl(iframeSrc || url);
  const isMusic =
    provider === "netease" ||
    provider === "spotify" ||
    provider === "soundcloud";
  const isVideoProvider =
    renderMode === "video" ||
    provider === "youtube" ||
    provider === "vimeo" ||
    provider === "loom" ||
    provider === "bilibili";
  const canShow =
    requestedKind === "embed" &&
    (isAudio || isVideo || isPdf || isSafeHttpUrl(iframeSrc));
  const [showFrame, setShowFrame] = useState(canShow);

  useEffect(() => {
    setShowFrame(canShow);
  }, [canShow]);

  const toggleMode = () => {
    const resolution = resolveEmbed(url, showFrame ? "bookmark" : "embed");
    updateAttributes({
      provider: resolution.provider,
      kind: resolution.kind,
      iframeSrc: resolution.iframeSrc,
      renderMode: resolution.renderMode,
      title: title || resolution.label,
    });
    setShowFrame(
      resolution.kind === "embed" &&
        (resolution.renderMode === "audio" ||
          resolution.renderMode === "video" ||
          resolution.renderMode === "pdf"
          ? isSafeHttpUrl(url) || isSafeHttpUrl(resolution.iframeSrc)
          : isSafeHttpUrl(resolution.iframeSrc)),
    );
  };

  const editEmbed = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    requestEmbedEditor({
      pos,
      url,
      title,
      provider,
      kind: requestedKind,
      iframeSrc,
      renderMode,
    });
  };

  const open = () => {
    if (isSafeHttpUrl(url)) void openExternalUrl(url);
  };

  return (
    <NodeViewWrapper
      className={cn("embed-node", showFrame ? "is-embed" : "is-bookmark")}
      contentEditable={false}
      data-type="embed"
    >
      <div className="media-node-toolbar">
        <span className="media-node-title">
          {renderMode === "audio" || isMusic ? (
            <Music2 size={14} />
          ) : isVideoProvider ? (
            <Film size={14} />
          ) : isPdf ? (
            <FileText size={14} />
          ) : (
            <Globe2 size={14} />
          )}
          {title}
        </span>
        <div className="media-node-actions">
          <button type="button" className="media-node-action" onClick={toggleMode}>
            {showFrame ? <RefreshCw size={14} /> : <Play size={14} />}
            {showFrame ? "转为书签" : "网页嵌入"}
          </button>
          <button type="button" className="media-node-action" onClick={editEmbed}>
            <Pencil size={14} />
            编辑
          </button>
          <button type="button" className="media-node-action" onClick={open}>
            <ExternalLink size={14} />
            打开
          </button>
        </div>
      </div>
      {showFrame ? (
        isAudio ? (
          <div className="embed-media-wrap is-audio">
            <Music2 size={16} />
            <audio controls preload="metadata" src={url} />
          </div>
        ) : isVideo ? (
          <div className="embed-media-wrap is-video">
            <video controls preload="metadata" playsInline src={url} />
          </div>
        ) : (
          <div
            className={cn(
              "embed-frame-wrap",
              isPdf && "is-pdf",
              isMusic && "is-music",
              provider === "netease" && "is-compact",
            )}
          >
            <iframe
              src={isPdf ? iframeSrc || url : iframeSrc}
              title={title}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox={
                isPdf
                  ? undefined
                  : "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox allow-downloads allow-forms"
              }
            />
          </div>
        )
      ) : (
        <button type="button" className="bookmark-card" onClick={open}>
          <span className="bookmark-domain-icon">
            {getEmbedDomain(url).slice(0, 1).toUpperCase() || "W"}
          </span>
          <span className="bookmark-text">
            <strong>{title}</strong>
            <small>{getEmbedDomain(url)}</small>
            <span>{url}</span>
          </span>
          <ExternalLink size={16} />
        </button>
      )}
    </NodeViewWrapper>
  );
}

export function MemoNodeView({ node, deleteNode }: NodeViewProps) {
  const memoId = String(node.attrs.memoId ?? "");
  const memo = useAppStore(
    (state) => state.memos.find((item) => item.id === memoId) ?? null,
  );
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const snapshotTitle = String(node.attrs.title ?? "").trim();
  const snapshotExcerpt = String(node.attrs.excerpt ?? "").trim();
  const snapshotUpdatedAt = Number(node.attrs.updatedAt ?? 0);
  const title = memo ? getMemoTitle(memo) : snapshotTitle || "小记引用";
  const content = memo ? markdownToPlainText(memo.content) : snapshotExcerpt;
  const updatedAt = memo ? memo.updatedAt : snapshotUpdatedAt;
  const openMemo = () => {
    if (!memo) return;
    setSelectedMemo(memo.id);
    setNavigation({ type: "memos" });
  };

  return (
    <NodeViewWrapper
      className={cn("memo-reference-node", !memo && "is-missing")}
      contentEditable={false}
      data-type="memo-block"
    >
      <span className="memo-reference-accent" />
      <span className="memo-reference-icon">
        <StickyNote size={18} />
      </span>
      <div className="memo-reference-copy">
        <div className="memo-reference-label">
          <span>小记</span>
          {memo?.isPinned && <Pin size={11} />}
        </div>
        <strong>{title}</strong>
        <p>
          {content
            ? makeExcerpt(content, 180)
            : memo
              ? "这条小记暂无正文"
              : "原小记已删除，当前显示引用时的快照标题。"}
        </p>
        <div className="memo-reference-meta">
          {memo ? (
            <>
              <span>更新于 {formatRelativeTime(updatedAt)}</span>
              {memo.tags.slice(0, 3).map((tag) => (
                <em key={tag}>#{tag}</em>
              ))}
            </>
          ) : (
            <span>小记已删除</span>
          )}
        </div>
      </div>
      <div className="memo-reference-actions">
        <button type="button" onClick={openMemo} disabled={!memo}>
          <Pencil size={13} />
          打开
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => deleteNode?.()}
        >
          <Trash2 size={13} />
          移除
        </button>
      </div>
    </NodeViewWrapper>
  );
}

export function DocReferenceNodeView({ node, deleteNode, selected }: NodeViewProps) {
  const docId = String(node.attrs.docId ?? "");
  const liveDoc = useAppStore(
    (state) =>
      state.documents.find((item) => item.id === docId && !item.isDeleted) ??
      null,
  );
  const openDocument = useAppStore((state) => state.openDocument);
  const snapshotTitle = String(node.attrs.title ?? "").trim();
  const snapshotExcerpt = String(node.attrs.excerpt ?? "").trim();
  const snapshotBook = String(node.attrs.bookName ?? "").trim();
  const snapshotUpdatedAt = Number(node.attrs.updatedAt ?? 0);
  const title = liveDoc?.title || snapshotTitle || "无标题文档";
  const excerpt = liveDoc?.excerpt || snapshotExcerpt;
  const bookName = liveDoc?.bookName || snapshotBook;
  const updatedAt = liveDoc?.updatedAt || snapshotUpdatedAt;

  return (
    <NodeViewWrapper
      className={cn(
        "doc-ref-node",
        !liveDoc && "is-missing",
        selected && "is-selected",
      )}
      contentEditable={false}
      data-type="doc-reference"
    >
      <div className="doc-ref-head">
        <span className="doc-ref-label">
          <FileText size={13} />
          引用文档
        </span>
        <div className="doc-ref-actions">
          <button
            type="button"
            onClick={() => void openDocument(docId)}
            disabled={!liveDoc}
            title="打开文档"
          >
            <ArrowUpRight size={14} />
            打开
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => deleteNode?.()}
            title="移除引用"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <button
        type="button"
        className="doc-ref-body"
        onClick={() => {
          if (liveDoc) void openDocument(docId);
        }}
        disabled={!liveDoc}
      >
        <span className="doc-ref-icon">
          <FileText size={19} />
        </span>
        <span className="doc-ref-copy">
          <strong>{title}</strong>
          <span>
            {excerpt || (liveDoc ? "这篇文档暂无摘要" : "目标文档已删除，显示引用快照。")}
          </span>
          <small>
            {bookName || "未归属知识库"}
            {updatedAt ? ` · 更新于 ${formatRelativeTime(updatedAt)}` : ""}
          </small>
        </span>
      </button>
    </NodeViewWrapper>
  );
}

function previewCellValue(
  column: { type: string; options?: Array<{ id: string; label: string }> },
  value: unknown,
) {
  if (value === null || value === undefined || value === "") return "";
  if (column.type === "checkbox") return value ? "✓" : "";
  if (column.type === "select") {
    const option = column.options?.find((item) => item.id === value);
    return option?.label ?? String(value);
  }
  if (column.type === "multiSelect" && Array.isArray(value)) {
    return value
      .map((item) => column.options?.find((option) => option.id === item)?.label ?? String(item))
      .join("、");
  }
  return String(value);
}

export function DatabaseBlockNodeView({ node, deleteNode, selected }: NodeViewProps) {
  const tableId = String(node.attrs.tableId ?? "");
  const table = useAppStore(
    (state) => state.dataTables.find((item) => item.id === tableId) ?? null,
  );
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setSelectedDataTable = useAppStore((state) => state.setSelectedDataTable);
  const snapshotTitle = String(node.attrs.title ?? "").trim();
  const title = table?.name || snapshotTitle || "数据表";
  const previewColumns = table?.columns.slice(0, 3) ?? [];
  const previewRows = table?.rows.slice(0, 4) ?? [];
  const openTable = () => {
    if (!table) return;
    setSelectedDataTable(table.id);
    setNavigation({ type: "databases", tableId: table.id });
  };

  return (
    <NodeViewWrapper
      className={cn(
        "database-block-node",
        !table && "is-missing",
        selected && "is-selected",
      )}
      contentEditable={false}
      data-type="database-block"
    >
      <div className="database-block-head">
        <span className="database-block-title">
          <span className="database-block-icon">
            <Table2 size={15} />
          </span>
          <strong>{title}</strong>
          {table && (
            <small>
              {table.rows.length} 条记录 · {table.columns.length} 个字段
            </small>
          )}
        </span>
        <div className="doc-ref-actions">
          <button type="button" onClick={openTable} disabled={!table} title="打开数据表">
            <ArrowUpRight size={14} />
            打开数据表
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => deleteNode?.()}
            title="移除数据表"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {table ? (
        <div className="database-block-preview">
          <table>
            <thead>
              <tr>
                {previewColumns.map((column) => (
                  <th key={column.id}>{column.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row) => (
                <tr key={row.id}>
                  {previewColumns.map((column) => (
                    <td key={column.id}>
                      {previewCellValue(column, row.cells[column.id]) || (
                        <span className="database-block-empty">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {!previewRows.length && (
                <tr>
                  <td colSpan={Math.max(1, previewColumns.length)}>
                    <span className="database-block-empty">数据表暂无记录</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {table.rows.length > previewRows.length && (
            <button type="button" className="database-block-more" onClick={openTable}>
              查看全部 {table.rows.length} 条记录
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      ) : (
        <div className="database-block-missing">
          目标数据表已删除，当前显示引用时的快照标题。
        </div>
      )}
    </NodeViewWrapper>
  );
}
