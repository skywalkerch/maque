import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import katex from "katex";
import { Dropdown, Segmented, Select, type MenuProps } from "antd";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  Database,
  Download,
  FileCode2,
  FileDown,
  FilePlus2,
  FileUp,
  FileText,
  FolderOpen,
  History,
  Info,
  Link2,
  ListTree,
  LoaderCircle,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pin,
  Star,
  StickyNote,
  Trash2,
} from "./ui/icons";
import {
  flushActiveEditor,
  getActiveDocumentBridge,
  jumpToHeading,
} from "../editor/bridge";
import {
  htmlToMarkdown,
  markdownToHtml,
  markdownToPlainText,
} from "../lib/markdown";
import {
  formatDateTime,
  formatRelativeTime,
  getMemoTitle,
  makeExcerpt,
} from "../lib/utils";
import {
  exportDocumentAsHtml,
  exportDocumentAsMarkdown,
  importMarkdownAsDocument,
} from "../lib/importExport";
import { useLocalPreviewStore } from "../lib/localPreview";
import { useAppStore } from "../store/useAppStore";
import type { DocumentSummary } from "../types";
import { cn } from "../lib/utils";
import { AppIcon } from "./ui/Icon";
import { ConfirmDialog, Modal } from "./ui/Modal";
import { DocumentEditor } from "./editor/DocumentEditor";
import { useViewReady } from "../lib/viewTransition";
import {
  fadeVariants,
  panelSlideVariants,
  revealVariants,
  TWEEN_BASE,
  EASE_SMOOTH,
} from "../lib/motion";

function DocumentEditorSkeleton({ paperStyle }: { paperStyle: CSSProperties }) {
  return (
    <div className="document-editor-page" style={paperStyle} aria-label="正在打开文档">
      <article className="editor-paper view-skeleton-paper">
        <div className="view-skeleton-title-row">
          <span className="view-skeleton-icon" />
          <span className="view-skeleton-title" />
        </div>
        <div className="view-skeleton-toolbar">
          {Array.from({ length: 14 }, (_, index) => (
            <span key={index} className="view-skeleton-tool" />
          ))}
        </div>
        <div className="view-skeleton-lines">
          <span className="view-skeleton-line heading" style={{ width: "38%" }} />
          <span className="view-skeleton-line" />
          <span className="view-skeleton-line" style={{ width: "92%" }} />
          <span className="view-skeleton-line" style={{ width: "76%" }} />
          <span className="view-skeleton-line short" />
          <span className="view-skeleton-line" style={{ width: "84%" }} />
        </div>
      </article>
    </div>
  );
}

function collectDescendantIds(documents: DocumentSummary[], rootId: string) {
  const ids = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const doc of documents) {
      if (doc.parentId && ids.has(doc.parentId) && !ids.has(doc.id)) {
        ids.add(doc.id);
        changed = true;
      }
    }
  }
  return ids;
}

function buildMoveOptions(
  documents: DocumentSummary[],
  bookId: string,
  excluded: Set<string>,
) {
  const result: Array<{ id: string; title: string; depth: number }> = [];
  const visit = (parentId: string | null, depth: number) => {
    documents
      .filter(
        (doc) =>
          !doc.isDeleted &&
          doc.bookId === bookId &&
          doc.parentId === parentId &&
          !excluded.has(doc.id),
      )
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
      .forEach((doc) => {
        result.push({ id: doc.id, title: doc.title, depth });
        visit(doc.id, depth + 1);
      });
  };
  visit(null, 0);
  return result;
}

function SaveIndicator() {
  const saveStatus = useAppStore((state) => state.saveStatus);
  const lastSavedAt = useAppStore((state) => state.lastSavedAt);
  const config = {
    idle: { icon: Check, label: "本地保存" },
    dirty: { icon: Circle, label: "有修改" },
    saving: { icon: LoaderCircle, label: "保存中…" },
    saved: {
      icon: CheckCircle2,
      label: lastSavedAt ? `已保存 ${String(new Date(lastSavedAt).getHours()).padStart(2, "0")}:${String(new Date(lastSavedAt).getMinutes()).padStart(2, "0")}` : "已保存",
    },
    error: { icon: AlertCircle, label: "保存失败" },
  }[saveStatus];
  const Icon = config.icon;
  return (
    <button
      type="button"
      className={cn("save-indicator", `is-${saveStatus}`)}
      title="点击立即保存 (Ctrl+S)"
      onClick={() => void flushActiveEditor()}
    >
      <Icon
        size={14}
        className={saveStatus === "saving" ? "spin" : undefined}
      />
      <span>{config.label}</span>
    </button>
  );
}

