import { AnimatePresence, motion } from "motion/react";
import { TWEEN_EXIT, TWEEN_FAST } from "../lib/motion";
import {
  BookPlus,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  FilePlus2,
  Home,
  LibraryBig,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Star,
  StickyNote,
  Trash2,
} from "./ui/icons";
import { useAppStore } from "../store/useAppStore";
import type { DocumentSummary } from "../types";
import { cn } from "../lib/utils";
import { AppIcon } from "./ui/Icon";
import { ThemeEmblem } from "./ui/ThemeEmblem";

function MiniRailContent() {
  const setSidebarCollapsed = useAppStore((state) => state.setSidebarCollapsed);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const navigation = useAppStore((state) => state.navigation);
  return (
    <div className="sidebar-rail-inner">
      <div className="rail-logo" title="麻雀文档">
        <ThemeEmblem />
      </div>
      <button
        type="button"
        className="rail-button"
        onClick={() => setSidebarCollapsed(false)}
        title="展开侧栏"
      >
        <PanelLeftOpen size={18} />
      </button>
      <div className="rail-divider" />
      <button
        type="button"
        className={cn("rail-button", navigation.type === "home" && "active")}
        onClick={() => setNavigation({ type: "home" })}
        title="首页"
      >
        <Home size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "books" && "active")}
        onClick={() => setNavigation({ type: "books" })}
        title="知识库"
      >
        <LibraryBig size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "memos" && "active")}
        onClick={() => setNavigation({ type: "memos" })}
        title="小记"
      >
        <StickyNote size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "databases" && "active")}
        onClick={() => setNavigation({ type: "databases" })}
        title="多维表格"
      >
        <Database size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "graph" && "active")}
        onClick={() => setNavigation({ type: "graph" })}
        title="知识图谱"
      >
        <Network size={18} />
      </button>
      <button
        type="button"
        className="rail-button"
        onClick={() => setOverlay("search")}
        title="搜索"
      >
        <Search size={18} />
      </button>
      <button
        type="button"
        className="rail-button"
        onClick={() => setOverlay("templates")}
        title="新建文档"
      >
        <Plus size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "recent" && "active")}
        onClick={() => setNavigation({ type: "recent" })}
        title="最近"
      >
        <Clock3 size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "favorites" && "active")}
        onClick={() => setNavigation({ type: "favorites" })}
        title="收藏"
      >
        <Star size={18} />
      </button>
      <button
        type="button"
        className={cn("rail-button", navigation.type === "trash" && "active")}
        onClick={() => setNavigation({ type: "trash" })}
        title="回收站"
      >
        <Trash2 size={18} />
      </button>
      <div className="rail-spacer" />
      <button
        type="button"
        className="rail-button"
        onClick={() => setOverlay("settings")}
        title="设置"
      >
        <Settings size={18} />
      </button>
      <div className="rail-avatar" title="本地工作台">
        麻
      </div>
    </div>
  );
}

