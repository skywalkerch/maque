import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Check,
  CornerDownLeft,
  Hash,
  Link2,
  LoaderCircle,
  NotebookPen,
  Pencil,
  Pin,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from "./ui/icons";
import {
  cn,
  formatDateTime,
  formatRelativeTime,
  getMemoTitle,
} from "../lib/utils";
import { useAppStore } from "../store/useAppStore";
import type { DocumentSummary, Memo, SaveStatus } from "../types";
import { ConfirmDialog } from "./ui/Modal";
import {
  MemoRichEditor,
  type MemoRichEditorHandle,
} from "./memo/MemoRichEditor";
import {
  markdownToHtml,
  markdownToPlainText,
  sanitizeEditorHtml,
} from "../lib/markdown";
import { extractMemoTags } from "../lib/memoTags";
import {
  flushPendingEditors,
  registerPendingFlush,
} from "../editor/bridge";

function collectMemoTags(memo: Memo) {
  return Array.from(
    new Set([
      ...extractMemoTags(memo.content),
      ...memo.tags.map((tag) => tag.replace(/^#/, "").trim()).filter(Boolean),
    ]),
  ).slice(0, 12);
}

function dateGroupKey(timestamp: number) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateGroupLabel(key: string) {
  const today = new Date();
  const todayKey = dateGroupKey(today.getTime());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (key === todayKey) return "今天";
  if (key === dateGroupKey(yesterday.getTime())) return "昨天";
  const [year, month, day] = key.split("-");
  return Number(year) === today.getFullYear()
    ? `${Number(month)} 月 ${Number(day)} 日`
    : `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
}

function MemoCardMarkdown({ content }: { content: string }) {
  const html = useMemo(
    () => sanitizeEditorHtml(markdownToHtml(content)),
    [content],
  );
  return (
    <div
      className="memo-card-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function MemoQuickCapture({
  onCreated,
}: {
  onCreated: (memo: Memo) => void;
}) {
  const createMemo = useAppStore((state) => state.createMemo);
  const showToast = useAppStore((state) => state.showToast);
  const [markdown, setMarkdown] = useState("");
  const [editorKey, setEditorKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef<MemoRichEditorHandle | null>(null);
  const markdownRef = useRef("");
  const composingRef = useRef(false);
  const tags = useMemo(() => extractMemoTags(markdown), [markdown]);

  const submit = useCallback(async () => {
    if (saving || composingRef.current) return;
    editorRef.current?.flushPendingChange();
    const content = (
      editorRef.current?.getMarkdown() ?? markdownRef.current
    ).trim();
    if (!content) {
      editorRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      await flushPendingEditors();
      const memo = await createMemo({
        title: "",
        content,
        tags: extractMemoTags(content),
      });
      if (!memo) return;
      markdownRef.current = "";
      setMarkdown("");
      setEditorKey((value) => value + 1);
      onCreated(memo);
      showToast("小记已记录", "success");
      window.setTimeout(() => editorRef.current?.focus(), 60);
    } finally {
      setSaving(false);
    }
  }, [createMemo, onCreated, saving, showToast]);

  return (
    <section
      className="memo-capture-card"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
          event.preventDefault();
          void submit();
        }
      }}
    >
      <div className="memo-capture-head">
        <div className="memo-capture-title">
          <span className="memo-capture-mark">
            <StickyNote size={17} />
          </span>
          <div>
            <strong>记下此刻的想法</strong>
            <small>支持 Markdown 快捷输入，用 #标签 自由归类</small>
          </div>
        </div>
        <button
          type="button"
          className="button primary small"
          onClick={() => void submit()}
          disabled={!markdown.trim() || saving}
        >
          {saving ? (
            <LoaderCircle size={14} className="spin" />
          ) : (
            <Plus size={14} />
          )}
          记录
        </button>
      </div>
      <div className="memo-capture-editor">
        <MemoRichEditor
          key={editorKey}
          ref={editorRef}
          initialMarkdown=""
          autoFocus
          onChange={(nextMarkdown) => {
            markdownRef.current = nextMarkdown;
            setMarkdown(nextMarkdown);
          }}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
        />
      </div>
      <div className="memo-capture-footer">
        <div className="memo-capture-tags">
          {tags.length ? (
            tags.map((tag) => (
              <span key={tag} className="memo-tag-chip">
                #{tag}
              </span>
            ))
          ) : (
            <span className="memo-capture-tag-hint">
              <Hash size={13} />
              在正文中输入 #标签，例如 #灵感 #待整理
            </span>
          )}
        </div>
        <span className="memo-capture-shortcut">
          <CornerDownLeft size={13} />
          Ctrl / ⌘ + Enter 记录
        </span>
      </div>
    </section>
  );
}

function MemoEditCard({
  memo,
  backlinks,
  onDone,
}: {
  memo: Memo;
  backlinks: DocumentSummary[];
  onDone: () => void;
}) {
  const saveMemo = useAppStore((state) => state.saveMemo);
  const patchMemoLocal = useAppStore((state) => state.patchMemoLocal);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const editorRef = useRef<MemoRichEditorHandle | null>(null);
  const contentRef = useRef(memo.content);
  const revisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const composingRef = useRef(false);
  const mountedRef = useRef(true);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const flush = useCallback(async () => {
    editorRef.current?.flushPendingChange();
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (composingRef.current) return;
    for (;;) {
      const target = revisionRef.current;
      if (target <= savedRevisionRef.current) {
        if (mountedRef.current) setStatus("saved");
        return;
      }
      if (inFlightRef.current) {
        await inFlightRef.current.catch(() => undefined);
        continue;
      }
      const latest =
        editorRef.current?.getMarkdown() ?? contentRef.current.trim();
      const extracted = extractMemoTags(latest);
      if (mountedRef.current) setStatus("saving");
      let failed = false;
      const task = saveMemo({
        id: memo.id,
        title: memo.title,
        content: latest,
        tags: extracted.length ? extracted : memo.tags,
      })
        .then((saved) => {
          if (!saved) {
            failed = true;
            if (mountedRef.current) setStatus("error");
            return;
          }
          savedRevisionRef.current = target;
          if (mountedRef.current) {
            setStatus(revisionRef.current === target ? "saved" : "dirty");
          }
        })
        .finally(() => {
          if (inFlightRef.current === task) inFlightRef.current = null;
        });
      inFlightRef.current = task;
      await task;
      if (failed || revisionRef.current <= savedRevisionRef.current) return;
    }
  }, [memo.id, memo.tags, memo.title, saveMemo]);

  flushRef.current = flush;

  useEffect(
    () =>
      registerPendingFlush(() => flushRef.current()),
    [],
  );

  const scheduleSave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void flushRef.current();
    }, 700);
  }, []);

  const commit = useCallback(
    (nextContent: string) => {
      contentRef.current = nextContent;
      revisionRef.current += 1;
      setStatus("dirty");
      if (composingRef.current) return;
      const tags = extractMemoTags(nextContent);
      patchMemoLocal(memo.id, {
        content: nextContent,
        tags: tags.length ? tags : memo.tags,
      });
      scheduleSave();
    },
    [memo.id, memo.tags, patchMemoLocal, scheduleSave],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      editorRef.current?.flushPendingChange();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (
        !composingRef.current &&
        revisionRef.current > savedRevisionRef.current &&
        useAppStore.getState().memos.some((item) => item.id === memo.id)
      ) {
        void flushRef.current();
      }
    };
  }, [memo.id]);

  return (
    <article className="memo-card editing">
      <div className="memo-card-edit-head">
        <span className="memo-card-date">
          {formatDateTime(memo.createdAt)}
        </span>
        <div className="memo-card-edit-actions">
          <span
            className={cn(
              "memo-inline-status",
              status === "saving" && "saving",
              status === "error" && "error",
            )}
          >
            {status === "saving" ? (
              <>
                <LoaderCircle size={12} className="spin" />
                保存中
              </>
            ) : status === "error" ? (
              <>
                <AlertCircle size={12} />
                保存失败
              </>
            ) : (
              <>
                <Check size={12} />
                自动保存
              </>
            )}
          </span>
          <button
            type="button"
            className="button small"
            onClick={() => {
              void flushRef.current().then(onDone);
            }}
          >
            完成
          </button>
        </div>
      </div>
      <MemoRichEditor
        ref={editorRef}
        initialMarkdown={memo.content}
        autoFocus
        onChange={commit}
        onCompositionStart={() => {
          composingRef.current = true;
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
          }
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
          void flushRef.current();
        }}
      />
      {backlinks.length > 0 && (
        <div className="memo-card-backlinks">
          <Link2 size={12} />
          被 {backlinks.length} 篇文档引用
        </div>
      )}
    </article>
  );
}

function MemoCard({
  memo,
  backlinks,
  activeTag,
  onSelectTag,
  onEdit,
  onDelete,
  onOpenDocument,
}: {
  memo: Memo;
  backlinks: DocumentSummary[];
  activeTag: string;
  onSelectTag: (tag: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenDocument: (id: string) => void;
}) {
  const toggleMemoPin = useAppStore((state) => state.toggleMemoPin);
  const tags = collectMemoTags(memo);
  const plain = markdownToPlainText(memo.content);
  return (
    <article className={cn("memo-card", memo.isPinned && "pinned")}>
      <div className="memo-card-top">
        <span className="memo-card-date">
          {formatDateTime(memo.createdAt)}
          {memo.updatedAt > memo.createdAt + 60_000 && (
            <em> · 编辑于 {formatRelativeTime(memo.updatedAt)}</em>
          )}
        </span>
        <div className="memo-card-actions">
          <button
            type="button"
            className={cn("memo-card-action", memo.isPinned && "active")}
            onClick={() => void toggleMemoPin(memo.id)}
            title={memo.isPinned ? "取消置顶" : "置顶"}
            aria-label={memo.isPinned ? "取消置顶" : "置顶"}
          >
            <Pin size={14} fill={memo.isPinned ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className="memo-card-action"
            onClick={onEdit}
            title="编辑"
            aria-label="编辑"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            className="memo-card-action danger"
            onClick={onDelete}
            title="删除"
            aria-label="删除"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {memo.title.trim() && <h3>{memo.title}</h3>}
      {plain.trim() ? (
        <MemoCardMarkdown content={memo.content} />
      ) : (
        <p className="memo-card-empty-content">空白小记</p>
      )}
      {tags.length > 0 && (
        <div className="memo-card-tags">
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              className={cn("memo-tag-chip", activeTag === tag && "active")}
              onClick={() => onSelectTag(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
      {backlinks.length > 0 && (
        <div className="memo-card-backlinks">
          <Link2 size={12} />
          <span>
            被{" "}
            {backlinks.slice(0, 3).map((doc, index) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onOpenDocument(doc.id)}
              >
                {doc.title || "无标题文档"}
                {index < Math.min(backlinks.length, 3) - 1 ? "、" : ""}
              </button>
            ))}
            {backlinks.length > 3 ? ` 等 ${backlinks.length} 篇文档` : " 引用"}
          </span>
        </div>
      )}
    </article>
  );
}

export function MemoView() {
  const memos = useAppStore((state) => state.memos);
  const documents = useAppStore((state) => state.documents);
  const links = useAppStore((state) => state.links);
  const deleteMemo = useAppStore((state) => state.deleteMemo);
  const openDocument = useAppStore((state) => state.openDocument);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Memo | null>(null);

  const tagStats = useMemo(() => {
    const counts = new Map<string, number>();
    memos.forEach((memo) => {
      collectMemoTags(memo).forEach((tag) => {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      });
    });
    return Array.from(counts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"),
    );
  }, [memos]);

  useEffect(() => {
    if (activeTag && !tagStats.some(([tag]) => tag === activeTag)) {
      setActiveTag("");
    }
  }, [activeTag, tagStats]);

  const filteredMemos = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return memos.filter((memo) => {
      const tags = collectMemoTags(memo);
      if (activeTag && !tags.includes(activeTag)) return false;
      if (!keyword) return true;
      return [
        getMemoTitle(memo),
        memo.content,
        markdownToPlainText(memo.content),
        ...tags,
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [activeTag, memos, query]);

  const groups = useMemo(() => {
    const map = new Map<string, Memo[]>();
    filteredMemos.forEach((memo) => {
      const key = dateGroupKey(memo.createdAt);
      const list = map.get(key);
      if (list) list.push(memo);
      else map.set(key, [memo]);
    });
    return Array.from(map.entries()).map(([key, items]) => ({
      key,
      label: dateGroupLabel(key),
      items,
    }));
  }, [filteredMemos]);

  const backlinksByMemo = useMemo(() => {
    const map = new Map<string, DocumentSummary[]>();
    const docById = new Map(
      documents.filter((doc) => !doc.isDeleted).map((doc) => [doc.id, doc]),
    );
    links
      .filter((link) => link.targetType === "memo")
      .forEach((link) => {
        const doc = docById.get(link.sourceDocId);
        if (!doc) return;
        const list = map.get(link.targetId) ?? [];
        if (!list.some((item) => item.id === doc.id)) list.push(doc);
        map.set(link.targetId, list);
      });
    return map;
  }, [documents, links]);

  return (
    <div className="memo-view memo-flow-view">
      <header className="document-topbar memo-topbar">
        <div className="topbar-left">
          <NotebookPen size={16} />
          <span className="library-topbar-title">小记</span>
          <span className="topbar-count">{memos.length}</span>
        </div>
        <div className="memo-flow-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索小记、正文或标签"
            aria-label="搜索小记"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="清空搜索"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </header>

      <div className="memo-flow-scroll">
        <div className="memo-flow-column">
          <MemoQuickCapture
            onCreated={() => {
              setQuery("");
              setActiveTag("");
            }}
          />

          <div className="memo-flow-toolbar">
            <div className="memo-tag-filter">
              <button
                type="button"
                className={cn("memo-tag-chip", !activeTag && "active")}
                onClick={() => setActiveTag("")}
              >
                全部 {memos.length}
              </button>
              {tagStats.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  className={cn(
                    "memo-tag-chip",
                    activeTag === tag && "active",
                  )}
                  onClick={() => setActiveTag(activeTag === tag ? "" : tag)}
                >
                  #{tag}
                  <small>{count}</small>
                </button>
              ))}
            </div>
            <span className="memo-flow-result-count">
              {filteredMemos.length} 条
            </span>
          </div>

          {!filteredMemos.length ? (
            <div className="memo-flow-empty">
              <span className="memo-flow-empty-icon">
                <StickyNote size={26} />
              </span>
              <h3>{memos.length ? "没有匹配的小记" : "从第一条小记开始"}</h3>
              <p>
                {memos.length
                  ? "换个关键词或标签试试，也可以在上方直接记录新的想法。"
                  : "随手记下灵感、片段和待办，用 #标签 自动归类，在文档中也能通过 / 引用。"}
              </p>
            </div>
          ) : (
            <div className="memo-timeline">
              {groups.map((group) => (
                <section key={group.key} className="memo-day-group">
                  <header className="memo-day-label">
                    <span>{group.label}</span>
                    <em>{group.items.length} 条</em>
                  </header>
                  <div className="memo-card-list">
                    {group.items.map((memo) =>
                      editingId === memo.id ? (
                        <MemoEditCard
                          key={memo.id}
                          memo={memo}
                          backlinks={backlinksByMemo.get(memo.id) ?? []}
                          onDone={() => setEditingId(null)}
                        />
                      ) : (
                        <MemoCard
                          key={memo.id}
                          memo={memo}
                          backlinks={backlinksByMemo.get(memo.id) ?? []}
                          activeTag={activeTag}
                          onSelectTag={(tag) =>
                            setActiveTag(activeTag === tag ? "" : tag)
                          }
                          onEdit={() => setEditingId(memo.id)}
                          onDelete={() => setConfirmDelete(memo)}
                          onOpenDocument={(id) => void openDocument(id)}
                        />
                      ),
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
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
            void deleteMemo(target.id);
          }}
        />
      )}
    </div>
  );
}
