import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  AlertCircle,
  Check,
  Clock3,
  FileText,
  Link2,
  LoaderCircle,
  NotebookPen,
  Pin,
  Plus,
  Save,
  Search,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  cn,
  estimateWordCount,
  formatDateTime,
  formatRelativeTime,
  getMemoTitle,
  makeExcerpt,
} from "../lib/utils";
import { useAppStore } from "../store/useAppStore";
import type { DocumentSummary, Memo, SaveStatus } from "../types";
import { ConfirmDialog } from "./ui/Modal";
import {
  MemoRichEditor,
  type MemoRichEditorHandle,
} from "./memo/MemoRichEditor";
import { markdownToPlainText } from "../lib/markdown";
import {
  AiAssistPanel,
  type AiApplyMode,
} from "./ai/AiAssistPanel";
import {
  flushPendingEditors,
  registerPendingFlush,
} from "../editor/bridge";
import { useViewReady } from "../lib/viewTransition";

function MemoEditorSkeleton() {
  return (
    <div className="memo-editor view-skeleton-memo" aria-label="正在打开小记">
      <div className="view-skeleton-memo-toolbar">
        <span className="view-skeleton-chip" />
        <span className="view-skeleton-dot" />
        <span className="view-skeleton-dot" />
      </div>
      <div className="memo-editor-paper view-skeleton-paper">
        <span className="view-skeleton-line title" style={{ width: "46%" }} />
        <span className="view-skeleton-line short" style={{ width: "28%" }} />
        <div className="view-skeleton-lines">
          <span className="view-skeleton-line" />
          <span className="view-skeleton-line" style={{ width: "86%" }} />
          <span className="view-skeleton-line" style={{ width: "68%" }} />
          <span className="view-skeleton-line short" />
        </div>
      </div>
    </div>
  );
}

function parseTagsInput(value: string) {
  const seen = new Set<string>();
  const tags: string[] = [];
  value
    .split(/[,，\n]/)
    .map((tag) => tag.trim())
    .filter(Boolean)
    .forEach((tag) => {
      const normalized = tag.slice(0, 24);
      if (seen.has(normalized)) return;
      seen.add(normalized);
      tags.push(normalized);
    });
  return tags.slice(0, 12);
}

function formatTagsInput(tags: string[]) {
  return tags.join(", ");
}

interface MemoDraft {
  title: string;
  content: string;
  tags: string[];
}

function MemoStatus({
  status,
  onSave,
}: {
  status: SaveStatus;
  onSave: () => void;
}) {
  const config = {
    idle: { icon: Check, label: "已保存" },
    dirty: { icon: Clock3, label: "有修改" },
    saving: { icon: LoaderCircle, label: "保存中…" },
    saved: { icon: Check, label: "已保存" },
    error: { icon: AlertCircle, label: "保存失败" },
  }[status];
  const Icon = config.icon;
  return (
    <button
      type="button"
      className={cn("memo-save-status", `is-${status}`)}
      onClick={onSave}
      title="立即保存"
    >
      <Icon size={14} className={status === "saving" ? "spin" : undefined} />
      {config.label}
    </button>
  );
}

