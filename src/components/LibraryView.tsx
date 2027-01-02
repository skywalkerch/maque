import { useMemo, useState } from "react";
import {
  ArchiveRestore,
  BookOpen,
  ChevronRight,
  Clock3,
  Database,
  FilePlus2,
  FileUp,
  FolderOpen,
  FolderPlus,
  Network,
  Pin,
  Plus,
  Search,
  Star,
  StickyNote,
  Trash2,
} from "./ui/icons";
import {
  formatCount,
  formatDateTime,
  formatRelativeTime,
} from "../lib/utils";
import { importMarkdownAsDocument } from "../lib/importExport";
import { useLocalPreviewStore } from "../lib/localPreview";
import { useAppStore } from "../store/useAppStore";
import type { DocumentSummary } from "../types";
import { cn } from "../lib/utils";
import { AppIcon } from "./ui/Icon";
import { ConfirmDialog } from "./ui/Modal";
import { useDisabledPlugins } from "../plugins/hooks";
import { isPluginEnabled } from "../plugins/registry";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function currentDateLabel() {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(new Date());
  } catch {
    return "";
  }
}

function DocListRow({
  doc,
  trash,
  onRestore,
  onDelete,
  subtreeCount,
}: {
  doc: DocumentSummary;
  trash?: boolean;
  onRestore?: () => void;
  onDelete?: () => void;
  subtreeCount?: number;
}) {
  const openDocument = useAppStore((state) => state.openDocument);
  const toggleStar = useAppStore((state) => state.toggleStar);
  const togglePin = useAppStore((state) => state.togglePin);
  return (
    <div
      className={cn("library-doc-row", trash && "is-trash")}
      role="button"
      tabIndex={0}
      onClick={() => {
        if (!trash) void openDocument(doc.id);
      }}
      onKeyDown={(event) => {
        if (
          !trash &&
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          event.keyCode !== 229
        ) {
          void openDocument(doc.id);
        }
      }}
    >
      <span className="library-doc-icon">
        <AppIcon name={doc.icon} size={18} />
      </span>
      <div className="library-doc-main">
        <div className="library-doc-title-line">
          <strong>{doc.title || "无标题文档"}</strong>
          {doc.isPinned && !trash && (
            <span className="doc-pill pin">
              <Pin size={10} />
              置顶
            </span>
          )}
        </div>
        <p>{doc.excerpt || "暂无正文内容"}</p>
        <div className="library-doc-meta">
          <span>{doc.bookName}</span>
          <span className="dot" />
          <span>{formatCount(doc.wordCount)}</span>
          <span className="dot" />
          <span>
            {trash && doc.deletedAt
              ? `删除于 ${formatDateTime(doc.deletedAt)}`
              : `更新于 ${formatRelativeTime(doc.updatedAt)}`}
          </span>
          {subtreeCount && subtreeCount > 1 && (
            <>
              <span className="dot" />
              <span>含 {subtreeCount - 1} 篇子文档</span>
            </>
          )}
        </div>
      </div>
      <div className="library-doc-actions" onClick={(event) => event.stopPropagation()}>
        {trash ? (
          <>
            <button
              type="button"
              className="button small"
              onClick={onRestore}
              title="恢复文档"
            >
              <ArchiveRestore size={14} />
              恢复
            </button>
            <button
              type="button"
              className="button small danger-ghost"
              onClick={onDelete}
              title="永久删除"
            >
              <Trash2 size={14} />
              永久删除
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={cn(
                "icon-button subtle",
                doc.isPinned && "active",
              )}
              onClick={() => void togglePin(doc.id)}
              title={doc.isPinned ? "取消置顶" : "置顶"}
              aria-label={doc.isPinned ? "取消置顶" : "置顶"}
            >
              <Pin size={15} fill={doc.isPinned ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className={cn(
                "icon-button subtle",
                doc.isStarred && "starred",
              )}
              onClick={() => void toggleStar(doc.id)}
              title={doc.isStarred ? "取消收藏" : "收藏"}
              aria-label={doc.isStarred ? "取消收藏" : "收藏"}
            >
              <Star size={15} fill={doc.isStarred ? "currentColor" : "none"} />
            </button>
            <ChevronRight size={16} className="row-arrow" />
          </>
        )}
      </div>
    </div>
  );
}

function EmptyLibrary({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="library-empty">
      <div className="empty-state-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function LibraryView() {
  const navigation = useAppStore((state) => state.navigation);
  const workspace = useAppStore((state) => state.workspace);
  const books = useAppStore((state) => state.books);
  const documents = useAppStore((state) => state.documents);
  const memos = useAppStore((state) => state.memos);
  const dataTables = useAppStore((state) => state.dataTables);
  const activeBookId = useAppStore((state) => state.activeBookId);
  const setActiveBook = useAppStore((state) => state.setActiveBook);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const openDocument = useAppStore((state) => state.openDocument);
  const createDocument = useAppStore((state) => state.createDocument);
  const restoreDocument = useAppStore((state) => state.restoreDocument);
  const deletePermanently = useAppStore(
    (state) => state.deletePermanently,
  );
  const disabledPlugins = useDisabledPlugins();
  const memoEnabled = isPluginEnabled("memos", disabledPlugins);
  const databaseEnabled = isPluginEnabled("databases", disabledPlugins);
  const graphEnabled = isPluginEnabled("graph", disabledPlugins);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "one" | "all";
    id?: string;
    title?: string;
  } | null>(null);

  const activeDocs = useMemo(
    () => documents.filter((doc) => !doc.isDeleted),
    [documents],
  );
  const recentDocs = useMemo(
    () =>
      [...activeDocs].sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          b.updatedAt - a.updatedAt,
      ),
    [activeDocs],
  );
  const favoriteDocs = useMemo(
    () =>
      activeDocs
        .filter((doc) => doc.isStarred)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [activeDocs],
  );
  const deletedDocs = useMemo(
    () => documents.filter((doc) => doc.isDeleted),
    [documents],
  );
  const trashRoots = useMemo(() => {
    const deletedIds = new Set(deletedDocs.map((doc) => doc.id));
    return deletedDocs
      .filter((doc) => !doc.parentId || !deletedIds.has(doc.parentId))
      .sort(
        (a, b) => (b.deletedAt ?? b.updatedAt) - (a.deletedAt ?? a.updatedAt),
      );
  }, [deletedDocs]);

  const countSubtree = (rootId: string) => {
    const ids = new Set([rootId]);
    let changed = true;
    while (changed) {
      changed = false;
      deletedDocs.forEach((doc) => {
        if (doc.parentId && ids.has(doc.parentId) && !ids.has(doc.id)) {
          ids.add(doc.id);
          changed = true;
        }
      });
    }
    return ids.size;
  };

  const startImport = () => {
    const targetBook =
      (activeBookId && books.some((book) => book.id === activeBookId)
        ? activeBookId
        : books[0]?.id) ?? null;
    if (!targetBook) {
      setOverlay("create-book");
      return;
    }
    void importMarkdownAsDocument(targetBook);
  };

  const openBook = (bookId: string) => {
    setActiveBook(bookId);
    const bookDocs = recentDocs.filter((doc) => doc.bookId === bookId);
    const target =
      bookDocs.find((doc) => doc.parentId === null) ?? bookDocs[0] ?? null;
    if (target) {
      void openDocument(target.id);
    } else {
      void createDocument({
        bookId,
        title: "无标题文档",
        icon: "file-text",
      });
    }
  };

  const topTitle =
    navigation.type === "recent"
      ? "最近"
      : navigation.type === "favorites"
        ? "收藏"
        : navigation.type === "trash"
          ? "回收站"
          : "首页";

  return (
    <div className="library-view">
      <header className="document-topbar library-topbar">
        <div className="topbar-left">
          <span className="library-topbar-title">{topTitle}</span>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="library-search-trigger"
            onClick={() => setOverlay("search")}
          >
            <Search size={15} />
            <span>搜索文档</span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
      </header>

      <div className="library-scroll">
        {navigation.type === "home" && (
          <div className="library-container">
            <section className="home-hero">
              <div className="home-hero-copy">
                <span className="home-date">{currentDateLabel()}</span>
                <h1>
                  {greeting()}，欢迎回到{workspace?.name || "麻雀工作台"}
                </h1>
                <p>
                  沉淀想法、整理知识、记录进度。所有内容保存在本机，离线也能持续写作。
                </p>
              </div>
              <div className="home-hero-actions">
                <button
                  type="button"
                  className="button primary"
                  onClick={() => setOverlay("templates")}
                >
                  <FilePlus2 size={16} />
                  新建文档
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() => setOverlay("create-book")}
                >
                  <FolderPlus size={16} />
                  新建知识库
                </button>
                <button type="button" className="button" onClick={startImport}>
                  <FileUp size={16} />
                  导入文档
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    void useLocalPreviewStore.getState().pickAndOpen()
                  }
                >
                  <FolderOpen size={16} />
                  打开本地文档
                </button>
                {graphEnabled && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => setNavigation({ type: "graph" })}
                  >
                    <Network size={16} />
                    知识图谱
                  </button>
                )}
              </div>
            </section>

            <section className="home-stats">
              <button
                type="button"
                className="stat-card"
                onClick={() => setNavigation({ type: "recent" })}
              >
                <span className="stat-icon green">
                  <BookOpen size={19} />
                </span>
                <div>
                  <strong>{activeDocs.length}</strong>
                  <span>全部文档</span>
                </div>
              </button>
              <button
                type="button"
                className="stat-card"
                onClick={() => setNavigation({ type: "books" })}
              >
                <span className="stat-icon blue">
                  <FolderPlus size={19} />
                </span>
                <div>
                  <strong>{books.length}</strong>
                  <span>知识库</span>
                </div>
              </button>
              {memoEnabled && (
                <button
                  type="button"
                  className="stat-card"
                  onClick={() => setNavigation({ type: "memos" })}
                >
                  <span className="stat-icon green">
                    <StickyNote size={19} />
                  </span>
                  <div>
                    <strong>{memos.length}</strong>
                    <span>小记</span>
                  </div>
                </button>
              )}
              {databaseEnabled && (
                <button
                  type="button"
                  className="stat-card"
                  onClick={() => setNavigation({ type: "databases" })}
                >
                  <span className="stat-icon blue">
                    <Database size={19} />
                  </span>
                  <div>
                    <strong>{dataTables.length}</strong>
                    <span>多维表格</span>
                  </div>
                </button>
              )}
              <button
                type="button"
                className="stat-card"
                onClick={() => setNavigation({ type: "favorites" })}
              >
                <span className="stat-icon amber">
                  <Star size={19} />
                </span>
                <div>
                  <strong>{favoriteDocs.length}</strong>
                  <span>我的收藏</span>
                </div>
              </button>
              <button
                type="button"
                className="stat-card"
                onClick={() => setNavigation({ type: "trash" })}
              >
                <span className="stat-icon gray">
                  <Trash2 size={19} />
                </span>
                <div>
                  <strong>{deletedDocs.length}</strong>
                  <span>回收站</span>
                </div>
              </button>
            </section>

            {recentDocs.some((doc) => doc.isPinned) && (
              <section className="library-section">
                <div className="library-section-heading">
                  <div>
                    <h2>
                      <Pin size={17} />
                      置顶文档
                    </h2>
                  </div>
                </div>
                <div className="pinned-grid">
                  {recentDocs
                    .filter((doc) => doc.isPinned)
                    .slice(0, 6)
                    .map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        className="pinned-card"
                        onClick={() => void openDocument(doc.id)}
                      >
                        <span className="pinned-icon">
                          <AppIcon name={doc.icon} size={18} />
                        </span>
                        <span>
                          <strong>{doc.title}</strong>
                          <small>
                            {doc.bookName} · {formatRelativeTime(doc.updatedAt)}
                          </small>
                        </span>
                      </button>
                    ))}
                </div>
              </section>
            )}

            <div className="home-columns">
              <section className="library-section home-recent">
                <div className="library-section-heading">
                  <div>
                    <h2>
                      <Clock3 size={17} />
                      最近文档
                    </h2>
                    <p>继续你上次的写作进度</p>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setNavigation({ type: "recent" })}
                  >
                    查看全部
                    <ChevronRight size={14} />
                  </button>
                </div>
                {recentDocs.length ? (
                  <div className="library-doc-list">
                    {recentDocs.slice(0, 7).map((doc) => (
                      <DocListRow key={doc.id} doc={doc} />
                    ))}
                  </div>
                ) : (
                  <EmptyLibrary
                    icon={<FilePlus2 size={24} />}
                    title="还没有文档"
                    description="从模板创建第一篇文档，开始记录你的想法。"
                    action={
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => setOverlay("templates")}
                      >
                        <Plus size={15} />
                        新建文档
                      </button>
                    }
                  />
                )}
              </section>

              <section className="library-section home-books">
                <div className="library-section-heading">
                  <div>
                    <h2>
                      <FolderPlus size={17} />
                      知识库
                    </h2>
                    <p>按主题整理你的内容</p>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setNavigation({ type: "books" })}
                  >
                    全部知识库
                    <ChevronRight size={14} />
                  </button>
                </div>
                <div className="home-book-grid">
                  {books.map((book) => {
                    const count = activeDocs.filter(
                      (doc) => doc.bookId === book.id,
                    ).length;
                    return (
                      <button
                        key={book.id}
                        type="button"
                        className="home-book-card"
                        onClick={() => openBook(book.id)}
                      >
                        <span
                          className="home-book-icon"
                          style={{
                            color: book.color,
                            backgroundColor: `${book.color}18`,
                          }}
                        >
                          <AppIcon name={book.icon} size={21} />
                        </span>
                        <span className="home-book-copy">
                          <strong>{book.name}</strong>
                          <span>{book.description || "暂无描述"}</span>
                          <small>{count} 篇文档</small>
                        </span>
                        <ChevronRight size={15} className="row-arrow" />
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="home-book-card add-book"
                    onClick={() => setOverlay("create-book")}
                  >
                    <span className="home-book-icon">
                      <Plus size={21} />
                    </span>
                    <span className="home-book-copy">
                      <strong>新建知识库</strong>
                      <span>创建一个新的内容空间</span>
                    </span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {navigation.type === "recent" && (
          <div className="library-container narrow">
            <div className="list-page-heading">
              <div>
                <h1>最近</h1>
                <p>按最近编辑时间排序的全部文档</p>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={() => setOverlay("templates")}
              >
                <FilePlus2 size={15} />
                新建文档
              </button>
            </div>
            {recentDocs.length ? (
              <div className="library-doc-list">
                {recentDocs.map((doc) => (
                  <DocListRow key={doc.id} doc={doc} />
                ))}
              </div>
            ) : (
              <EmptyLibrary
                icon={<Clock3 size={25} />}
                title="暂无最近文档"
                description="创建或打开一篇文档后，它会出现在这里。"
              />
            )}
          </div>
        )}

        {navigation.type === "favorites" && (
          <div className="library-container narrow">
            <div className="list-page-heading">
              <div>
                <h1>收藏</h1>
                <p>你标记为收藏的文档会集中显示在这里</p>
              </div>
              <button
                type="button"
                className="button"
                onClick={() => setNavigation({ type: "recent" })}
              >
                浏览全部文档
              </button>
            </div>
            {favoriteDocs.length ? (
              <div className="library-doc-list">
                {favoriteDocs.map((doc) => (
                  <DocListRow key={doc.id} doc={doc} />
                ))}
              </div>
            ) : (
              <EmptyLibrary
                icon={<Star size={25} />}
                title="还没有收藏文档"
                description="在文档页右上角点击星标，把常用内容放到这里。"
                action={
                  <button
                    type="button"
                    className="button"
                    onClick={() => setNavigation({ type: "recent" })}
                  >
                    查看最近文档
                  </button>
                }
              />
            )}
          </div>
        )}

        {navigation.type === "trash" && (
          <div className="library-container narrow">
            <div className="list-page-heading">
              <div>
                <h1>回收站</h1>
                <p>
                  已删除的文档会保留在本机，恢复文档时会一并恢复其子文档
                </p>
              </div>
              {trashRoots.length > 0 && (
                <button
                  type="button"
                  className="button danger-ghost"
                  onClick={() => setConfirmDelete({ kind: "all" })}
                >
                  <Trash2 size={15} />
                  清空回收站
                </button>
              )}
            </div>
            {trashRoots.length ? (
              <div className="library-doc-list">
                {trashRoots.map((doc) => (
                  <DocListRow
                    key={doc.id}
                    doc={doc}
                    trash
                    subtreeCount={countSubtree(doc.id)}
                    onRestore={() => void restoreDocument(doc.id)}
                    onDelete={() =>
                      setConfirmDelete({
                        kind: "one",
                        id: doc.id,
                        title: doc.title,
                      })
                    }
                  />
                ))}
              </div>
            ) : (
              <EmptyLibrary
                icon={<Trash2 size={25} />}
                title="回收站是空的"
                description="移入回收站的文档会显示在这里，可随时恢复。"
              />
            )}
          </div>
        )}
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={
            confirmDelete.kind === "all"
              ? "清空回收站？"
              : `永久删除“${confirmDelete.title}”？`
          }
          message="此操作无法撤销，文档内容及对应的历史版本都会被从本机数据库中移除。"
          confirmLabel="永久删除"
          tone="danger"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const action = confirmDelete;
            setConfirmDelete(null);
            if (action.kind === "all") {
              trashRoots.forEach((doc) => {
                void deletePermanently(doc.id);
              });
            } else if (action.id) {
              void deletePermanently(action.id);
            }
          }}
        />
      )}
    </div>
  );
}