function MoveDialog({
  doc,
  onClose,
}: {
  doc: NonNullable<ReturnType<typeof useAppStore.getState>["document"]>;
  onClose: () => void;
}) {
  const books = useAppStore((state) => state.books);
  const documents = useAppStore((state) => state.documents);
  const moveDocument = useAppStore((state) => state.moveDocument);
  const [targetBookId, setTargetBookId] = useState(doc.bookId);
  const [targetParentId, setTargetParentId] = useState(doc.parentId ?? "");
  const [moving, setMoving] = useState(false);
  const excluded = useMemo(
    () => collectDescendantIds(documents, doc.id),
    [doc.id, documents],
  );
  const options = useMemo(
    () => buildMoveOptions(documents, targetBookId, excluded),
    [documents, excluded, targetBookId],
  );

  const submit = async () => {
    setMoving(true);
    try {
      await moveDocument({
        id: doc.id,
        bookId: targetBookId,
        parentId: targetParentId || null,
      });
      onClose();
    } finally {
      setMoving(false);
    }
  };

  return (
    <Modal
      title="移动文档"
      subtitle={`移动“${doc.title}”及其子文档`}
      onClose={onClose}
      size="small"
      footer={
        <>
          <span className="footer-spacer" />
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => void submit()}
            disabled={moving}
          >
            {moving ? "正在移动…" : "确认移动"}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <label className="field">
          <span>目标知识库</span>
          <Select
            value={targetBookId}
            options={books.map((book) => ({
              value: book.id,
              label: book.name,
            }))}
            onChange={(value) => {
              setTargetBookId(value);
              setTargetParentId("");
            }}
            style={{ width: "100%" }}
          />
        </label>
        <label className="field">
          <span>上级文档</span>
          <Select
            value={targetParentId}
            options={[
              { value: "", label: "知识库根目录" },
              ...options.map((option) => ({
                value: option.id,
                label: `${"　".repeat(option.depth)}${option.title}`,
              })),
            ]}
            onChange={(value) => setTargetParentId(value)}
            style={{ width: "100%" }}
          />
        </label>
      </div>
    </Modal>
  );
}