function MemoEditor({
  memo,
  backlinks,
  onOpenDocument,
  suppressUnmountSaveRef,
  onRequestDelete,
}: {
  memo: Memo;
  backlinks: DocumentSummary[];
  onOpenDocument: (id: string) => void;
  suppressUnmountSaveRef: MutableRefObject<boolean>;
  onRequestDelete: () => void;
}) {
  const saveMemo = useAppStore((state) => state.saveMemo);
  const patchMemoLocal = useAppStore((state) => state.patchMemoLocal);
  const toggleMemoPin = useAppStore((state) => state.toggleMemoPin);
  const [title, setTitle] = useState(memo.title);
  const [content, setContent] = useState(memo.content);
  const [plainText, setPlainText] = useState(() =>
    markdownToPlainText(memo.content),
  );
  const [tagsText, setTagsText] = useState(formatTagsInput(memo.tags));
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [aiPanel, setAiPanel] = useState<{
    context: string;
    contextLabel: string;
    hasSelection: boolean;
  } | null>(null);

  const titleRef = useRef<HTMLInputElement | null>(null);
  const richEditorRef = useRef<MemoRichEditorHandle | null>(null);
  const draftRef = useRef<MemoDraft>({
    title: memo.title,
    content: memo.content,
    tags: memo.tags,
  });
  const revisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const composingRef = useRef(false);
  const mountedRef = useRef(true);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const autoFocus = !memo.title && !memo.content;

  const openMemoAi = () => {
    const handle = richEditorRef.current;
    const hasSelection = Boolean(handle?.captureAiSelection());
    const selected = handle?.getSelectionText().trim() ?? "";
    const fullText =
      (handle?.getPlainText() ?? plainText).trim() || markdownToPlainText(content);
    setAiPanel({
      context: selected || fullText.slice(-1600),
      contextLabel: selected ? "当前选区" : "当前小记上下文",
      hasSelection,
    });
  };

  const applyMemoAi = (markdown: string, mode: AiApplyMode) => {
    const handle = richEditorRef.current;
    if (!handle) return;
    if (mode === "append") {
      handle.appendMarkdown(markdown);
    } else if (mode === "replace") {
      handle.replaceAiSelection(markdown);
    } else {
      handle.insertAiMarkdown(markdown);
    }
  };

  useLayoutEffect(() => {
    if (autoFocus) titleRef.current?.focus();
  }, [autoFocus]);

  const flush = useCallback(async () => {
    richEditorRef.current?.flushPendingChange();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (composingRef.current) return;

    for (;;) {
      const targetRevision = revisionRef.current;
      if (targetRevision <= savedRevisionRef.current) {
        if (mountedRef.current) setStatus("saved");
        return;
      }
      if (inFlightRef.current) {
        await inFlightRef.current.catch(() => undefined);
        continue;
      }
      const draft = draftRef.current;
      if (mountedRef.current) setStatus("saving");
      let failed = false;
      const task = saveMemo({
        id: memo.id,
        title: draft.title,
        content: draft.content,
        tags: draft.tags,
      })
        .then((saved) => {
          if (!saved) {
            failed = true;
            if (mountedRef.current) setStatus("error");
            return;
          }
          savedRevisionRef.current = targetRevision;
          if (mountedRef.current) {
            setStatus(
              revisionRef.current === targetRevision ? "saved" : "dirty",
            );
          }
        })
        .finally(() => {
          if (inFlightRef.current === task) inFlightRef.current = null;
        });
      inFlightRef.current = task;
      await task;
      if (failed) return;
      if (revisionRef.current <= savedRevisionRef.current) return;
    }
  }, [memo.id, saveMemo]);

  flushRef.current = flush;

  useEffect(
    () => registerPendingFlush(() => flushRef.current()),
    [],
  );

  const queueSave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void flushRef.current();
    }, 700);
  }, []);

  const commitDraft = useCallback(
    (next: MemoDraft) => {
      draftRef.current = next;
      revisionRef.current += 1;
      if (mountedRef.current) setStatus("dirty");
      if (composingRef.current) return;
      patchMemoLocal(memo.id, {
        title: next.title,
        content: next.content,
        tags: next.tags,
      });
      queueSave();
    },
    [memo.id, patchMemoLocal, queueSave],
  );

  const beginComposition = () => {
    composingRef.current = true;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const endComposition = () => {
    composingRef.current = false;
    const draft = draftRef.current;
    patchMemoLocal(memo.id, {
      title: draft.title,
      content: draft.content,
      tags: draft.tags,
    });
    setStatus("dirty");
    queueSave();
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      richEditorRef.current?.flushPendingChange();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (
        !suppressUnmountSaveRef.current &&
        !composingRef.current &&
        revisionRef.current > savedRevisionRef.current &&
        useAppStore.getState().memos.some((item) => item.id === memo.id)
      ) {
        void flushRef.current();
      }
    };
  }, [memo.id, suppressUnmountSaveRef]);

  const visibleTitle = getMemoTitle({
    title,
    content,
  });

  return (
    <div className="memo-editor">
      <div className="memo-editor-toolbar">
        <div className="memo-editor-state">
          <MemoHeading title={visibleTitle} />
          {status === "error" && (
            <span className="memo-error-text">保存失败，请重试</span>
          )}
        </div>
        <div className="memo-editor-actions">
          <MemoStatus status={status} onSave={() => void flushRef.current()} />
          <button
            type="button"
            className={cn(
              "icon-button subtle",
              memo.isPinned && "active",
            )}
            onClick={() => void toggleMemoPin(memo.id)}
            title={memo.isPinned ? "取消置顶" : "置顶小记"}
            aria-label={memo.isPinned ? "取消置顶" : "置顶小记"}
          >
            <Pin size={15} fill={memo.isPinned ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className="icon-button subtle danger-hover"
            onClick={onRequestDelete}
            title="删除小记"
            aria-label="删除小记"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="memo-editor-paper">
        <input
          ref={titleRef}
          className="memo-title-input"
          value={title}
          placeholder="小记标题（可选）"
          maxLength={80}
          spellCheck={false}
          onChange={(event) => {
            const nextTitle = event.target.value;
            setTitle(nextTitle);
            commitDraft({ ...draftRef.current, title: nextTitle });
          }}
          onCompositionStart={beginComposition}
          onCompositionEnd={endComposition}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              richEditorRef.current?.focus();
            }
          }}
        />

        <div className="memo-tags-row">
          <span>标签</span>
          <input
            value={tagsText}
            onChange={(event) => {
              const nextText = event.target.value;
              setTagsText(nextText);
              commitDraft({
                ...draftRef.current,
                tags: parseTagsInput(nextText),
              });
            }}
            onCompositionStart={beginComposition}
            onCompositionEnd={endComposition}
            onBlur={() => {
              if (!composingRef.current) {
                setTagsText(formatTagsInput(draftRef.current.tags));
              }
            }}
            placeholder="用逗号分隔，例如：写作, 灵感"
            spellCheck={false}
          />
        </div>

        <MemoRichEditor
          ref={richEditorRef}
          initialMarkdown={memo.content}
          onChange={(nextContent, nextPlainText) => {
            setContent(nextContent);
            setPlainText(nextPlainText);
            commitDraft({ ...draftRef.current, content: nextContent });
          }}
          onCompositionStart={beginComposition}
          onCompositionEnd={endComposition}
          onOpenAi={openMemoAi}
        />
      </div>

      {backlinks.length > 0 && (
        <section className="reference-backlinks memo-backlinks">
          <h4>
            <Link2 size={13} />
            被引用于
            <span>{backlinks.length}</span>
          </h4>
          <div className="doc-links-list">
            {backlinks.map((doc) => (
              <button
                key={doc.id}
                type="button"
                className="doc-link-item"
                onClick={() => onOpenDocument(doc.id)}
              >
                <span className="doc-link-item-icon backlink">
                  <FileText size={15} />
                </span>
                <span className="doc-link-item-copy">
                  <strong>{doc.title || "无标题文档"}</strong>
                  <small>{doc.bookName}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="memo-editor-footer">
        <span>{estimateWordCount(plainText)} 字</span>
        <span className="dot" />
        <span>创建于 {formatDateTime(memo.createdAt)}</span>
        <span className="dot" />
        <span>最近更新 {formatDateTime(memo.updatedAt)}</span>
        <span className="memo-footer-spacer" />
        <span className="memo-reference-hint">
          <Save size={13} />
          在文档中输入 / 可搜索并引用此小记
        </span>
      </footer>

      <AiAssistPanel
        open={Boolean(aiPanel)}
        onClose={() => {
          setAiPanel(null);
          richEditorRef.current?.clearAiSelection();
          richEditorRef.current?.focus();
        }}
        context={aiPanel?.context ?? ""}
        contextLabel={aiPanel?.contextLabel ?? "当前小记上下文"}
        hasSelection={Boolean(aiPanel?.hasSelection)}
        onApply={applyMemoAi}
      />
    </div>
  );
}

function MemoHeading({ title }: { title: string }) {
  return (
    <span className="memo-current-title" title={title}>
      <StickyNote size={15} />
      {title}
    </span>
  );
}

export function MemoView() {
  const memos = useAppStore((state) => state.memos);
  const documents = useAppStore((state) => state.documents);
  const links = useAppStore((state) => state.links);
  const selectedMemoId = useAppStore((state) => state.selectedMemoId);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const createMemo = useAppStore((state) => state.createMemo);
  const deleteMemo = useAppStore((state) => state.deleteMemo);
  const openDocument = useAppStore((state) => state.openDocument);
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Memo | null>(null);
  const suppressUnmountSaveRef = useRef(false);
  const viewReady = useViewReady();

  useEffect(() => {
    if (memos.some((memo) => memo.id === selectedMemoId)) return;
    setSelectedMemo(memos[0]?.id ?? null);
  }, [memos, selectedMemoId, setSelectedMemo]);

  const filteredMemos = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return memos;
    return memos.filter((memo) =>
      [
        getMemoTitle(memo),
        memo.content,
        markdownToPlainText(memo.content),
        ...memo.tags,
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
  }, [memos, query]);

  const selectedMemo =
    memos.find((memo) => memo.id === selectedMemoId) ?? null;
  const backlinks = useMemo(() => {
    if (!selectedMemo) return [];
    const sourceIds = new Set(
      links
        .filter(
          (link) =>
            link.targetType === "memo" && link.targetId === selectedMemo.id,
        )
        .map((link) => link.sourceDocId),
    );
    return documents.filter(
      (doc) => sourceIds.has(doc.id) && !doc.isDeleted,
    );
  }, [documents, links, selectedMemo]);

  const handleCreate = async () => {
    await flushPendingEditors();
    setQuery("");
    await createMemo({ title: "", content: "", tags: [] });
  };

  const handleSelectMemo = (id: string) => {
    if (id === selectedMemoId) return;
    void flushPendingEditors().finally(() => setSelectedMemo(id));
  };

  return (
    <div className="memo-view">
      <header className="document-topbar memo-topbar">
        <div className="topbar-left">
          <NotebookPen size={16} />
          <span className="library-topbar-title">小记</span>
          <span className="topbar-count">{memos.length}</span>
        </div>
        <div className="memo-topbar-hint">
          轻量记录想法，文档中可通过 <kbd>/</kbd> 引用
        </div>
      </header>

      <div className="memo-workspace">
        <aside className="memo-list-panel">
          <div className="memo-list-heading">
            <div>
              <strong>全部小记</strong>
              <span>{filteredMemos.length} 条</span>
            </div>
            <button
              type="button"
              className="button primary small"
              onClick={() => void handleCreate()}
            >
              <Plus size={14} />
              新建
            </button>
          </div>
          <div className="memo-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索标题、正文或标签"
              aria-label="搜索小记"
              spellCheck={false}
            />
          </div>

          <div className="memo-list">
            {filteredMemos.map((memo) => {
              const active = memo.id === selectedMemoId;
              return (
                <button
                  key={memo.id}
                  type="button"
                  className={cn("memo-list-item", active && "active")}
                  onClick={() => handleSelectMemo(memo.id)}
                >
                  <span className="memo-list-item-head">
                    <strong>{getMemoTitle(memo)}</strong>
                    {memo.isPinned && <Pin size={12} />}
                  </span>
                  <span className="memo-list-excerpt">
                    {makeExcerpt(
                      markdownToPlainText(memo.content) || "空白小记",
                      78,
                    )}
                  </span>
                  <span className="memo-list-meta">
                    <span>{formatRelativeTime(memo.updatedAt)}</span>
                    {memo.tags.slice(0, 2).map((tag) => (
                      <em key={tag}>#{tag}</em>
                    ))}
                  </span>
                </button>
              );
            })}
            {!filteredMemos.length && (
              <div className="memo-list-empty">
                <Search size={20} />
                <span>没有匹配的小记</span>
              </div>
            )}
          </div>
        </aside>

        <main className="memo-main-panel">
          {selectedMemo ? (
            viewReady ? (
              <div className="view-content-reveal">
                <MemoEditor
                  key={selectedMemo.id}
                  memo={selectedMemo}
                  backlinks={backlinks}
                  onOpenDocument={(id) => void openDocument(id)}
                  suppressUnmountSaveRef={suppressUnmountSaveRef}
                  onRequestDelete={() => setConfirmDelete(selectedMemo)}
                />
              </div>
            ) : (
              <MemoEditorSkeleton />
            )
          ) : (
            <div className="memo-empty-state">
              <div className="empty-state-icon">
                <StickyNote size={26} />
              </div>
              <h2>用一条小记开始记录</h2>
              <p>小记适合保存临时想法、写作素材和待整理片段。</p>
              <button
                type="button"
                className="button primary"
                onClick={() => void handleCreate()}
              >
                <Plus size={15} />
                新建小记
              </button>
            </div>
          )}
        </main>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={`删除小记“${getMemoTitle(confirmDelete)}”？`}
          message="删除后这条小记会从本机移除，文档中已经插入的引用会保留标题快照。"
          confirmLabel="删除小记"
          tone="danger"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            suppressUnmountSaveRef.current = true;
            void deleteMemo(target.id).finally(() => {
              suppressUnmountSaveRef.current = false;
            });
          }}
        />
      )}
    </div>
  );
}
