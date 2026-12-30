import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  FilePlus2,
  LayoutGrid,
  Pencil,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import {
  formatCount,
  formatRelativeTime,
  cn,
} from "../lib/utils";
import { useAppStore } from "../store/useAppStore";
import type { Book, DocumentSummary } from "../types";
import { AppIcon, BOOK_COLORS, BOOK_ICON_CHOICES } from "./ui/Icon";
import { ConfirmDialog, Modal } from "./ui/Modal";

function flattenBookDocuments(
  documents: DocumentSummary[],
  bookId: string,
) {
  const active = documents.filter(
    (doc) => !doc.isDeleted && doc.bookId === bookId,
  );
  const result: Array<{ doc: DocumentSummary; depth: number }> = [];
  const visit = (parentId: string | null, depth: number) => {
    active
      .filter((doc) => doc.parentId === parentId)
      .sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          a.sortOrder - b.sortOrder ||
          a.createdAt - b.createdAt,
      )
      .forEach((doc) => {
        result.push({ doc, depth });
        visit(doc.id, depth + 1);
      });
  };
  visit(null, 0);
  return result;
}

function EditBookModal({
  book,
  onClose,
}: {
  book: Book;
  onClose: () => void;
}) {
  const updateBook = useAppStore((state) => state.updateBook);
  const [name, setName] = useState(book.name);
  const [description, setDescription] = useState(book.description);
  const [icon, setIcon] = useState(book.icon);
  const [color, setColor] = useState(book.color);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      setError("请输入知识库名称");
      return;
    }
    if (saving) return;
    setSaving(true);
    const ok = await updateBook({
      id: book.id,
      name: name.trim(),
      description: description.trim(),
      icon,
      color,
    });
    if (ok) onClose();
    else setSaving(false);
  };

  return (
    <Modal
      title="编辑知识库"
      subtitle="更新名称、简介、图标和主题色"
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
            disabled={saving}
          >
            {saving ? "正在保存…" : "保存修改"}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <div className="book-create-preview">
          <span
            className="book-preview-icon"
            style={{ color, backgroundColor: `${color}18` }}
          >
            <AppIcon name={icon} size={24} />
          </span>
          <div>
            <strong>{name.trim() || "知识库名称"}</strong>
            <span>{description.trim() || "知识库描述"}</span>
          </div>
        </div>
        <label className="field">
          <span>名称</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            placeholder="知识库名称"
            maxLength={40}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </label>
        <label className="field">
          <span>描述</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="简单说明这个知识库的用途（可选）"
            rows={2}
            maxLength={120}
          />
        </label>
        <div className="field">
          <span>图标</span>
          <div className="icon-choice-grid">
            {BOOK_ICON_CHOICES.map((choice) => (
              <button
                key={choice.name}
                type="button"
                className={cn(icon === choice.name && "active")}
                onClick={() => setIcon(choice.name)}
                title={choice.label}
              >
                <AppIcon name={choice.name} size={18} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>主题色</span>
          <div className="color-choice-row">
            {BOOK_COLORS.map((item) => (
              <button
                key={item}
                type="button"
                className={cn("color-choice", color === item && "active")}
                style={{ backgroundColor: item }}
                onClick={() => setColor(item)}
                aria-label={`选择颜色 ${item}`}
              >
                {color === item && <Check size={13} />}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}

export function KnowledgeBaseView() {
  const navigation = useAppStore((state) => state.navigation);
  const books = useAppStore((state) => state.books);
  const documents = useAppStore((state) => state.documents);
  const openDocument = useAppStore((state) => state.openDocument);
  const createDocument = useAppStore((state) => state.createDocument);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const setActiveBook = useAppStore((state) => state.setActiveBook);
  const deleteBook = useAppStore((state) => state.deleteBook);
  const togglePin = useAppStore((state) => state.togglePin);
  const toggleStar = useAppStore((state) => state.toggleStar);
  const [query, setQuery] = useState("");
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Book | null>(null);

  const selectedBookId =
    navigation.type === "books" ? navigation.bookId ?? null : null;
  const selectedBook =
    books.find((book) => book.id === selectedBookId) ?? null;

  useEffect(() => {
    if (selectedBookId && !selectedBook) {
      setNavigation({ type: "books" });
    }
  }, [selectedBook, selectedBookId, setNavigation]);

  const documentCounts = useMemo(() => {
    const active = new Map<string, number>();
    const all = new Map<string, number>();
    documents.forEach((doc) => {
      all.set(doc.bookId, (all.get(doc.bookId) ?? 0) + 1);
      if (!doc.isDeleted) {
        active.set(doc.bookId, (active.get(doc.bookId) ?? 0) + 1);
      }
    });
    return { active, all };
  }, [documents]);

  const bookLatestUpdate = useMemo(() => {
    const map = new Map<string, number>();
    documents.forEach((doc) => {
      if (doc.isDeleted) return;
      map.set(doc.bookId, Math.max(map.get(doc.bookId) ?? 0, doc.updatedAt));
    });
    return map;
  }, [documents]);

  const filteredBooks = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return books;
    return books.filter((book) =>
      [book.name, book.description].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [books, query]);

  const bookDocuments = useMemo(
    () =>
      selectedBook
        ? flattenBookDocuments(documents, selectedBook.id)
        : [],
    [documents, selectedBook],
  );

  if (selectedBook) {
    const activeCount = documentCounts.active.get(selectedBook.id) ?? 0;
    const totalCount = documentCounts.all.get(selectedBook.id) ?? 0;
    const latest = bookLatestUpdate.get(selectedBook.id) ?? selectedBook.updatedAt;
    const canDelete = totalCount === 0;

    return (
      <div className="knowledge-view">
        <header className="document-topbar knowledge-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="knowledge-back"
              onClick={() => setNavigation({ type: "books" })}
            >
              <ArrowLeft size={15} />
              全部知识库
            </button>
            <ChevronRight size={13} className="breadcrumb-separator" />
            <span className="topbar-placeholder">{selectedBook.name}</span>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="topbar-icon-button"
              onClick={() => setEditingBook(selectedBook)}
              aria-label="编辑知识库"
              data-tooltip="编辑知识库信息"
            >
              <Pencil size={16} />
            </button>
            <span
              className="topbar-tooltip"
              data-tooltip={
                canDelete
                  ? "删除知识库"
                  : "知识库内仍有文档（含回收站），请先清空文档"
              }
            >
              <button
                type="button"
                className="topbar-icon-button danger-hover"
                disabled={!canDelete}
                onClick={() => setConfirmDelete(selectedBook)}
                aria-label="删除知识库"
              >
                <Trash2 size={16} />
              </button>
            </span>
            <span className="topbar-divider" />
            <button
              type="button"
              className="button primary small"
              onClick={() =>
                void createDocument({
                  bookId: selectedBook.id,
                  title: "无标题文档",
                  icon: "file-text",
                })
              }
            >
              <FilePlus2 size={14} />
              新建文档
            </button>
          </div>
        </header>

        <div className="library-scroll knowledge-scroll">
          <div className="library-container knowledge-container">
            <section
              className="kb-detail-hero"
              style={
                {
                  "--book-color": selectedBook.color,
                } as CSSProperties
              }
            >
              <span
                className="kb-detail-icon"
                style={{
                  color: selectedBook.color,
                  backgroundColor: `${selectedBook.color}18`,
                }}
              >
                <AppIcon name={selectedBook.icon} size={28} />
              </span>
              <div className="kb-detail-copy">
                <h1>{selectedBook.name}</h1>
                <p>{selectedBook.description || "这个知识库还没有简介。"}</p>
                <div className="kb-detail-meta">
                  <span>
                    <BookOpen size={14} />
                    {activeCount} 篇文档
                  </span>
                  <span>
                    <Clock3 size={14} />
                    更新于 {formatRelativeTime(latest)}
                  </span>
                </div>
              </div>
            </section>

            <section className="kb-documents-section">
              <div className="library-section-heading">
                <div>
                  <h2>知识库文档</h2>
                  <p>按目录层级排列，点击即可打开编辑</p>
                </div>
              </div>
              {bookDocuments.length ? (
                <div className="kb-doc-list">
                  {bookDocuments.map(({ doc, depth }) => (
                    <div
                      key={doc.id}
                      className="kb-doc-row"
                      style={{ paddingLeft: `${14 + depth * 22}px` }}
                    >
                      <button
                        type="button"
                        className="kb-doc-main"
                        onClick={() => void openDocument(doc.id)}
                      >
                        <span className="kb-doc-icon">
                          <AppIcon name={doc.icon} size={17} />
                        </span>
                        <span className="kb-doc-copy">
                          <strong>
                            {doc.title || "无标题文档"}
                            {doc.isPinned && (
                              <span className="doc-pill pin">
                                <Pin size={10} />
                                置顶
                              </span>
                            )}
                          </strong>
                          <small>{doc.excerpt || "暂无正文内容"}</small>
                        </span>
                        <span className="kb-doc-meta">
                          {formatCount(doc.wordCount)}
                        </span>
                      </button>
                      <div className="kb-doc-actions">
                        <button
                          type="button"
                          className="icon-button subtle"
                          onClick={() =>
                            void createDocument({
                              bookId: selectedBook.id,
                              parentId: doc.id,
                              title: "无标题文档",
                            })
                          }
                          aria-label="新建子文档"
                          data-tooltip="新建子文档"
                        >
                          <Plus size={14} />
                        </button>
                        <button
                          type="button"
                          className={cn(
                            "icon-button subtle",
                            doc.isPinned && "active",
                          )}
                          onClick={() => void togglePin(doc.id)}
                          aria-label={doc.isPinned ? "取消置顶" : "置顶"}
                          data-tooltip={doc.isPinned ? "取消置顶" : "置顶"}
                        >
                          <Pin
                            size={14}
                            fill={doc.isPinned ? "currentColor" : "none"}
                          />
                        </button>
                        <button
                          type="button"
                          className={cn(
                            "icon-button subtle",
                            doc.isStarred && "starred",
                          )}
                          onClick={() => void toggleStar(doc.id)}
                          aria-label={doc.isStarred ? "取消收藏" : "收藏"}
                          data-tooltip={doc.isStarred ? "取消收藏" : "收藏"}
                        >
                          <Star
                            size={14}
                            fill={doc.isStarred ? "currentColor" : "none"}
                          />
                        </button>
                        <ChevronRight size={15} className="row-arrow" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="library-empty">
                  <div className="empty-state-icon">
                    <FilePlus2 size={24} />
                  </div>
                  <h3>这个知识库还是空的</h3>
                  <p>新建第一篇文档，开始整理这一主题下的内容。</p>
                  <button
                    type="button"
                    className="button primary"
                    onClick={() =>
                      void createDocument({
                        bookId: selectedBook.id,
                        title: "无标题文档",
                        icon: "file-text",
                      })
                    }
                  >
                    <Plus size={15} />
                    新建文档
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>

        {editingBook && (
          <EditBookModal
            book={editingBook}
            onClose={() => setEditingBook(null)}
          />
        )}
        {confirmDelete && (
          <ConfirmDialog
            title={`删除知识库“${confirmDelete.name}”？`}
            message="删除后知识库的名称、图标和设置会被移除，此操作无法撤销。"
            confirmLabel="删除知识库"
            tone="danger"
            onCancel={() => setConfirmDelete(null)}
            onConfirm={() => {
              const target = confirmDelete;
              setConfirmDelete(null);
              void deleteBook(target.id);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="knowledge-view">
      <header className="document-topbar knowledge-topbar">
        <div className="topbar-left">
          <span className="library-topbar-title">知识库</span>
          <span className="topbar-count">{books.length}</span>
        </div>
        <div className="topbar-right">
          <div className="knowledge-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索知识库"
              aria-label="搜索知识库"
              spellCheck={false}
            />
          </div>
          <button
            type="button"
            className="button primary small"
            onClick={() => setOverlay("create-book")}
          >
            <Plus size={15} />
            新建知识库
          </button>
        </div>
      </header>

      <div className="library-scroll knowledge-scroll">
        <div className="library-container knowledge-container">
          <div className="list-page-heading knowledge-heading">
            <div>
              <h1>全部知识库</h1>
              <p>在一个独立界面中管理知识库的目录、资料与设置</p>
            </div>
          </div>

          <div className="kb-grid">
            {filteredBooks.map((book) => {
              const count = documentCounts.active.get(book.id) ?? 0;
              const totalCount = documentCounts.all.get(book.id) ?? 0;
              const latest =
                bookLatestUpdate.get(book.id) ?? book.updatedAt;
              return (
                <article key={book.id} className="kb-card">
                  <button
                    type="button"
                    className="kb-card-main"
                    onClick={() => {
                      setActiveBook(book.id);
                      setNavigation({ type: "books", bookId: book.id });
                    }}
                  >
                    <span
                      className="kb-card-icon"
                      style={{
                        color: book.color,
                        backgroundColor: `${book.color}18`,
                      }}
                    >
                      <AppIcon name={book.icon} size={24} />
                    </span>
                    <span className="kb-card-copy">
                      <strong>{book.name}</strong>
                      <span>{book.description || "暂无描述"}</span>
                    </span>
                    <ChevronRight size={16} className="row-arrow" />
                  </button>
                  <div className="kb-card-footer">
                    <span>
                      <BookOpen size={13} />
                      {count} 篇文档
                    </span>
                    <span>
                      <Clock3 size={13} />
                      {formatRelativeTime(latest)}
                    </span>
                    <span className="kb-card-actions">
                      <button
                        type="button"
                        className="icon-button subtle"
                        onClick={() => setEditingBook(book)}
                        aria-label="编辑知识库"
                        data-tooltip="编辑知识库"
                      >
                        <Pencil size={14} />
                      </button>
                      <span
                        className="tooltip-anchor"
                        data-tooltip={
                          totalCount === 0
                            ? "删除知识库"
                            : "知识库内仍有文档（含回收站）"
                        }
                      >
                        <button
                          type="button"
                          className="icon-button subtle danger-hover"
                          disabled={totalCount > 0}
                          onClick={() => setConfirmDelete(book)}
                          aria-label="删除知识库"
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </span>
                  </div>
                </article>
              );
            })}
            <button
              type="button"
              className="kb-card kb-card-add"
              onClick={() => setOverlay("create-book")}
            >
              <span className="kb-card-icon">
                <Plus size={24} />
              </span>
              <span className="kb-card-copy">
                <strong>新建知识库</strong>
                <span>创建一个新的内容空间</span>
              </span>
            </button>
          </div>

          {!filteredBooks.length && (
            <div className="library-empty">
              <div className="empty-state-icon">
                <LayoutGrid size={24} />
              </div>
              <h3>没有匹配的知识库</h3>
              <p>换一个关键词，或新建一个知识库。</p>
              <button
                type="button"
                className="button"
                onClick={() => setQuery("")}
              >
                清空搜索
              </button>
            </div>
          )}
        </div>
      </div>

      {editingBook && (
        <EditBookModal
          book={editingBook}
          onClose={() => setEditingBook(null)}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`删除知识库“${confirmDelete.name}”？`}
          message="删除后知识库的名称、图标和设置会被移除，此操作无法撤销。"
          confirmLabel="删除知识库"
          tone="danger"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            void deleteBook(target.id);
          }}
        />
      )}
    </div>
  );
}
