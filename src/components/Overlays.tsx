import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Globe,
  History,
  Info,
  Keyboard,
  LoaderCircle,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Sun,
  Table2,
} from "lucide-react";
import { Slider, Switch } from "antd";
import { api } from "../lib/api";
import {
  markdownToHtml,
  markdownToPlainText,
  sanitizeEditorHtml,
} from "../lib/markdown";
import { formatDateTime, getMemoTitle, makeExcerpt, uid } from "../lib/utils";
import { flushActiveEditor } from "../editor/bridge";
import {
  DEFAULT_SETTINGS,
  useAppStore,
} from "../store/useAppStore";
import type {
  DataTable,
  DataRow,
  DocumentVersion,
  SearchResult,
} from "../types";
import {
  DATASHEET_TEMPLATES,
  DOCUMENT_TEMPLATES,
  MEMO_TEMPLATES,
  type DatasheetTemplate,
  type DocumentTemplate,
  type MemoTemplate,
} from "../data/templates";
import { FONT_FAMILIES } from "../theme/appearance";
import { AppIcon, BOOK_COLORS, BOOK_ICON_CHOICES } from "./ui/Icon";
import { ConfirmDialog, Modal } from "./ui/Modal";
import { cn } from "../lib/utils";

function HighlightText({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const index = text.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + needle.length)}</mark>
      {text.slice(index + needle.length)}
    </>
  );
}

type SearchEntryKind = "doc" | "memo" | "database";

interface SearchEntry {
  key: string;
  kind: SearchEntryKind;
  id: string;
  title: string;
  excerpt: string;
  meta: string;
  updatedAt: number;
  icon?: string;
}

const SEARCH_KIND_LABEL: Record<SearchEntryKind, string> = {
  doc: "文档",
  memo: "小记",
  database: "多维表格",
};

function searchSnippet(text: string, query: string, maxLength = 132) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  const needle = query.trim().toLowerCase();
  if (!needle) return makeExcerpt(compact, maxLength);
  const index = compact.toLowerCase().indexOf(needle);
  if (index < 0) return makeExcerpt(compact, maxLength);
  const start = Math.max(0, index - 36);
  const end = Math.min(compact.length, start + maxLength);
  return `${start > 0 ? "…" : ""}${compact.slice(start, end)}${end < compact.length ? "…" : ""}`;
}

function dataCellText(
  column: DataTable["columns"][number],
  value: DataTable["rows"][number]["cells"][string],
) {
  const optionLabel = (id: string) =>
    column.options.find((option) => option.id === id)?.label ?? id;
  if (Array.isArray(value)) {
    return value.map((item) => optionLabel(String(item))).join(" / ");
  }
  if (typeof value === "boolean") return value ? "已勾选" : "";
  if (value === undefined || value === null || value === "") return "";
  if (column.type === "select" || column.type === "multiSelect") {
    return optionLabel(String(value));
  }
  return String(value);
}

function tableRowTexts(table: DataTable) {
  return table.rows
    .map((row) =>
      table.columns
        .map((column) => dataCellText(column, row.cells[column.id]))
        .filter(Boolean)
        .join(" · "),
    )
    .filter(Boolean);
}

function searchTitleRank(title: string, query: string) {
  const target = title.trim().toLowerCase();
  const needle = query.trim().toLowerCase();
  if (!needle) return 3;
  if (target === needle) return 0;
  if (target.startsWith(needle)) return 1;
  if (target.includes(needle)) return 2;
  return 3;
}

function SearchEntryIcon({ entry }: { entry: SearchEntry }) {
  if (entry.kind === "doc" && entry.icon) {
    return <AppIcon name={entry.icon} size={16} />;
  }
  if (entry.kind === "memo") return <StickyNote size={16} />;
  if (entry.kind === "database") return <Table2 size={16} />;
  return <FileText size={16} />;
}