export function DocumentView() {
  const doc = useAppStore((state) => state.document);
  const documentLoading = useAppStore((state) => state.documentLoading);
  const documents = useAppStore((state) => state.documents);
  const links = useAppStore((state) => state.links);
  const memos = useAppStore((state) => state.memos);
  const dataTables = useAppStore((state) => state.dataTables);
  const outline = useAppStore((state) => state.outline);
  const rightPanelOpen = useAppStore((state) => state.rightPanelOpen);
  const rightPanelTab = useAppStore((state) => state.rightPanelTab);
  const editorInstanceKey = useAppStore((state) => state.editorInstanceKey);
  const openDocument = useAppStore((state) => state.openDocument);
  const createDocument = useAppStore((state) => state.createDocument);
  const toggleStar = useAppStore((state) => state.toggleStar);
  const togglePin = useAppStore((state) => state.togglePin);
  const duplicateDocument = useAppStore((state) => state.duplicateDocument);
  const trashDocument = useAppStore((state) => state.trashDocument);
  const setActiveBook = useAppStore((state) => state.setActiveBook);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const setRightPanelOpen = useAppStore((state) => state.setRightPanelOpen);
  const setRightPanelTab = useAppStore((state) => state.setRightPanelTab);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const setSelectedDataTable = useAppStore((state) => state.setSelectedDataTable);
  const paperWidth = useAppStore((state) => state.settings.paperWidth);
  const viewReady = useViewReady();
  const paperStyle = useMemo(
    () =>
      ({
        "--paper-width": `${paperWidth}px`,
      }) as CSSProperties,
    [paperWidth],
  );

  const [isNarrowViewport, setIsNarrowViewport] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1120px)").matches,
  );
  const [narrowPanelOpen, setNarrowPanelOpen] = useState(false);
  const panelVisible = isNarrowViewport ? narrowPanelOpen : rightPanelOpen;
  const [moveOpen, setMoveOpen] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [sourceDraft, setSourceDraft] = useState("");
  const [sourceApplying, setSourceApplying] = useState(false);
  const sourcePreviewRef = useRef<HTMLDivElement | null>(null);
  const deferredSourceDraft = useDeferredValue(sourceDraft);
  const sourcePreviewHtml = useMemo(
    () => markdownToHtml(deferredSourceDraft),
    [deferredSourceDraft],
  );
  const applyMarkdownSource = () => {
    if (sourceApplying) return;
    const bridge = getActiveDocumentBridge();
    if (!bridge) {
      useAppStore
        .getState()
        .showToast("当前没有可编辑的文档", "error");
      return;
    }
    setSourceApplying(true);
    const result = bridge.applyEdit({
      mode: "replace-document",
      markdown: sourceDraft,
    });
    if (!result.ok) {
      setSourceApplying(false);
      useAppStore.getState().showToast(result.message, "error");
      return;
    }
    void flushActiveEditor().finally(() => {
      setSourceApplying(false);
      setSourceOpen(false);
      useAppStore
        .getState()
        .showToast("已从 Markdown 源码更新文档", "success");
    });
  };

  useEffect(() => {
    const root = sourcePreviewRef.current;
    if (!sourceOpen || !root) return;
    root
      .querySelectorAll<HTMLElement>('[data-type="math-inline"], [data-type="math"]')
      .forEach((element) => {
        const raw = element.getAttribute("data-latex") ?? "";
        let latex = raw;
        try {
          latex = decodeURIComponent(raw);
        } catch {
          // Keep the raw LaTeX text when the attribute is not encoded.
        }
        if (!latex.trim()) return;
        try {
          katex.render(latex, element, {
            displayMode: element.getAttribute("data-type") === "math",
            throwOnError: false,
            strict: "ignore",
          });
        } catch {
          // Leave the fallback LaTeX text visible for invalid formulas.
        }
      });
    root
      .querySelectorAll<HTMLElement>('[data-type="callout"]')
      .forEach((element) => {
        const rawTitle = element.getAttribute("data-title") ?? "";
        let title = rawTitle;
        try {
          title = decodeURIComponent(rawTitle);
        } catch {
          // Keep the raw title when decoding fails.
        }
        if (!title.trim()) return;
        const heading = document.createElement("div");
        heading.className = "callout-preview-head";
        heading.textContent = title;
        element.prepend(heading);
      });
    root
      .querySelectorAll<HTMLElement>('[data-type="details-block"]')
      .forEach((element) => {
        const rawSummary = element.getAttribute("data-summary") ?? "";
        let summary = rawSummary;
        try {
          summary = decodeURIComponent(rawSummary);
        } catch {
          // Keep the raw summary when decoding fails.
        }
        const heading = document.createElement("div");
        heading.className = "details-preview-head";
        heading.textContent = summary.trim() || "详情";
        element.prepend(heading);
      });
    root
      .querySelectorAll<HTMLElement>('[data-type="emoji-row"]')
      .forEach((element) => {
        const raw = element.getAttribute("data-emojis") ?? "[]";
        let decoded = raw;
        try {
          decoded = decodeURIComponent(raw);
        } catch {
          // Fall back to the raw attribute value.
        }
        try {
          const emojis = JSON.parse(decoded) as unknown;
          if (Array.isArray(emojis)) {
            element.textContent = emojis
              .map((item) => String(item ?? ""))
              .join(" ");
          }
        } catch {
          // Leave the empty row when the emoji list cannot be parsed.
        }
      });
  }, [sourceOpen, sourcePreviewHtml]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1120px)");
    const syncViewport = () => {
      setIsNarrowViewport(media.matches);
      if (!media.matches) setNarrowPanelOpen(false);
    };
    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);

  useEffect(() => {
    setMoveOpen(false);
    setConfirmTrash(false);
    setSourceOpen(false);
    setSourceApplying(false);
    setNarrowPanelOpen(false);
  }, [doc?.id]);

  useEffect(() => {
    if (!isNarrowViewport || !narrowPanelOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setNarrowPanelOpen(false);
    };
    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [isNarrowViewport, narrowPanelOpen]);

  const ancestors = useMemo(() => {
    if (!doc) return [];
    const byId = new Map(documents.map((item) => [item.id, item]));
    const chain: DocumentSummary[] = [];
    const seen = new Set<string>();
    let parentId = doc.parentId;
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = byId.get(parentId);
      if (!parent) break;
      chain.push(parent);
      parentId = parent.parentId;
    }
    return chain.reverse();
  }, [doc, documents]);

  const outgoingLinks = useMemo(() => {
    if (!doc) return [];
    return links.filter((link) => link.sourceDocId === doc.id);
  }, [doc, links]);

  const backlinks = useMemo(() => {
    if (!doc) return [];
    const sourceIds = new Set<string>();
    links.forEach((link) => {
      if (
        link.targetType === "doc" &&
        link.targetId === doc.id &&
        link.sourceDocId !== doc.id
      ) {
        sourceIds.add(link.sourceDocId);
      }
    });
    return documents.filter(
      (item) => sourceIds.has(item.id) && !item.isDeleted,
    );
  }, [doc, documents, links]);

  if (!doc) {
    return (
      <div className="document-view">
        <header className="document-topbar">
          <div className="topbar-left">
            <span className="topbar-placeholder">文档</span>
          </div>
        </header>
        <div className="document-empty-state">
          {documentLoading ? (
            <>
              <LoaderCircle size={24} className="spin" />
              <p>正在打开文档…</p>
            </>
          ) : (
            <>
              <div className="empty-state-icon">
                <BookOpen size={26} />
              </div>
              <h2>选择一篇文档开始写作</h2>
              <p>从左侧知识库打开文档，或新建一篇空白文档。</p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => setOverlay("templates")}
                >
                  <FilePlus2 size={15} />
                  新建文档
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => setNavigation({ type: "home" })}
                >
                  返回首页
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const togglePanel = () => {
    if (isNarrowViewport) {
      setNarrowPanelOpen((open) => !open);
      return;
    }
    const next = !rightPanelOpen;
    setRightPanelOpen(next);
    void updateSetting("showOutline", next);
  };

  const focusTitle = () => {
    const input =
      document.querySelector<HTMLTextAreaElement>(".document-title-input");
    input?.focus();
    input?.select();
  };

  const moreMenuItems: MenuProps["items"] = [
    {
      key: "rename",
      icon: <Pencil size={15} />,
      label: "重命名",
    },
    {
      key: "create-child",
      icon: <FilePlus2 size={15} />,
      label: "新建子文档",
    },
    {
      key: "duplicate",
      icon: <Copy size={15} />,
      label: "创建副本",
    },
    {
      key: "move",
      icon: <Download size={15} />,
      label: "移动到…",
    },
    { type: "divider" },
    {
      key: "export-markdown",
      icon: <FileDown size={15} />,
      label: "导出 Markdown",
    },
    {
      key: "export-html",
      icon: <FileCode2 size={15} />,
      label: "导出 HTML",
    },
    {
      key: "import-markdown",
      icon: <FileUp size={15} />,
      label: "导入文档…",
    },
    {
      key: "open-local",
      icon: <FolderOpen size={15} />,
      label: "打开本地文档（只读预览）",
    },
    {
      key: "markdown-source",
      icon: <FileCode2 size={15} />,
      label: "Markdown 源码与预览",
    },
    { type: "divider" },
    {
      key: "trash",
      icon: <Trash2 size={15} />,
      label: "移入回收站",
      danger: true,
    },
  ];

  const handleMoreMenu: MenuProps["onClick"] = ({ key }) => {
    switch (key) {
      case "rename":
        focusTitle();
        break;
      case "create-child":
        void createDocument({
          bookId: doc.bookId,
          parentId: doc.id,
          title: "无标题文档",
        });
        break;
      case "duplicate":
        void duplicateDocument(doc.id);
        break;
      case "move":
        setMoveOpen(true);
        break;
      case "export-markdown":
        void exportDocumentAsMarkdown(doc);
        break;
      case "export-html":
        void exportDocumentAsHtml(doc);
        break;
      case "import-markdown":
        void importMarkdownAsDocument(doc.bookId, doc.parentId);
        break;
      case "open-local":
        void useLocalPreviewStore.getState().pickAndOpen();
        break;
      case "markdown-source": {
        const snapshot = getActiveDocumentBridge()?.getSnapshot();
        const markdown =
          snapshot?.markdown ??
          (doc.contentMarkdown?.trim()
            ? doc.contentMarkdown
            : htmlToMarkdown(doc.contentHtml || ""));
        setSourceDraft(markdown);
        setSourceApplying(false);
        setSourceOpen(true);
        break;
      }
      case "trash":
        setConfirmTrash(true);
        break;
    }
  };

  return (
    <div className="document-view">
      <header className="document-topbar">
        <div className="topbar-left">
          <nav className="breadcrumbs" aria-label="文档路径">
            <button
              type="button"
              className="breadcrumb-book"
              onClick={() => setActiveBook(doc.bookId)}
              title={doc.bookName}
            >
              <BookOpen size={14} />
              <span>{doc.bookName}</span>
            </button>
            {ancestors.map((parent) => (
              <span key={parent.id} className="breadcrumb-part">
                <ChevronRight size={13} className="breadcrumb-separator" />
                <button
                  type="button"
                  className="breadcrumb-link"
                  onClick={() => void openDocument(parent.id)}
                  title={parent.title}
                >
                  {parent.title}
                </button>
              </span>
            ))}
            <span className="breadcrumb-part current">
              <ChevronRight size={13} className="breadcrumb-separator" />
              <span className="breadcrumb-current">{doc.title || "无标题文档"}</span>
            </span>
          </nav>
        </div>
        <div className="topbar-right">
          <span className="topbar-tooltip" data-tooltip="点击立即保存 (Ctrl+S)">
            <SaveIndicator />
          </span>
          <span className="topbar-divider" />
          <button
            type="button"
            className={cn("topbar-icon-button", doc.isStarred && "active")}
            onClick={() => void toggleStar(doc.id)}
            aria-label={doc.isStarred ? "取消收藏" : "收藏"}
            data-tooltip={doc.isStarred ? "取消收藏" : "收藏"}
          >
            <Star
              size={17}
              fill={doc.isStarred ? "currentColor" : "none"}
            />
          </button>
          <button
            type="button"
            className={cn("topbar-icon-button", doc.isPinned && "active")}
            onClick={() => void togglePin(doc.id)}
            aria-label={doc.isPinned ? "取消置顶" : "置顶"}
            data-tooltip={doc.isPinned ? "取消置顶" : "置顶"}
          >
            <Pin size={16} fill={doc.isPinned ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className="topbar-icon-button"
            onClick={() => setOverlay("versions")}
            aria-label="历史版本"
            data-tooltip="历史版本"
          >
            <History size={17} />
          </button>
          <button
            type="button"
            className="topbar-icon-button"
            onClick={togglePanel}
            aria-label={panelVisible ? "收起右侧面板" : "展开右侧面板"}
            data-tooltip={panelVisible ? "收起右侧面板" : "展开右侧面板"}
            aria-expanded={panelVisible}
          >
            {panelVisible ? (
              <PanelRightClose size={17} />
            ) : (
              <PanelRightOpen size={17} />
            )}
          </button>
          <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            arrow={false}
            menu={{ items: moreMenuItems, onClick: handleMoreMenu }}
          >
            <button
              type="button"
              className="topbar-icon-button"
              aria-label="更多操作"
              title="更多操作"
            >
              <MoreHorizontal size={18} />
            </button>
          </Dropdown>
        </div>
      </header>

      <div className="document-workspace-body">
        <main className="document-scroll">
          {viewReady ? (
            <motion.div
              className="view-content-reveal"
              variants={revealVariants}
              initial="initial"
              animate="animate"
            >
              <DocumentEditor
                key={`${doc.id}-${editorInstanceKey}`}
                doc={doc}
              />
            </motion.div>
          ) : (
            <DocumentEditorSkeleton paperStyle={paperStyle} />
          )}
        </main>

        <AnimatePresence initial={false}>
          {panelVisible && (
            <>
              {isNarrowViewport && (
                <motion.button
                  type="button"
                  className="document-right-panel-scrim"
                  onClick={togglePanel}
                  aria-label="关闭侧边面板"
                  variants={fadeVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                />
              )}
              <motion.div
                className={cn(
                  "document-right-panel-shell",
                  isNarrowViewport && "is-overlay",
                )}
                initial={
                  isNarrowViewport
                    ? { x: 26, opacity: 0 }
                    : { width: 0, opacity: 0 }
                }
                animate={
                  isNarrowViewport
                    ? { x: 0, opacity: 1 }
                    : { width: 238, opacity: 1 }
                }
                exit={
                  isNarrowViewport
                    ? { x: 26, opacity: 0 }
                    : { width: 0, opacity: 0 }
                }
                transition={
                  isNarrowViewport
                    ? TWEEN_BASE
                    : {
                        width: {
                          duration: 0.22,
                          ease: EASE_SMOOTH,
                        },
                        opacity: { duration: 0.16, ease: EASE_SMOOTH },
                      }
                }
              >
              <aside className="document-right-panel">
                <div className="right-panel-tabs">
                  <Segmented
                    value={rightPanelTab}
                    onChange={(value) =>
                      setRightPanelTab(value as "outline" | "links" | "info")
                    }
                    options={[
                      {
                        value: "outline",
                        label: (
                          <span className="right-panel-tab-label">
                            <ListTree size={14} />
                            大纲
                          </span>
                        ),
                      },
                      {
                        value: "links",
                        label: (
                          <span className="right-panel-tab-label">
                            <Link2 size={14} />
                            引用
                          </span>
                        ),
                      },
                      {
                        value: "info",
                        label: (
                          <span className="right-panel-tab-label">
                            <Info size={14} />
                            信息
                          </span>
                        ),
                      },
                    ]}
                  />
                  <button
                    type="button"
                    className="icon-button subtle panel-close"
                    onClick={togglePanel}
                    aria-label="收起面板"
                    data-tooltip="收起面板"
                    data-tooltip-placement="top"
                  >
                    <PanelRightClose size={15} />
                  </button>
                </div>

                <>
                  {rightPanelTab === "outline" ? (
                    <motion.div
                      key="outline"
                      className="outline-panel"
                      variants={panelSlideVariants}
                      initial="initial"
                      animate="animate"
                    >
                      {outline.length ? (
                        <nav className="outline-list" aria-label="文档大纲">
                          {outline.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="outline-item"
                              style={{
                                paddingLeft: `${10 + Math.max(0, item.level - 1) * 13}px`,
                              }}
                              onClick={() => jumpToHeading(item.position)}
                              title={item.text}
                            >
                              <span
                                className={cn(
                                  "outline-marker",
                                  `level-${item.level}`,
                                )}
                              />
                              <span>{item.text}</span>
                            </button>
                          ))}
                        </nav>
                      ) : (
                        <div className="panel-empty">
                          <ListTree size={22} />
                          <p>当前文档还没有标题</p>
                          <span>添加一级至三级标题后，会自动生成大纲。</span>
                        </div>
                      )}
                    </motion.div>
                  ) : rightPanelTab === "links" ? (
                    <motion.div
                      key="links"
                      className="doc-links-panel"
                      variants={panelSlideVariants}
                      initial="initial"
                      animate="animate"
                    >
                      <section className="doc-links-section">
                        <h4>
                          <Link2 size={13} />
                          引用的内容
                          <span>{outgoingLinks.length}</span>
                        </h4>
                        {outgoingLinks.length ? (
                          <div className="doc-links-list">
                            {outgoingLinks.map((link) => {
                              if (link.targetType === "doc") {
                                const target = documents.find(
                                  (item) =>
                                    item.id === link.targetId && !item.isDeleted,
                                );
                                return (
                                  <button
                                    key={`${link.targetType}-${link.targetId}`}
                                    type="button"
                                    className="doc-link-item"
                                    disabled={!target}
                                    onClick={() => {
                                      if (target) void openDocument(target.id);
                                    }}
                                  >
                                    <span className="doc-link-item-icon doc">
                                      <FileText size={15} />
                                    </span>
                                    <span className="doc-link-item-copy">
                                      <strong>
                                        {target?.title ||
                                          link.targetTitle ||
                                          "已删除文档"}
                                      </strong>
                                      <small>
                                        {target
                                          ? `${target.bookName} · 文档引用`
                                          : "目标文档已删除"}
                                      </small>
                                    </span>
                                  </button>
                                );
                              }
                              if (link.targetType === "memo") {
                                const memo = memos.find(
                                  (item) => item.id === link.targetId,
                                );
                                return (
                                  <button
                                    key={`${link.targetType}-${link.targetId}`}
                                    type="button"
                                    className="doc-link-item"
                                    disabled={!memo}
                                    onClick={() => {
                                      if (!memo) return;
                                      setSelectedMemo(memo.id);
                                      setNavigation({ type: "memos" });
                                    }}
                                  >
                                    <span className="doc-link-item-icon memo">
                                      <StickyNote size={15} />
                                    </span>
                                    <span className="doc-link-item-copy">
                                      <strong>
                                        {memo
                                          ? getMemoTitle(memo)
                                          : link.targetTitle || "已删除小记"}
                                      </strong>
                                      <small>
                                        {memo
                                          ? makeExcerpt(
                                              markdownToPlainText(memo.content),
                                              44,
                                            ) || "小记引用"
                                          : "目标小记已删除"}
                                      </small>
                                    </span>
                                  </button>
                                );
                              }
                              const table = dataTables.find(
                                (item) => item.id === link.targetId,
                              );
                              return (
                                <button
                                  key={`${link.targetType}-${link.targetId}`}
                                  type="button"
                                  className="doc-link-item"
                                  disabled={!table}
                                  onClick={() => {
                                    if (!table) return;
                                    setSelectedDataTable(table.id);
                                    setNavigation({
                                      type: "databases",
                                      tableId: table.id,
                                    });
                                  }}
                                >
                                  <span className="doc-link-item-icon table">
                                    <Database size={15} />
                                  </span>
                                  <span className="doc-link-item-copy">
                                    <strong>
                                      {table?.name ||
                                        link.targetTitle ||
                                        "已删除数据表"}
                                    </strong>
                                    <small>
                                      {table
                                        ? `${table.rows.length} 条记录 · 数据表引用`
                                        : "目标数据表已删除"}
                                    </small>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="doc-links-empty">
                            在编辑器中输入 / 或 Ctrl + /，可以引用其他文档、小记和数据表。
                          </p>
                        )}
                      </section>
                      <section className="doc-links-section">
                        <h4>
                          <Link2 size={13} />
                          反向链接
                          <span>{backlinks.length}</span>
                        </h4>
                        {backlinks.length ? (
                          <div className="doc-links-list">
                            {backlinks.map((source) => (
                              <button
                                key={source.id}
                                type="button"
                                className="doc-link-item"
                                onClick={() => void openDocument(source.id)}
                              >
                                <span className="doc-link-item-icon backlink">
                                  <FileText size={15} />
                                </span>
                                <span className="doc-link-item-copy">
                                  <strong>{source.title || "无标题文档"}</strong>
                                  <small>
                                    {source.bookName} · 更新于{" "}
                                    {formatRelativeTime(source.updatedAt)}
                                  </small>
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="doc-links-empty">
                            还没有其他文档引用这篇文档。
                          </p>
                        )}
                      </section>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="info"
                      className="doc-info-panel"
                      variants={panelSlideVariants}
                      initial="initial"
                      animate="animate"
                    >
                      <div className="doc-info-hero">
                        <span className="doc-info-icon">
                          <AppIcon name={doc.icon} size={22} />
                        </span>
                        <strong>{doc.title || "无标题文档"}</strong>
                        <small>{doc.bookName}</small>
                      </div>
                      <dl className="doc-info-list">
                        <div>
                          <dt>创建时间</dt>
                          <dd>{formatDateTime(doc.createdAt)}</dd>
                        </div>
                        <div>
                          <dt>最近更新</dt>
                          <dd>{formatDateTime(doc.updatedAt)}</dd>
                        </div>
                        <div>
                          <dt>字数统计</dt>
                          <dd>{doc.wordCount.toLocaleString("zh-CN")} 字</dd>
                        </div>
                        <div>
                          <dt>当前版本</dt>
                          <dd>第 {doc.version} 版</dd>
                        </div>
                        <div>
                          <dt>收藏 / 置顶</dt>
                          <dd>
                            {doc.isStarred ? "已收藏" : "未收藏"} ·{" "}
                            {doc.isPinned ? "已置顶" : "未置顶"}
                          </dd>
                        </div>
                      </dl>
                      <div className="doc-info-actions">
                        <button
                          type="button"
                          className="button small"
                          onClick={() => void exportDocumentAsMarkdown(doc)}
                        >
                          <FileDown size={14} />
                          导出 Markdown
                        </button>
                        <button
                          type="button"
                          className="button small"
                          onClick={() => setOverlay("versions")}
                        >
                          <History size={14} />
                          查看历史版本
                        </button>
                      </div>
                    </motion.div>
                  )}
                </>
              </aside>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>

      {moveOpen && <MoveDialog doc={doc} onClose={() => setMoveOpen(false)} />}

      {sourceOpen && (
        <Modal
          title="Markdown 源码"
          subtitle="输入 Markdown，右侧实时预览；应用后会同步到当前文档。"
          size="wide"
          onClose={() => {
            if (!sourceApplying) setSourceOpen(false);
          }}
          footer={
            <>
              <span className="markdown-source-footer-note">
                Ctrl + Enter 应用
              </span>
              <button
                type="button"
                className="button"
                disabled={sourceApplying}
                onClick={() => setSourceOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="button primary"
                disabled={sourceApplying}
                onClick={applyMarkdownSource}
              >
                {sourceApplying ? "正在应用…" : "应用到文档"}
              </button>
            </>
          }
        >
          <div className="markdown-source-editor">
            <section className="markdown-source-pane">
              <header className="markdown-source-pane-head">
                <span>Markdown</span>
                <small>{sourceDraft.length.toLocaleString("zh-CN")} 字符</small>
              </header>
              <textarea
                className="markdown-source-textarea"
                value={sourceDraft}
                spellCheck={false}
                autoFocus
                onChange={(event) => setSourceDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.nativeEvent.isComposing ||
                    event.keyCode === 229
                  ) {
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!sourceApplying) setSourceOpen(false);
                  } else if (
                    event.key === "Enter" &&
                    (event.ctrlKey || event.metaKey)
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    applyMarkdownSource();
                  }
                }}
                aria-label="Markdown 源码"
              />
            </section>
            <section className="markdown-source-pane preview">
              <header className="markdown-source-pane-head">
                <span>实时预览</span>
                <small>所见即所得</small>
              </header>
              <div
                ref={sourcePreviewRef}
                className="tiptap-editor markdown-source-preview"
                dangerouslySetInnerHTML={{ __html: sourcePreviewHtml }}
              />
            </section>
          </div>
        </Modal>
      )}

      {confirmTrash && (
        <ConfirmDialog
          title="移入回收站？"
          message="文档及其子文档将移入回收站，你可以稍后从回收站恢复。"
          confirmLabel="移入回收站"
          tone="danger"
          onCancel={() => setConfirmTrash(false)}
          onConfirm={() => {
            setConfirmTrash(false);
            void trashDocument(doc.id);
          }}
        />
      )}
    </div>
  );
}