function DocumentTree({
  bookId,
  parentId,
  depth,
  documents,
  expandedDocs,
  activeDocId,
}: {
  bookId: string;
  parentId: string | null;
  depth: number;
  documents: DocumentSummary[];
  expandedDocs: Record<string, boolean>;
  activeDocId: string | null;
}) {
  const openDocument = useAppStore((state) => state.openDocument);
  const toggleDoc = useAppStore((state) => state.toggleDoc);
  const children = documents
    .filter(
      (doc) =>
        !doc.isDeleted &&
        doc.bookId === bookId &&
        doc.parentId === parentId,
    )
    .sort(
      (a, b) =>
        Number(b.isPinned) - Number(a.isPinned) ||
        a.sortOrder - b.sortOrder ||
        a.createdAt - b.createdAt,
    );
  if (!children.length) return null;
  return (
    <div className="doc-tree-level">
      {children.map((doc) => {
        const hasChildren = documents.some(
          (item) =>
            !item.isDeleted &&
            item.bookId === doc.bookId &&
            item.parentId === doc.id,
        );
        const expanded = Boolean(expandedDocs[doc.id]);
        const active = activeDocId === doc.id;
        return (
          <div key={doc.id}>
            <div
              className={cn("doc-tree-row", active && "active")}
              style={{ paddingLeft: `${10 + depth * 15}px` }}
            >
              <button
                type="button"
                className={cn(
                  "tree-toggle",
                  !hasChildren && "tree-toggle-placeholder",
                )}
                onClick={(event) => {
                  event.stopPropagation();
                  if (hasChildren) toggleDoc(doc.id);
                }}
                tabIndex={hasChildren ? 0 : -1}
                aria-label={expanded ? "折叠子文档" : "展开子文档"}
              >
                {hasChildren &&
                  (expanded ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  ))}
              </button>
              <button
                type="button"
                className="doc-tree-main"
                onClick={() => void openDocument(doc.id)}
                title={doc.title}
              >
                <AppIcon name={doc.icon} size={15} className="doc-tree-icon" />
                <span className="doc-tree-title">{doc.title || "无标题文档"}</span>
                {doc.isPinned && <span className="tree-badge pin">置顶</span>}
                {doc.isStarred && <Star size={12} className="tree-star" />}
              </button>
            </div>
            {hasChildren && expanded && (
              <DocumentTree
                bookId={bookId}
                parentId={doc.id}
                depth={depth + 1}
                documents={documents}
                expandedDocs={expandedDocs}
                activeDocId={activeDocId}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Sidebar() {
  const sidebarCollapsed = useAppStore((state) => state.sidebarCollapsed);
  const workspace = useAppStore((state) => state.workspace);
  const books = useAppStore((state) => state.books);
  const documents = useAppStore((state) => state.documents);
  const activeBookId = useAppStore((state) => state.activeBookId);
  const expandedBooks = useAppStore((state) => state.expandedBooks);
  const expandedDocs = useAppStore((state) => state.expandedDocs);
  const navigation = useAppStore((state) => state.navigation);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const setSidebarCollapsed = useAppStore((state) => state.setSidebarCollapsed);
  const toggleBook = useAppStore((state) => state.toggleBook);
  const setActiveBook = useAppStore((state) => state.setActiveBook);
  const createDocument = useAppStore((state) => state.createDocument);

  const activeDocId = navigation.type === "doc" ? navigation.docId : null;
  const navItems = [
    { type: "home" as const, label: "首页", icon: Home },
    { type: "books" as const, label: "知识库", icon: LibraryBig },
    { type: "memos" as const, label: "小记", icon: StickyNote },
    { type: "databases" as const, label: "多维表格", icon: Database },
    { type: "graph" as const, label: "知识图谱", icon: Network },
    { type: "recent" as const, label: "最近", icon: Clock3 },
    { type: "favorites" as const, label: "收藏", icon: Star },
    { type: "trash" as const, label: "回收站", icon: Trash2 },
  ];

  const quickCreate = async (bookId: string) => {
    setActiveBook(bookId);
    await createDocument({
      bookId,
      title: "无标题文档",
      icon: "file-text",
    });
  };

  return (
    <aside className={cn("sidebar", sidebarCollapsed && "sidebar-rail")}>
      <AnimatePresence mode="wait" initial={false}>
        {sidebarCollapsed ? (
          <motion.div
            key="rail"
            className="sidebar-motion-layer"
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0, transition: TWEEN_FAST }}
            exit={{ opacity: 0, x: -3, transition: TWEEN_EXIT }}
          >
            <MiniRailContent />
          </motion.div>
        ) : (
          <motion.div
            key="full"
            className="sidebar-full-inner"
            initial={{ opacity: 0, x: 4 }}
            animate={{ opacity: 1, x: 0, transition: TWEEN_FAST }}
            exit={{ opacity: 0, x: 3, transition: TWEEN_EXIT }}
          >
      <div className="sidebar-top">
        <div className="workspace-identity">
          <ThemeEmblem className="workspace-logo" />
          <div>
            <strong>{workspace?.name || "麻雀工作台"}</strong>
            <span>本地离线知识库</span>
          </div>
        </div>
        <button
          type="button"
          className="icon-button subtle"
          onClick={() => setSidebarCollapsed(true)}
          title="收起侧栏"
          aria-label="收起侧栏"
        >
          <PanelLeftClose size={18} />
        </button>
      </div>

      <div className="sidebar-search-row">
        <button
          type="button"
          className="sidebar-search"
          onClick={() => setOverlay("search")}
        >
          <Search size={15} />
        <span>搜索内容</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button
          type="button"
          className="new-doc-button"
          onClick={() => setOverlay("templates")}
          title="新建文档"
        >
          <FilePlus2 size={17} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.type}
              type="button"
              className={cn(
                "sidebar-nav-item",
                navigation.type === item.type && "active",
              )}
              onClick={() => setNavigation({ type: item.type })}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-section-heading">
        <span>知识库</span>
        <div className="sidebar-heading-actions">
          <button
            type="button"
            className="sidebar-manage-link"
            onClick={() => setNavigation({ type: "books" })}
          >
            管理
          </button>
          <button
            type="button"
            className="icon-button subtle"
            onClick={() => setOverlay("create-book")}
            title="新建知识库"
            aria-label="新建知识库"
          >
            <BookPlus size={15} />
          </button>
        </div>
      </div>

      <div className="sidebar-books">
        {books.map((book) => {
          const expanded = Boolean(expandedBooks[book.id]);
          const count = documents.filter(
            (doc) => !doc.isDeleted && doc.bookId === book.id,
          ).length;
          const roots = documents.filter(
            (doc) =>
              !doc.isDeleted &&
              doc.bookId === book.id &&
              doc.parentId === null,
          );
          return (
            <section
              key={book.id}
              className={cn(
                "book-section",
                activeBookId === book.id && "current",
              )}
            >
              <div className="book-row">
                <button
                  type="button"
                  className="book-toggle"
                  onClick={() => toggleBook(book.id)}
                  aria-label={expanded ? "折叠知识库" : "展开知识库"}
                  title={expanded ? "折叠" : "展开"}
                >
                  {expanded ? (
                    <ChevronDown size={14} />
                  ) : (
                    <ChevronRight size={14} />
                  )}
                </button>
                <button
                  type="button"
                  className="book-main"
                  onClick={() => {
                    setActiveBook(book.id);
                    if (!expanded) toggleBook(book.id);
                  }}
                  title={book.description || book.name}
                >
                  <span
                    className="book-icon"
                    style={{ color: book.color, backgroundColor: `${book.color}18` }}
                  >
                    <AppIcon name={book.icon} size={15} />
                  </span>
                  <span className="book-name">{book.name}</span>
                  <span className="book-count">{count}</span>
                </button>
                <button
                  type="button"
                  className="book-add-button"
                  onClick={() => void quickCreate(book.id)}
                  title={`在“${book.name}”新建文档`}
                  aria-label={`在${book.name}新建文档`}
                >
                  <Plus size={15} />
                </button>
              </div>
              {expanded && (
                <div className="book-children">
                  {roots.length ? (
                    <DocumentTree
                      bookId={book.id}
                      parentId={null}
                      depth={0}
                      documents={documents}
                      expandedDocs={expandedDocs}
                      activeDocId={activeDocId}
                    />
                  ) : (
                    <button
                      type="button"
                      className="empty-book-action"
                      onClick={() => void quickCreate(book.id)}
                    >
                      <Plus size={13} />
                      新建第一篇文档
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-footer-item"
          onClick={() => setOverlay("settings")}
        >
          <Settings size={16} />
          <span>设置</span>
        </button>
        <div className="sidebar-profile">
          <div className="profile-avatar">麻</div>
          <div className="profile-text">
            <strong>本地工作台</strong>
            <span>所有内容仅保存在本机</span>
          </div>
          <span className="offline-dot" title="离线可用" />
        </div>
      </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