function SearchModal({ onClose }: { onClose: () => void }) {
  const documents = useAppStore((state) => state.documents);
  const memos = useAppStore((state) => state.memos);
  const dataTables = useAppStore((state) => state.dataTables);
  const openDocument = useAppStore((state) => state.openDocument);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const setSelectedDataTable = useAppStore((state) => state.setSelectedDataTable);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const [query, setQuery] = useState("");
  const [docResults, setDocResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const docById = useMemo(
    () => new Map(documents.map((doc) => [doc.id, doc])),
    [documents],
  );
  const recentEntries = useMemo<SearchEntry[]>(() => {
    const docEntries: SearchEntry[] = documents
        .filter((doc) => !doc.isDeleted)
        .map((doc) => ({
          key: `doc:${doc.id}`,
          kind: "doc",
          id: doc.id,
          title: doc.title || "无标题文档",
          excerpt: doc.excerpt,
          meta: `${doc.bookName || "知识库"} · ${SEARCH_KIND_LABEL.doc}`,
          updatedAt: doc.updatedAt,
          icon: doc.icon,
        }));
    const memoEntries: SearchEntry[] = memos.map((memo) => ({
      key: `memo:${memo.id}`,
      kind: "memo",
      id: memo.id,
      title: getMemoTitle(memo),
      excerpt: makeExcerpt(markdownToPlainText(memo.content), 120),
      meta: SEARCH_KIND_LABEL.memo,
      updatedAt: memo.updatedAt,
    }));
    const tableEntries: SearchEntry[] = dataTables.map((table) => ({
      key: `database:${table.id}`,
      kind: "database",
      id: table.id,
      title: table.name || "未命名数据表",
      excerpt: table.description,
      meta: `${SEARCH_KIND_LABEL.database} · ${table.rows.length} 条记录`,
      updatedAt: table.updatedAt,
    }));
    return [...docEntries, ...memoEntries, ...tableEntries]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 6);
  }, [dataTables, documents, memos]);

  const localEntries = useMemo<SearchEntry[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];
    const entries: SearchEntry[] = [];
    memos.forEach((memo) => {
      const title = getMemoTitle(memo);
      const plain = markdownToPlainText(memo.content);
      const tags = memo.tags.join(" ");
      if (
        !title.toLowerCase().includes(trimmed) &&
        !plain.toLowerCase().includes(trimmed) &&
        !tags.toLowerCase().includes(trimmed)
      ) {
        return;
      }
      entries.push({
        key: `memo:${memo.id}`,
        kind: "memo",
        id: memo.id,
        title,
        excerpt:
          searchSnippet(plain, query) ||
          (tags ? `标签：${tags}` : "空白小记"),
        meta: SEARCH_KIND_LABEL.memo,
        updatedAt: memo.updatedAt,
      });
    });
    dataTables.forEach((table) => {
      const header = [
        table.name,
        table.description,
        table.columns.map((column) => column.name).join(" "),
      ].join("\n");
      const rows = tableRowTexts(table);
      const matchedRow = rows.find((row) =>
        row.toLowerCase().includes(trimmed),
      );
      if (!header.toLowerCase().includes(trimmed) && !matchedRow) return;
      const headerMatched = header.toLowerCase().includes(trimmed);
      const source = matchedRow ?? (headerMatched ? header : rows[0] ?? "");
      entries.push({
        key: `database:${table.id}`,
        kind: "database",
        id: table.id,
        title: table.name || "未命名数据表",
        excerpt:
          searchSnippet(source, query) ||
          table.description ||
          `${table.rows.length} 条记录 · ${table.columns.length} 个字段`,
        meta: `${SEARCH_KIND_LABEL.database} · ${table.rows.length} 条记录`,
        updatedAt: table.updatedAt,
      });
    });
    return entries;
  }, [dataTables, memos, query]);

  const results = useMemo<SearchEntry[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const docEntries: SearchEntry[] = docResults.map((result) => ({
      key: `doc:${result.id}`,
      kind: "doc",
      id: result.id,
      title: result.title || "无标题文档",
      excerpt: result.excerpt,
      meta: `${result.bookName || "知识库"} · ${SEARCH_KIND_LABEL.doc}`,
      updatedAt: result.updatedAt,
      icon: docById.get(result.id)?.icon,
    }));
    return [...docEntries, ...localEntries]
      .sort(
        (a, b) =>
          searchTitleRank(a.title, trimmed) -
            searchTitleRank(b.title, trimmed) ||
          b.updatedAt - a.updatedAt,
      )
      .slice(0, 40);
  }, [docById, docResults, localEntries, query]);
  const hasQuery = Boolean(query.trim());

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const focusInput = () => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active.closest(".search-result-item")
      ) {
        return;
      }
      inputRef.current?.focus();
    };
    focusInput();
    const immediate = window.setTimeout(focusInput, 0);
    const settled = window.setTimeout(focusInput, 80);
    return () => {
      window.clearTimeout(immediate);
      window.clearTimeout(settled);
    };
  }, []);

  useEffect(() => {
    const item = resultsRef.current?.querySelector<HTMLElement>(
      `[data-search-index="${selectedIndex}"]`,
    );
    item?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [hasQuery, recentEntries, results, selectedIndex]);

  useEffect(() => {
    const trimmed = query.trim();
    setError("");
    if (!trimmed) {
      setDocResults([]);
      setLoading(false);
      setSelectedIndex(0);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setDocResults([]);
    const timer = window.setTimeout(() => {
      api
        .searchDocuments(trimmed)
        .then((next) => {
          if (cancelled) return;
          setDocResults(next);
          setSelectedIndex(0);
        })
        .catch((reason: unknown) => {
          if (cancelled) return;
          setDocResults([]);
          setError(reason instanceof Error ? reason.message : "搜索失败");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const openResult = (entry: SearchEntry) => {
    if (entry.kind === "doc") {
      void openDocument(entry.id);
    } else if (entry.kind === "memo") {
      setSelectedMemo(entry.id);
      setNavigation({ type: "memos" });
    } else {
      setSelectedDataTable(entry.id);
      setNavigation({ type: "databases", tableId: entry.id });
    }
    onClose();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const navigateItems = query.trim() ? results : recentEntries;
    if (!navigateItems.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((index) => (index + 1) % navigateItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex(
        (index) => (index - 1 + navigateItems.length) % navigateItems.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = navigateItems[selectedIndex] ?? navigateItems[0];
      if (target) openResult(target);
    }
  };

  return (
    <Modal
      title="全局搜索"
      subtitle="搜索文档、小记与多维表格的标题和正文"
      onClose={onClose}
      size="medium"
      className="search-modal"
    >
      <div className="search-input-wrap">
        <Search size={18} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="搜索文档、小记、多维表格…"
          spellCheck={false}
          autoComplete="off"
          autoFocus
        />
        {loading && <LoaderCircle size={17} className="spin" />}
        <kbd>ESC</kbd>
      </div>

      <div className="search-results" ref={resultsRef}>
        {!hasQuery && (
          <>
            <div className="search-section-label">
              <Clock3 size={14} />
              最近编辑
            </div>
            {recentEntries.length ? (
              recentEntries.map((entry, index) => (
                <button
                  key={entry.key}
                  type="button"
                  className={cn(
                    "search-result-item recent",
                    selectedIndex === index && "selected",
                  )}
                  data-search-index={index}
                  onMouseMove={() => setSelectedIndex(index)}
                  onClick={() => openResult(entry)}
                >
                  <span className={cn("search-result-icon", `is-${entry.kind}`)}>
                    <SearchEntryIcon entry={entry} />
                  </span>
                  <span className="search-result-copy">
                    <strong>{entry.title}</strong>
                    <small>
                      {entry.meta} · {formatDateTime(entry.updatedAt)}
                    </small>
                  </span>
                </button>
              ))
            ) : (
              <div className="search-empty">还没有可搜索的内容</div>
            )}
            <p className="search-tip">
              提示：支持按标题、正文与表格内容搜索，使用 ↑ ↓ 选择，Enter 打开。
            </p>
          </>
        )}

        {hasQuery && !loading && error && results.length === 0 && (
          <div className="search-empty error-text">{error}</div>
        )}

        {hasQuery && !loading && !error && results.length === 0 && (
          <div className="search-empty">
            <FileText size={24} />
            <p>没有找到匹配“{query.trim()}”的内容</p>
            <span>支持文档、小记与多维表格，尝试更换关键词</span>
          </div>
        )}

        {hasQuery &&
          results.map((result, index) => (
            <button
              key={result.key}
              type="button"
              className={cn(
                "search-result-item",
                selectedIndex === index && "selected",
              )}
              data-search-index={index}
              onMouseMove={() => setSelectedIndex(index)}
              onClick={() => openResult(result)}
            >
              <span className={cn("search-result-icon", `is-${result.kind}`)}>
                <SearchEntryIcon entry={result} />
              </span>
              <span className="search-result-copy">
                <strong>
                  <HighlightText text={result.title} query={query} />
                </strong>
                <span className="search-result-meta">
                  {result.meta} · {formatDateTime(result.updatedAt)}
                </span>
                <span className="search-result-excerpt">
                  <HighlightText
                    text={result.excerpt || "（无正文摘要）"}
                    query={query}
                  />
                </span>
              </span>
            </button>
          ))}
      </div>
    </Modal>
  );
}

type TemplateKind = "document" | "memo" | "datasheet";
type AnyTemplate = DocumentTemplate | MemoTemplate | DatasheetTemplate;

const TEMPLATE_KINDS: Array<{
  value: TemplateKind;
  label: string;
  hint: string;
  icon: typeof FileText;
}> = [
  { value: "document", label: "文档", hint: "长文与知识沉淀", icon: FileText },
  { value: "memo", label: "小记", hint: "灵感与随手记录", icon: StickyNote },
  { value: "datasheet", label: "多维表格", hint: "结构化数据管理", icon: Table2 },
];

function TemplateModal({ onClose }: { onClose: () => void }) {
  const books = useAppStore((state) => state.books);
  const activeBookId = useAppStore((state) => state.activeBookId);
  const createDocument = useAppStore((state) => state.createDocument);
  const createMemo = useAppStore((state) => state.createMemo);
  const createDataTable = useAppStore((state) => state.createDataTable);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const showToast = useAppStore((state) => state.showToast);
  const [kind, setKind] = useState<TemplateKind>("document");
  const [category, setCategory] = useState<string>("全部");
  const [selectedId, setSelectedId] = useState(DOCUMENT_TEMPLATES[0].id);
  const [bookId, setBookId] = useState(() =>
    activeBookId && books.some((book) => book.id === activeBookId)
      ? activeBookId
      : books[0]?.id ?? "",
  );
  const [creating, setCreating] = useState(false);

  const categories =
    kind === "document"
      ? ["全部", "基础", "工作", "研发", "个人"]
      : kind === "memo"
        ? ["全部", "记录", "工作", "个人"]
        : ["全部", "效率", "工作", "个人"];

  const collection: AnyTemplate[] =
    kind === "document"
      ? DOCUMENT_TEMPLATES
      : kind === "memo"
        ? MEMO_TEMPLATES
        : DATASHEET_TEMPLATES;
  const filteredTemplates = collection.filter(
    (template) => category === "全部" || template.category === category,
  );
  const selectedTemplate =
    collection.find((template) => template.id === selectedId) ??
    collection[0];

  const selectCategory = (next: string) => {
    setCategory(next);
    const nextTemplates = collection.filter(
      (template) => next === "全部" || template.category === next,
    );
    if (
      nextTemplates.length &&
      !nextTemplates.some((template) => template.id === selectedId)
    ) {
      setSelectedId(nextTemplates[0].id);
    }
  };

  const switchKind = (next: TemplateKind) => {
    if (next === kind) return;
    const nextCollection: AnyTemplate[] =
      next === "document"
        ? DOCUMENT_TEMPLATES
        : next === "memo"
          ? MEMO_TEMPLATES
          : DATASHEET_TEMPLATES;
    setKind(next);
    setCategory("全部");
    setSelectedId(nextCollection[0]?.id ?? "");
  };

  const submit = async (override?: AnyTemplate) => {
    const template = override ?? selectedTemplate;
    if (!template || creating) return;
    if (kind === "document") {
      const docTemplate = template as DocumentTemplate;
      if (!bookId) {
        setOverlay("create-book");
        return;
      }
      setCreating(true);
      const created = await createDocument({
        bookId,
        title: docTemplate.title,
        icon: docTemplate.icon,
        contentJson: docTemplate.contentJson,
        contentHtml: docTemplate.contentHtml,
        contentMarkdown: docTemplate.contentMarkdown,
        contentText: docTemplate.contentText,
        wordCount: docTemplate.wordCount,
      });
      if (!created) setCreating(false);
      return;
    }
    if (kind === "memo") {
      const memoTemplate = template as MemoTemplate;
      setCreating(true);
      const created = await createMemo({
        title: memoTemplate.title,
        content: memoTemplate.content,
      });
      setCreating(false);
      if (!created) return;
      setSelectedMemo(created.id);
      setNavigation({ type: "memos" });
      setOverlay(null);
      showToast("小记已创建", "success");
      return;
    }
    const tableTemplate = template as DatasheetTemplate;
    setCreating(true);
    const now = Date.now();
    const rows: DataRow[] = tableTemplate.rows.map((cells, index) => ({
      id: uid(),
      cells: { ...cells },
      createdAt: now + index,
      updatedAt: now + index,
    }));
    const created = await createDataTable({
      name: tableTemplate.title,
      description: tableTemplate.descriptionText,
      icon: tableTemplate.icon,
      columns: tableTemplate.columns,
      rows,
    });
    setCreating(false);
    if (!created) return;
    setNavigation({ type: "databases", tableId: created.id });
    setOverlay(null);
    showToast("数据表已创建", "success");
  };

  const previewPlain =
    kind === "memo" && selectedTemplate
      ? markdownToPlainText((selectedTemplate as MemoTemplate).content)
      : "";
  const previewColumns =
    kind === "datasheet" && selectedTemplate
      ? (selectedTemplate as DatasheetTemplate).columns
      : [];
  const previewRowCount =
    kind === "datasheet" && selectedTemplate
      ? (selectedTemplate as DatasheetTemplate).rows.length
      : 0;

  return (
    <Modal
      title={
        kind === "document"
          ? "新建文档"
          : kind === "memo"
            ? "新建小记"
            : "新建数据表"
      }
      subtitle={
        kind === "document"
          ? "选择模板开始写作，之后仍可自由调整内容与样式"
          : kind === "memo"
            ? "从模板创建小记，支持 Markdown 快捷输入与富文本工具栏"
            : "从模板创建多维表格，支持表格与看板视图"
      }
      onClose={onClose}
      size="large"
      className="template-modal"
      footer={
        <>
          {kind === "document" ? (
            <label className="footer-select">
              <span>创建到</span>
              <select
                value={bookId}
                onChange={(event) => setBookId(event.target.value)}
              >
                {books.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span className="footer-hint">
              {kind === "memo"
                ? "创建后会自动打开这篇小记"
                : "创建后会自动打开该数据表"}
            </span>
          )}
          <span className="footer-spacer" />
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => void submit()}
            disabled={creating || !selectedTemplate}
          >
            {creating ? (
              <LoaderCircle size={15} className="spin" />
            ) : (
              <Plus size={15} />
            )}
            {creating
              ? "正在创建…"
              : kind === "memo"
                ? "创建小记"
                : kind === "datasheet"
                  ? "创建数据表"
                  : "使用此模板"}
          </button>
        </>
      }
    >
      <div className="template-kind-tabs" role="tablist" aria-label="模板类型">
        {TEMPLATE_KINDS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={kind === item.value}
              className={cn(
                "template-kind-tab",
                kind === item.value && "active",
              )}
              onClick={() => switchKind(item.value)}
            >
              <Icon size={16} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
            </button>
          );
        })}
      </div>
      <div className="template-layout">
        <nav className="template-categories" aria-label="模板分类">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              className={cn(category === item && "active")}
              onClick={() => selectCategory(item)}
            >
              {item}
            </button>
          ))}
        </nav>
        <div className="template-grid">
          {filteredTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              className={cn(
                "template-card",
                selectedId === template.id && "selected",
              )}
              onClick={() => setSelectedId(template.id)}
              onDoubleClick={() => {
                setSelectedId(template.id);
                void submit(template);
              }}
            >
              <span
                className="template-icon"
                style={{
                  color: template.color,
                  backgroundColor: `${template.color}16`,
                }}
              >
                <AppIcon name={template.icon} size={21} />
              </span>
              <span className="template-copy">
                <strong>{template.name}</strong>
                <span>{template.description}</span>
                <small>{template.category}</small>
              </span>
              {selectedId === template.id && (
                <span className="template-check">
                  <Check size={13} />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      {selectedTemplate && (
        <div className="template-preview">
          {kind === "document" && (
            <>
              <span className="template-preview-label">模板预览</span>
              <strong>{(selectedTemplate as DocumentTemplate).title}</strong>
              <p>{selectedTemplate.description}</p>
            </>
          )}
          {kind === "memo" && (
            <>
              <span className="template-preview-label">小记预览</span>
              <strong>{(selectedTemplate as MemoTemplate).title}</strong>
              <p>{previewPlain.trim() || "空白小记，创建后可直接开始输入。"}</p>
            </>
          )}
          {kind === "datasheet" && (
            <>
              <span className="template-preview-label">
                数据表预览 · {previewRowCount} 条示例记录
              </span>
              <div className="template-preview-fields">
                {previewColumns.map((column) => (
                  <span key={column.id}>{column.name}</span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="setting-row">
      <div className="setting-copy">
        <strong>{label}</strong>
        {description && <span>{description}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const appVersion = useAppStore((state) => state.appVersion);
  const updateInfo = useAppStore((state) => state.updateInfo);
  const updateStatus = useAppStore((state) => state.updateStatus);
  const updateError = useAppStore((state) => state.updateError);
  const lastUpdateCheckAt = useAppStore(
    (state) => state.lastUpdateCheckAt,
  );
  const checkForUpdates = useAppStore((state) => state.checkForUpdates);
  const openUpdateDialog = useAppStore((state) => state.openUpdateDialog);
  const [tab, setTab] = useState<
    "appearance" | "editor" | "ai" | "shortcuts" | "update" | "about"
  >("appearance");
  const [aiBaseUrl, setAiBaseUrl] = useState(settings.aiBaseUrl);
  const [aiModel, setAiModel] = useState(settings.aiModel);
  const [aiApiKey, setAiApiKey] = useState(settings.aiApiKey);
  const [updateCustomMirror, setUpdateCustomMirror] = useState(
    settings.updateCustomMirror,
  );

  useEffect(() => {
    setAiBaseUrl(settings.aiBaseUrl);
  }, [settings.aiBaseUrl]);

  useEffect(() => {
    setAiModel(settings.aiModel);
  }, [settings.aiModel]);

  useEffect(() => {
    setAiApiKey(settings.aiApiKey);
  }, [settings.aiApiKey]);

  useEffect(() => {
    setUpdateCustomMirror(settings.updateCustomMirror);
  }, [settings.updateCustomMirror]);

  const commitAiSettings = () => {
    const nextBaseUrl = aiBaseUrl.trim() || DEFAULT_SETTINGS.aiBaseUrl;
    const nextModel = aiModel.trim() || DEFAULT_SETTINGS.aiModel;
    const nextApiKey = aiApiKey.trim();
    if (nextBaseUrl !== settings.aiBaseUrl) {
      void updateSetting("aiBaseUrl", nextBaseUrl);
    }
    if (nextModel !== settings.aiModel) {
      void updateSetting("aiModel", nextModel);
    }
    if (nextApiKey !== settings.aiApiKey) {
      void updateSetting("aiApiKey", nextApiKey);
    }
  };

  const commitUpdateSettings = async () => {
    const nextMirror = updateCustomMirror.trim();
    if (nextMirror !== settings.updateCustomMirror) {
      await updateSetting("updateCustomMirror", nextMirror);
    }
  };

  const handleClose = () => {
    commitAiSettings();
    void commitUpdateSettings();
    onClose();
  };

  const handleCheckUpdate = async () => {
    await commitUpdateSettings();
    await checkForUpdates({ manual: true });
  };

  const openFoundUpdate = () => {
    handleClose();
    openUpdateDialog();
  };

  const themes = [
    { value: "light" as const, label: "浅色", icon: Sun },
    { value: "dark" as const, label: "深色", icon: Moon },
    { value: "system" as const, label: "跟随系统", icon: Monitor },
  ];

  const updateSources = [
    {
      value: "auto" as const,
      label: "自动选择镜像",
      description: "优先探测可用 GitHub 镜像，全部不可用时回退 GitHub 官方直连。",
    },
    {
      value: "github" as const,
      label: "GitHub 官方",
      description: "直接连接 GitHub，适合网络能够稳定访问 GitHub 的环境。",
    },
    {
      value: "custom" as const,
      label: "自定义镜像",
      description: "填写自己的 GitHub 代理前缀，失败时自动回退内置镜像与官方线路。",
    },
  ];

  const resetDefaults = async () => {
    await Promise.all(
      (Object.keys(DEFAULT_SETTINGS) as Array<keyof typeof DEFAULT_SETTINGS>).map(
        (key) => updateSetting(key, DEFAULT_SETTINGS[key]),
      ),
    );
    showToast("已恢复默认设置", "success");
  };

  return (
    <Modal
      title="设置"
      subtitle="个性化写作体验，所有设置仅保存在本机"
      onClose={handleClose}
      size="large"
      className="settings-modal"
      footer={
        <>
          <button type="button" className="button ghost" onClick={() => void resetDefaults()}>
            <RotateCcw size={14} />
            恢复默认
          </button>
          <span className="footer-spacer" />
          <button type="button" className="button primary" onClick={handleClose}>
            完成
          </button>
        </>
      }
    >
      <div className="settings-layout">
        <nav className="settings-nav">
          <button
            type="button"
            className={cn(tab === "appearance" && "active")}
            onClick={() => setTab("appearance")}
          >
            <Sun size={15} />
            外观
          </button>
          <button
            type="button"
            className={cn(tab === "editor" && "active")}
            onClick={() => setTab("editor")}
          >
            <FileText size={15} />
            编辑器
          </button>
          <button
            type="button"
            className={cn(tab === "ai" && "active")}
            onClick={() => setTab("ai")}
          >
            <Sparkles size={15} />
            AI 写作
          </button>
          <button
            type="button"
            className={cn(tab === "shortcuts" && "active")}
            onClick={() => setTab("shortcuts")}
          >
            <Keyboard size={15} />
            快捷键
          </button>
          <button
            type="button"
            className={cn(tab === "update" && "active")}
            onClick={() => setTab("update")}
          >
            <Download size={15} />
            更新
          </button>
          <button
            type="button"
            className={cn(tab === "about" && "active")}
            onClick={() => setTab("about")}
          >
            <Info size={15} />
            关于
          </button>
        </nav>

        <div className="settings-content">
          {tab === "appearance" && (
            <>
              <h3>主题模式</h3>
              <div className="theme-options">
                {themes.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={cn(
                        "theme-option",
                        settings.theme === item.value && "active",
                      )}
                      onClick={() => void updateSetting("theme", item.value)}
                    >
                      <span className={`theme-preview theme-preview-${item.value}`}>
                        <span />
                        <span />
                      </span>
                      <span className="theme-option-label">
                        <Icon size={15} />
                        {item.label}
                      </span>
                      {settings.theme === item.value && (
                        <span className="theme-check">
                          <Check size={12} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <h3>界面与正文字体</h3>
              <div className="font-family-options">
                {FONT_FAMILIES.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={cn(
                      "font-family-option",
                      settings.fontFamily === option.id && "active",
                    )}
                    onClick={() =>
                      void updateSetting("fontFamily", option.id)
                    }
                  >
                    <span
                      className="font-family-sample"
                      style={{ fontFamily: option.stack }}
                    >
                      Aa 中文
                    </span>
                    <span className="font-family-copy">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>
                    {settings.fontFamily === option.id && (
                      <span className="font-family-check">
                        <Check size={12} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <h3>写作界面</h3>
              <SettingRow label="默认显示大纲" description="打开文档时在右侧展示目录面板">
                <Switch
                  checked={settings.showOutline}
                  onChange={(checked) =>
                    void updateSetting("showOutline", checked)
                  }
                  aria-label="默认显示大纲"
                />
              </SettingRow>
            </>
          )}

          {tab === "editor" && (
            <>
              <h3>排版与性能</h3>
              <SettingRow label="正文字号" description={`${settings.fontSize} px`}>
                <Slider
                  className="settings-slider"
                  min={14}
                  max={22}
                  step={1}
                  value={settings.fontSize}
                  tooltip={{ formatter: (value) => `${value} px` }}
                  onChange={(value) =>
                    void updateSetting("fontSize", Number(value))
                  }
                />
              </SettingRow>
              <SettingRow
                label="行高"
                description={`${settings.lineHeight
                  .toFixed(2)
                  .replace(/0$/, "")} 倍 · ${(
                  settings.fontSize * settings.lineHeight
                ).toFixed(1)} px`}
              >
                <Slider
                  className="settings-slider"
                  min={1.5}
                  max={2.2}
                  step={0.02}
                  value={settings.lineHeight}
                  tooltip={{
                    formatter: (value) =>
                      `${Number(value).toFixed(2).replace(/0$/, "")} 倍`,
                  }}
                  onChange={(value) =>
                    void updateSetting("lineHeight", Number(value))
                  }
                />
              </SettingRow>
              <SettingRow
                label="纸张宽度"
                description={`${settings.paperWidth} px`}
              >
                <Slider
                  className="settings-slider"
                  min={680}
                  max={1100}
                  step={20}
                  value={settings.paperWidth}
                  tooltip={{ formatter: (value) => `${value} px` }}
                  onChange={(value) =>
                    void updateSetting("paperWidth", Number(value))
                  }
                />
              </SettingRow>
              <SettingRow
                label="自动保存延迟"
                description={`${settings.autoSaveDelay} ms（输入停止后写入 SQLite）`}
              >
                <Slider
                  className="settings-slider"
                  min={400}
                  max={2400}
                  step={100}
                  value={settings.autoSaveDelay}
                  tooltip={{ formatter: (value) => `${value} ms` }}
                  onChange={(value) =>
                    void updateSetting(
                      "autoSaveDelay",
                      Number(value),
                    )
                  }
                />
              </SettingRow>
              <SettingRow
                label="拼写检查"
                description="仅影响浏览器拼写提示，不影响中文输入法组合"
              >
                <Switch
                  checked={settings.spellcheck}
                  onChange={(checked) =>
                    void updateSetting("spellcheck", checked)
                  }
                  aria-label="拼写检查"
                />
              </SettingRow>
              <div className="settings-note">
                编辑事务只更新编辑器内部状态；JSON、HTML、Markdown 序列化与数据库写入均在防抖结束后执行，组合输入期间会自动延后保存。
              </div>
            </>
          )}

          {tab === "ai" && (
            <>
              <h3>AI 写作服务</h3>
              <div className="settings-note">
                支持任意 OpenAI 兼容的 <code>/chat/completions</code>{" "}
                接口。未填写 API Key 时会自动使用本地离线写作辅助，文档内容不会离开本机。
              </div>
              <label className="field ai-setting-field">
                <span>接口地址（Base URL）</span>
                <input
                  value={aiBaseUrl}
                  onChange={(event) => setAiBaseUrl(event.target.value)}
                  onBlur={commitAiSettings}
                  placeholder="https://api.openai.com/v1"
                  spellCheck={false}
                />
                <small className="field-hint">
                  会自动拼接 /chat/completions；也可以直接填写完整接口地址。
                </small>
              </label>
              <label className="field ai-setting-field">
                <span>模型名称</span>
                <input
                  value={aiModel}
                  onChange={(event) => setAiModel(event.target.value)}
                  onBlur={commitAiSettings}
                  placeholder="gpt-4o-mini"
                  spellCheck={false}
                />
              </label>
              <label className="field ai-setting-field">
                <span>API Key</span>
                <input
                  type="password"
                  value={aiApiKey}
                  onChange={(event) => setAiApiKey(event.target.value)}
                  onBlur={commitAiSettings}
                  placeholder="sk-..."
                  spellCheck={false}
                  autoComplete="off"
                />
                <small className="field-hint">
                  仅保存在本机 SQLite；调用失败时会自动降级为离线辅助。
                </small>
              </label>
              <div className="settings-note">
                离线可用动作：润色、精简、扩写、生成大纲、总结要点、提取待办与语气改写。配置接口后可获得更自然的续写与改写效果，也支持在面板里补充自定义写作要求。
              </div>
            </>
          )}

          {tab === "shortcuts" && (
            <>
              <h3>全局快捷键</h3>
              <div className="shortcut-list">
                {[
                  ["打开搜索", "Ctrl / ⌘ + K"],
                  ["打开光标处功能面板", "Ctrl / ⌘ + /"],
                  ["立即保存", "Ctrl / ⌘ + S"],
                  ["新建文档", "Ctrl / ⌘ + N"],
                  ["收起 / 展开侧栏", "Ctrl / ⌘ + \\"],
                  ["加粗", "Ctrl / ⌘ + B"],
                  ["斜体", "Ctrl / ⌘ + I"],
                  ["下划线", "Ctrl / ⌘ + U"],
                ].map(([label, keys]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <kbd>{keys}</kbd>
                  </div>
                ))}
              </div>
              <h3>Markdown 输入</h3>
              <div className="shortcut-list">
                {[
                  ["一级至三级标题", "# / ## / ### + 空格"],
                  ["无序 / 有序列表", "- / 1. + 空格"],
                  ["任务列表", "[ ] + 空格"],
                  ["引用 / 提示块", "> + 空格"],
                  ["代码块", "``` + 语言名称"],
                  ["分割线", "---"],
                ].map(([label, keys]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <kbd>{keys}</kbd>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === "update" && (
            <>
              <h3>版本更新</h3>
              <div className="update-check-card">
                <div className="update-check-mark">
                  <Download size={19} />
                </div>
                <div className="update-check-copy">
                  <strong>
                    麻雀文档 <span>v{appVersion || "…"}</span>
                  </strong>
                  <span>
                    {updateStatus === "up-to-date" && lastUpdateCheckAt
                      ? `已是最新版本 · ${formatDateTime(lastUpdateCheckAt)} 检查`
                      : lastUpdateCheckAt
                        ? `上次检查 ${formatDateTime(lastUpdateCheckAt)}`
                        : "默认在应用启动后自动检查 GitHub Release"}
                  </span>
                </div>
                <button
                  type="button"
                  className="button"
                  onClick={() => void handleCheckUpdate()}
                  disabled={
                    updateStatus === "checking" ||
                    updateStatus === "downloading" ||
                    updateStatus === "installing"
                  }
                >
                  {updateStatus === "checking" ? (
                    <LoaderCircle size={14} className="spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  {updateStatus === "checking" ? "检查中…" : "检查更新"}
                </button>
              </div>

              {updateStatus === "checking" && (
                <div className="update-result-line">
                  <LoaderCircle size={15} className="spin" />
                  <span>正在连接 GitHub Release 与可用镜像…</span>
                </div>
              )}

              {updateStatus === "up-to-date" && (
                <div className="update-result-line success">
                  <CheckCircle2 size={15} />
                  <span>当前已是最新版本</span>
                </div>
              )}

              {updateInfo?.hasUpdate &&
                updateStatus !== "checking" &&
                updateStatus !== "up-to-date" && (
                  <div className="update-available-card">
                    <div className="update-available-copy">
                      <span className="update-available-eyebrow">
                        发现新版本
                      </span>
                      <strong>v{updateInfo.latestVersion}</strong>
                      <span>{updateInfo.releaseName}</span>
                    </div>
                    <button
                      type="button"
                      className="button primary"
                      onClick={openFoundUpdate}
                    >
                      查看更新
                    </button>
                  </div>
                )}

              {(updateStatus === "downloading" ||
                updateStatus === "downloaded" ||
                updateStatus === "installing") && (
                <div className="update-result-line">
                  <LoaderCircle size={15} className="spin" />
                  <span>
                    {updateStatus === "downloading"
                      ? "正在下载更新包…"
                      : updateStatus === "installing"
                        ? "正在安装更新并准备重启…"
                        : "更新包已下载，等待安装"}
                  </span>
                </div>
              )}

              {updateStatus === "error" && updateError && (
                <div className="update-result-line error">
                  <AlertCircle size={15} />
                  <span>{updateError}</span>
                </div>
              )}

              <SettingRow
                label="自动检查更新"
                description="启动后自动检查 GitHub Release，发现新版本时提示下载"
              >
                <Switch
                  checked={settings.autoCheckUpdates}
                  onChange={(checked) => {
                    void updateSetting("autoCheckUpdates", checked);
                    if (checked) {
                      void checkForUpdates({ manual: false });
                    }
                  }}
                  aria-label="自动检查更新"
                />
              </SettingRow>

              <h3 className="settings-heading-icon">
                <Globe size={14} />
                下载线路
              </h3>
              <div className="update-source-options">
                {updateSources.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={cn(
                      "update-source-option",
                      settings.updateDownloadSource === item.value && "active",
                    )}
                    onClick={() =>
                      void updateSetting("updateDownloadSource", item.value)
                    }
                  >
                    <span className="update-source-radio">
                      {settings.updateDownloadSource === item.value && (
                        <Check size={11} />
                      )}
                    </span>
                    <span className="update-source-copy">
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </span>
                  </button>
                ))}
              </div>

              {settings.updateDownloadSource === "custom" && (
                <label className="field ai-setting-field update-mirror-field">
                  <span>自定义 GitHub 镜像</span>
                  <input
                    value={updateCustomMirror}
                    onChange={(event) =>
                      setUpdateCustomMirror(event.target.value)
                    }
                    onBlur={() => void commitUpdateSettings()}
                    placeholder="https://gh-proxy.com/"
                    spellCheck={false}
                  />
                  <small className="field-hint">
                    默认将镜像前缀拼接到 GitHub 下载地址前；也可以使用{" "}
                    <code>{"{url}"}</code> 占位符指定完整模板。
                  </small>
                </label>
              )}

              <div className="settings-note update-policy-note">
                <ShieldCheck size={16} />
                <span>
                  自动模式会优先探测可用的 GitHub 镜像，全部不可用时才回退 GitHub 官方直连，适合无法直接访问 GitHub 的网络环境。更新包下载完成后会校验 SHA-256，再静默安装并重启；新版本首次启动时如数据库结构发生变化，会先在本地备份数据库，再在事务中执行迁移。
                </span>
              </div>
            </>
          )}

          {tab === "about" && (
            <div className="about-panel">
              <div className="about-brand">
                <img src="/maque.svg" alt="" />
                <div>
                  <h3>麻雀文档</h3>
                  <span>
                    版本 {appVersion || "读取中"} · 本地离线优先
                  </span>
                </div>
              </div>
              <p>
                麻雀文档是使用 Tauri 2 + React 构建的本地优先知识库应用。
                所有文档保存在本机 SQLite 数据库中，离线即可完成知识库整理、富文本写作、绘图与版本管理。
              </p>
              <div className="about-grid">
                <div>
                  <strong>桌面壳</strong>
                  <span>Tauri 2 + Rust</span>
                </div>
                <div>
                  <strong>编辑器</strong>
                  <span>TipTap / ProseMirror</span>
                </div>
                <div>
                  <strong>绘图与图表</strong>
                  <span>画板 · 脑图 · Mermaid · KaTeX</span>
                </div>
                <div>
                  <strong>数据存储</strong>
                  <span>SQLite（WAL 模式）</span>
                </div>
              </div>
              <div className="settings-note">
                暂缓的云端能力：账号登录、多端同步、分享发布、多人协作、评论通知与云端 AI 服务。
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

function VersionsModal({ onClose }: { onClose: () => void }) {
  const doc = useAppStore((state) => state.document);
  const applyRestoredDocument = useAppStore(
    (state) => state.applyRestoredDocument,
  );
  const showToast = useAppStore((state) => state.showToast);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [snapshotting, setSnapshotting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmVersion, setConfirmVersion] = useState<DocumentVersion | null>(
    null,
  );

  useEffect(() => {
    if (!doc) {
      onClose();
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      await flushActiveEditor();
      return api.listVersions(doc.id);
    })()
      .then((items) => {
        if (cancelled) return;
        setVersions(items);
        setSelectedId((current) =>
          current && items.some((item) => item.id === current)
            ? current
            : items[0]?.id ?? null,
        );
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          showToast(
            reason instanceof Error ? reason.message : "读取版本历史失败",
            "error",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doc, onClose, showToast]);

  if (!doc) return null;

  const selected =
    versions.find((version) => version.id === selectedId) ?? versions[0] ?? null;
  const previewHtml = selected
    ? selected.contentHtml.trim()
      ? selected.contentHtml
      : markdownToHtml(selected.contentMarkdown)
    : "";

  const saveSnapshot = async () => {
    if (snapshotting) return;
    setSnapshotting(true);
    try {
      await flushActiveEditor();
      const created = await api.snapshotDocument({
        documentId: doc.id,
        label: "手动保存",
      });
      setVersions((items) => [created, ...items]);
      setSelectedId(created.id);
      showToast("已保存当前版本", "success");
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "保存版本失败",
        "error",
      );
    } finally {
      setSnapshotting(false);
    }
  };

  const restore = async (version: DocumentVersion) => {
    if (restoring) return;
    setRestoring(true);
    try {
      await flushActiveEditor();
      const restored = await api.restoreVersion(version.id);
      applyRestoredDocument(restored);
      showToast("已恢复到所选版本", "success");
    } catch (reason) {
      showToast(
        reason instanceof Error ? reason.message : "恢复版本失败",
        "error",
      );
      setRestoring(false);
    }
  };

  return (
    <>
      <Modal
        title="历史版本"
        subtitle={`“${doc.title}”的本地版本记录，恢复前会自动备份当前内容`}
        onClose={onClose}
        size="large"
        className="versions-modal"
        headerRight={
          <button
            type="button"
            className="button small"
            onClick={() => void saveSnapshot()}
            disabled={snapshotting}
          >
            {snapshotting ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <Save size={14} />
            )}
            {snapshotting ? "正在保存…" : "保存当前版本"}
          </button>
        }
        footer={
          <>
            <span className="footer-hint">
              版本快照保存在本机 SQLite，不会上传云端。
            </span>
            <span className="footer-spacer" />
            <button type="button" className="button" onClick={onClose}>
              关闭
            </button>
            <button
              type="button"
              className="button primary"
              disabled={!selected || restoring}
              onClick={() => selected && setConfirmVersion(selected)}
            >
              <History size={15} />
              恢复到此版本
            </button>
          </>
        }
      >
        {loading ? (
          <div className="versions-loading">
            <LoaderCircle size={22} className="spin" />
            正在读取版本历史…
          </div>
        ) : versions.length === 0 ? (
          <div className="versions-empty">
            <History size={26} />
            <p>还没有历史版本</p>
            <span>编辑并保存文档，或点击右上角“保存当前版本”创建快照。</span>
          </div>
        ) : (
          <div className="versions-layout">
            <div className="version-list">
              {versions.map((version) => (
                <button
                  key={version.id}
                  type="button"
                  className={cn(
                    "version-item",
                    selected?.id === version.id && "active",
                  )}
                  onClick={() => setSelectedId(version.id)}
                >
                  <span className="version-item-head">
                    <strong>{version.label || "版本快照"}</strong>
                    <small>{formatDateTime(version.createdAt)}</small>
                  </span>
                  <span className="version-item-title">{version.title}</span>
                </button>
              ))}
            </div>
            <div className="version-preview-pane">
              {selected && (
                <>
                  <div className="version-preview-head">
                    <div>
                      <h3>{selected.title}</h3>
                      <span>
                        {selected.label || "版本快照"} ·{" "}
                        {formatDateTime(selected.createdAt)}
                      </span>
                    </div>
                    <span className="version-mark">
                      {selected.contentMarkdown.trim().length > 0
                        ? `${selected.contentMarkdown.trim().split(/\s+/).length} 词段`
                        : ""}
                    </span>
                  </div>
                  <div
                    className="version-preview-content tiptap-editor"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeEditorHtml(previewHtml),
                    }}
                  />
                </>
              )}
            </div>
          </div>
        )}
      </Modal>

      {confirmVersion && (
        <ConfirmDialog
          title="恢复到此版本？"
          message="当前内容会先自动备份为一个新版本，然后替换为所选版本的内容与标题。"
          confirmLabel={restoring ? "正在恢复…" : "恢复版本"}
          onCancel={() => setConfirmVersion(null)}
          onConfirm={() => {
            const target = confirmVersion;
            setConfirmVersion(null);
            void restore(target);
          }}
        />
      )}
    </>
  );
}

function CreateBookModal({ onClose }: { onClose: () => void }) {
  const createBook = useAppStore((state) => state.createBook);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState(BOOK_ICON_CHOICES[0].name);
  const [color, setColor] = useState(BOOK_COLORS[0]);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      setError("请输入知识库名称");
      return;
    }
    if (creating) return;
    setCreating(true);
    const result = await createBook({
      name: name.trim(),
      description: description.trim(),
      icon,
      color,
    });
    if (!result) setCreating(false);
  };

  return (
    <Modal
      title="新建知识库"
      subtitle="按主题组织文档，支持多层级目录"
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
            disabled={creating}
          >
            {creating ? "正在创建…" : "创建知识库"}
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
            placeholder="例如：产品设计、个人成长"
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

export function OverlayHost() {
  const overlay = useAppStore((state) => state.overlay);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const close = useCallback(() => setOverlay(null), [setOverlay]);
  if (!overlay) return null;
  if (overlay === "search") return <SearchModal onClose={close} />;
  if (overlay === "templates") return <TemplateModal onClose={close} />;
  if (overlay === "settings") return <SettingsModal onClose={close} />;
  if (overlay === "versions") return <VersionsModal onClose={close} />;
  if (overlay === "create-book") return <CreateBookModal onClose={close} />;
  return null;
}
