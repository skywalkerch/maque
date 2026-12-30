import { useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import katex from "katex";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  ArrowUpRight,
  Check,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe2,
  LoaderCircle,
  Music2,
  Network,
  Pencil,
  Pin,
  Play,
  RefreshCw,
  StickyNote,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { requestEmbedEditor, requestDrawingEditor } from "./bridge";
import { getEmbedDomain, resolveEmbed } from "./embed";
import { renderMermaidSvg } from "./mermaid";
import { useResolvedTheme } from "./theme";
import { openExternalUrl, saveTextFile } from "../lib/desktop";
import {
  cn,
  formatRelativeTime,
  getMemoTitle,
  isSafeHttpUrl,
  makeExcerpt,
} from "../lib/utils";
import { useAppStore } from "../store/useAppStore";
import { markdownToPlainText } from "../lib/markdown";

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
  const currentIndex = Math.max(
    0,
    CALLOUT_OPTIONS.findIndex((option) => option.value === type),
  );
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
        <select
          className="callout-type-select"
          value={CALLOUT_OPTIONS[currentIndex].value}
          onChange={(event) => {
            const next = CALLOUT_OPTIONS.find(
              (option) => option.value === event.target.value,
            );
            if (next) updateAttributes({ type: next.value, emoji: next.emoji });
            editor.commands.focus();
          }}
          aria-label="提示块类型"
        >
          {CALLOUT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <NodeViewContent className="callout-content" />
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

export function DrawingNodeView({ node, getPos }: NodeViewProps) {
  const scene = String(node.attrs.scene ?? "");
  const svg = String(node.attrs.svg ?? "");
  const kind = node.attrs.kind === "mindmap" ? "mindmap" : "board";
  const title =
    String(node.attrs.title ?? "") || (kind === "mindmap" ? "未命名脑图" : "未命名画板");
  const label = kind === "mindmap" ? "脑图" : "画板";
  const safeSvg = useMemo(() => sanitizeDrawingSvg(svg), [svg]);
  const [exporting, setExporting] = useState(false);
  const openEditor = () => {
    const pos = getPos();
    requestDrawingEditor({
      mode: "edit",
      pos: typeof pos === "number" ? pos : undefined,
      kind,
      scene,
      svg,
      title,
    });
  };
  const exportSvg = async () => {
    if (!safeSvg || exporting) return;
    setExporting(true);
    try {
      const filename = `${title.replace(/[\\/:*?"<>|]/g, "_").trim() || label}.svg`;
      const saved = await saveTextFile(
        filename,
        safeSvg,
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
    <NodeViewWrapper className="drawing-node" contentEditable={false}>
      <div className="media-node-toolbar">
        <span className="media-node-title">{title}</span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action"
            onClick={() => void exportSvg()}
            disabled={!safeSvg || exporting}
            title={safeSvg ? "导出 SVG" : "画板暂无内容可导出"}
          >
            <Download size={14} />
            {exporting ? "导出中…" : "导出 SVG"}
          </button>
          <button type="button" className="media-node-action" onClick={openEditor}>
            <Pencil size={14} />
            编辑{label}
          </button>
        </div>
      </div>
      {safeSvg ? (
        <button
          type="button"
          className="drawing-preview"
          onClick={openEditor}
          title={`点击编辑${label}`}
          dangerouslySetInnerHTML={{ __html: safeSvg }}
        />
      ) : (
        <button type="button" className="drawing-empty" onClick={openEditor}>
          {kind === "mindmap" ? <Network size={22} /> : <Pencil size={22} />}
          <span>点击打开{label}</span>
        </button>
      )}
    </NodeViewWrapper>
  );
}

export function DiagramNodeView({ node, updateAttributes, editor }: NodeViewProps) {
  const code = String(node.attrs.code ?? "");
  const theme = useResolvedTheme();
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
    renderMermaidSvg(code, theme)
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
  }, [code, theme, editing]);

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
        <span className="media-node-title">Mermaid 图表</span>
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

function renderLatex(latex: string, displayMode: boolean) {
  const value = latex.trim() || (displayMode ? "\\text{空公式}" : "\\text{公式}");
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
  displayMode,
}: NodeViewProps & { displayMode: boolean }) {
  const latex = String(node.attrs.latex ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(latex);
  const cancelledRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const html = useMemo(() => renderLatex(latex, displayMode), [latex, displayMode]);

  useEffect(() => {
    setDraft(latex);
  }, [latex]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const commit = () => {
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const next = draft.trim();
    if (next !== latex.trim()) updateAttributes({ latex: next });
    setEditing(false);
  };
  const cancel = () => {
    cancelledRef.current = true;
    setDraft(latex);
    setEditing(false);
    editor.commands.focus();
  };

  if (editing) {
    const sharedProps = {
      value: draft,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setDraft(event.target.value),
      onBlur: commit,
      onMouseDown: (event: React.MouseEvent) => event.stopPropagation(),
      onClick: (event: React.MouseEvent) => event.stopPropagation(),
      onKeyDown: (event: React.KeyboardEvent) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        } else if (
          event.key === "Enter" &&
          (!displayMode || event.ctrlKey || event.metaKey)
        ) {
          event.preventDefault();
          commit();
        }
      },
      spellCheck: false,
      placeholder: "输入 LaTeX 公式",
    };
    return (
      <NodeViewWrapper
        as={displayMode ? "div" : "span"}
        className={cn("math-node", displayMode ? "math-block-node" : "math-inline-node", "editing")}
        contentEditable={false}
      >
        {displayMode ? (
          <textarea
            {...sharedProps}
            ref={(element) => {
              inputRef.current = element;
            }}
            rows={3}
          />
        ) : (
          <input
            {...sharedProps}
            ref={(element) => {
              inputRef.current = element;
            }}
          />
        )}
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      as={displayMode ? "div" : "span"}
      className={cn(
        "math-node",
        displayMode ? "math-block-node" : "math-inline-node",
      )}
      contentEditable={false}
      title="点击编辑公式"
      onClick={(event: React.MouseEvent) => {
        event.stopPropagation();
        setEditing(true);
      }}
      onMouseDown={(event: React.MouseEvent) => event.stopPropagation()}
    >
      <span
        className="math-rendered"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </NodeViewWrapper>
  );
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
