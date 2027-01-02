import {
  createSeedDatabase,
  createSeedDataTables,
  createSeedMemos,
  type LocalDatabase,
} from "../data/localSeed";
import type {
  BootstrapPayload,
  Book,
  CreateDocumentInput,
  CreateDataTableInput,
  CreateMemoInput,
  DataTable,
  DocumentDetail,
  DocumentLink,
  DocumentSummary,
  DocumentVersion,
  Memo,
  MoveDocumentInput,
  SaveDocumentInput,
  SearchResult,
  SnapshotInput,
  UpdateBookInput,
  UpdateDataTableInput,
  UpdateInfo,
  UpdateInstallResult,
  UpdateMemoInput,
} from "../types";
import { estimateWordCount, makeExcerpt, uid } from "./utils";
import {
  extractLinksFromHtml,
  reconcileDocumentLinks,
} from "./links";
import { htmlToPlainText } from "./markdown";
import {
  isMockUpdatePreview,
  previewNextVersion,
  previewUpdateAsset,
} from "./updatePreview";

const STORAGE_KEY = "maque-local-db";

function loadDatabase(): LocalDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDatabase;
      if (Array.isArray(parsed.documents) && Array.isArray(parsed.books)) {
        let migrated = false;
        if (!Array.isArray(parsed.memos)) {
          parsed.memos = createSeedMemos();
          migrated = true;
        }
        if (!Array.isArray(parsed.dataTables)) {
          parsed.dataTables = createSeedDataTables();
          migrated = true;
        }
        if (!parsed.pluginData || typeof parsed.pluginData !== "object") {
          parsed.pluginData = {};
          migrated = true;
        }
        if (migrated) {
          saveDatabase(parsed);
        }
        return parsed;
      }
    }
  } catch {
    // Corrupted browser preview storage is rebuilt from the seed below.
  }
  const seed = createSeedDatabase();
  saveDatabase(seed);
  return seed;
}

function saveDatabase(db: LocalDatabase) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function toSummary(doc: DocumentDetail): DocumentSummary {
  const {
    contentJson: _contentJson,
    contentHtml: _contentHtml,
    contentMarkdown: _contentMarkdown,
    contentText: _contentText,
    ...summary
  } = doc;
  return summary;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function findDocument(db: LocalDatabase, id: string) {
  const doc = db.documents.find((item) => item.id === id);
  if (!doc) throw new Error("文档不存在");
  return doc;
}

function refreshBookNames(db: LocalDatabase) {
  const bookMap = new Map(db.books.map((book) => [book.id, book.name]));
  db.documents.forEach((doc) => {
    doc.bookName = bookMap.get(doc.bookId) ?? "";
  });
}

function normalizeMemoTags(tags: unknown) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of tags) {
    const tag = String(raw ?? "").trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    normalized.push(tag.slice(0, 24));
    if (normalized.length >= 12) break;
  }
  return normalized;
}

function sortMemos(memos: Memo[]) {
  return [...memos].sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) ||
      b.updatedAt - a.updatedAt ||
      b.createdAt - a.createdAt,
  );
}

function findMemo(db: LocalDatabase, id: string) {
  const memo = db.memos.find((item) => item.id === id);
  if (!memo) throw new Error("小记不存在");
  return memo;
}

function subtreeIds(db: LocalDatabase, rootId: string) {
  const ids = new Set<string>();
  const visit = (id: string) => {
    if (ids.has(id)) return;
    ids.add(id);
    db.documents
      .filter((doc) => doc.parentId === id)
      .forEach((child) => visit(child.id));
  };
  visit(rootId);
  return [...ids];
}

function computeDocumentLinks(db: LocalDatabase): DocumentLink[] {
  const links: DocumentLink[] = [];
  for (const doc of db.documents) {
    if (doc.isDeleted || !doc.contentHtml) continue;
    links.push(...extractLinksFromHtml(doc.id, doc.contentHtml));
  }
  return reconcileDocumentLinks(links, {
    documents: db.documents,
    memos: db.memos,
    dataTables: db.dataTables,
  });
}

function findDataTable(db: LocalDatabase, id: string) {
  const table = db.dataTables.find((item) => item.id === id);
  if (!table) throw new Error("数据表不存在");
  return table;
}

function defaultDataTableColumns(): DataTable["columns"] {
  return [
    { id: uid(), name: "名称", type: "text", options: [], width: 240 },
    {
      id: uid(),
      name: "状态",
      type: "select",
      options: [
        { id: "todo", label: "待处理", color: "#8a8f8d" },
        { id: "doing", label: "进行中", color: "#3370ff" },
        { id: "done", label: "已完成", color: "#00a870" },
      ],
      width: 132,
    },
    { id: uid(), name: "标签", type: "multiSelect", options: [], width: 160 },
    { id: uid(), name: "截止日期", type: "date", options: [], width: 138 },
    { id: uid(), name: "已完成", type: "checkbox", options: [], width: 92 },
  ];
}

export async function localInvoke<T>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const db = loadDatabase();
  let result: unknown;

  switch (command) {
    case "bootstrap": {
      refreshBookNames(db);
      result = {
        workspaces: db.workspaces,
        books: db.books,
        documents: [...db.documents]
          .sort(
            (a, b) =>
              Number(a.isDeleted) - Number(b.isDeleted) ||
              Number(b.isPinned) - Number(a.isPinned) ||
              a.sortOrder - b.sortOrder ||
              b.updatedAt - a.updatedAt,
          )
          .map(toSummary),
        memos: sortMemos(db.memos),
        dataTables: [...db.dataTables].sort(
          (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
        ),
        links: computeDocumentLinks(db),
        settings: db.settings,
      } satisfies BootstrapPayload;
      break;
    }
    case "get_document": {
      const id = String(args.id);
      result = clone(findDocument(db, id));
      break;
    }
    case "create_document": {
      const input = args.input as CreateDocumentInput;
      if (!db.books.some((book) => book.id === input.bookId)) {
        throw new Error("目标知识库不存在");
      }
      if (input.parentId) {
        const parent = findDocument(db, input.parentId);
        if (parent.bookId !== input.bookId) throw new Error("父文档不属于当前知识库");
      }
      const now = Date.now();
      const siblings = db.documents.filter(
        (doc) => doc.bookId === input.bookId && doc.parentId === (input.parentId ?? null),
      );
      const contentText = input.contentText ?? "";
      const book = db.books.find((item) => item.id === input.bookId)!;
      const hasRichFallback = Boolean(
        input.contentHtml?.trim() || input.contentMarkdown?.trim(),
      );
      const contentJson = input.contentJson?.trim()
        ? input.contentJson
        : hasRichFallback
          ? ""
          : JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });
      const doc: DocumentDetail = {
        id: uid(),
        bookId: input.bookId,
        bookName: book.name,
        parentId: input.parentId ?? null,
        title: input.title?.trim() || "无标题文档",
        icon: input.icon ?? "file-text",
        contentJson,
        contentHtml: input.contentHtml ?? "<p></p>",
        contentMarkdown: input.contentMarkdown ?? "",
        contentText,
        excerpt: input.excerpt || makeExcerpt(contentText),
        wordCount: input.wordCount ?? estimateWordCount(contentText),
        isStarred: false,
        isPinned: false,
        isDeleted: false,
        version: 1,
        sortOrder:
          (siblings.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1) * 10,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      db.documents.push(doc);
      db.versions.push({
        id: uid(),
        documentId: doc.id,
        title: doc.title,
        contentJson: doc.contentJson,
        contentHtml: doc.contentHtml,
        contentMarkdown: doc.contentMarkdown,
        label: "初始版本",
        createdAt: now,
      });
      result = clone(doc);
      break;
    }
    case "save_document": {
      const input = args.input as SaveDocumentInput;
      const doc = findDocument(db, input.id);
      const now = Date.now();
      const title = input.title.trim() || "无标题文档";
      const changed = doc.contentJson !== input.contentJson || doc.title !== title;
      doc.title = title;
      doc.icon = input.icon;
      doc.contentJson = input.contentJson;
      doc.contentHtml = input.contentHtml;
      doc.contentMarkdown = input.contentMarkdown;
      doc.contentText = input.contentText;
      doc.excerpt = input.excerpt || makeExcerpt(input.contentText);
      doc.wordCount = input.wordCount || estimateWordCount(input.contentText);
      doc.version += 1;
      doc.updatedAt = now;
      if (changed) {
        const last = db.versions
          .filter((version) => version.documentId === doc.id)
          .sort((a, b) => b.createdAt - a.createdAt)[0];
        if (
          !last ||
          ((last.contentJson !== doc.contentJson || last.title !== doc.title) &&
            now - last.createdAt >= 60_000)
        ) {
          db.versions.push({
            id: uid(),
            documentId: doc.id,
            title: doc.title,
            contentJson: doc.contentJson,
            contentHtml: doc.contentHtml,
            contentMarkdown: doc.contentMarkdown,
            label: "自动快照",
            createdAt: now,
          });
        }
      }
      result = toSummary(doc);
      break;
    }
    case "toggle_star": {
      const doc = findDocument(db, String(args.id));
      doc.isStarred = !doc.isStarred;
      result = doc.isStarred;
      break;
    }
    case "toggle_pin": {
      const doc = findDocument(db, String(args.id));
      doc.isPinned = !doc.isPinned;
      result = doc.isPinned;
      break;
    }
    case "trash_document": {
      const id = String(args.id);
      const ids = subtreeIds(db, id);
      if (!ids.length) throw new Error("文档不存在");
      const now = Date.now();
      db.documents.forEach((doc) => {
        if (ids.includes(doc.id)) {
          doc.isDeleted = true;
          doc.deletedAt = now;
        }
      });
      result = db.documents.filter((doc) => ids.includes(doc.id)).map(toSummary);
      break;
    }
    case "restore_document": {
      const id = String(args.id);
      const ids = subtreeIds(db, id);
      if (!ids.length) throw new Error("文档不存在");
      db.documents.forEach((doc) => {
        if (ids.includes(doc.id)) {
          doc.isDeleted = false;
          doc.deletedAt = null;
        }
      });
      result = db.documents.filter((doc) => ids.includes(doc.id)).map(toSummary);
      break;
    }
    case "delete_document_permanently": {
      const ids = subtreeIds(db, String(args.id));
      db.documents = db.documents.filter((doc) => !ids.includes(doc.id));
      db.versions = db.versions.filter((version) => !ids.includes(version.documentId));
      result = null;
      break;
    }
    case "duplicate_document": {
      const source = findDocument(db, String(args.id));
      const now = Date.now();
      const copy: DocumentDetail = {
        ...clone(source),
        id: uid(),
        title: `${source.title}（副本）`,
        isStarred: false,
        isPinned: false,
        isDeleted: false,
        deletedAt: null,
        version: 1,
        sortOrder: source.sortOrder + 1,
        createdAt: now,
        updatedAt: now,
      };
      db.documents.push(copy);
      db.versions.push({
        id: uid(),
        documentId: copy.id,
        title: copy.title,
        contentJson: copy.contentJson,
        contentHtml: copy.contentHtml,
        contentMarkdown: copy.contentMarkdown,
        label: "初始版本",
        createdAt: now,
      });
      result = clone(copy);
      break;
    }
    case "move_document": {
      const input = args.input as MoveDocumentInput;
      const doc = findDocument(db, input.id);
      if (!db.books.some((book) => book.id === input.bookId)) {
        throw new Error("目标知识库不存在");
      }
      if (input.parentId) {
        if (input.parentId === input.id) throw new Error("文档不能移动到自身下面");
        if (subtreeIds(db, input.id).includes(input.parentId)) {
          throw new Error("文档不能移动到自己的子文档下面");
        }
        const parent = findDocument(db, input.parentId);
        if (parent.bookId !== input.bookId) throw new Error("父文档不属于目标知识库");
      }
      const oldBookId = doc.bookId;
      doc.bookId = input.bookId;
      doc.parentId = input.parentId ?? null;
      if (input.sortOrder != null) doc.sortOrder = input.sortOrder;
      doc.updatedAt = Date.now();
      if (oldBookId !== input.bookId) {
        subtreeIds(db, doc.id).forEach((id) => {
          const item = db.documents.find((candidate) => candidate.id === id);
          if (item) item.bookId = input.bookId;
        });
      }
      refreshBookNames(db);
      result = toSummary(doc);
      break;
    }
    case "create_book": {
      const now = Date.now();
      const workspaceId = db.workspaces[0]?.id ?? "workspace-default";
      const sortOrder =
        db.books
          .filter((item) => item.workspaceId === workspaceId)
          .reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;
      const book: Book = {
        id: uid(),
        workspaceId,
        name: String(args.name).trim(),
        description: String(args.description ?? "").trim(),
        icon: String(args.icon ?? "book-open"),
        color: String(args.color ?? "#00b96b"),
        sortOrder,
        createdAt: now,
        updatedAt: now,
      };
      if (!book.name) throw new Error("知识库名称不能为空");
      db.books.push(book);
      result = clone(book);
      break;
    }
    case "update_book": {
      const input = args.input as UpdateBookInput;
      const book = db.books.find((item) => item.id === input.id);
      if (!book) throw new Error("知识库不存在");
      if (input.name !== undefined && input.name.trim()) book.name = input.name.trim();
      if (input.description !== undefined) book.description = input.description;
      if (input.icon !== undefined) book.icon = input.icon;
      if (input.color !== undefined) book.color = input.color;
      book.updatedAt = Date.now();
      refreshBookNames(db);
      result = clone(book);
      break;
    }
    case "delete_book": {
      const id = String(args.id);
      if (db.documents.some((doc) => doc.bookId === id)) {
        throw new Error("知识库内仍有文档，无法删除");
      }
      db.books = db.books.filter((book) => book.id !== id);
      result = null;
      break;
    }
    case "create_memo": {
      const input = (args.input ?? {}) as CreateMemoInput;
      const now = Date.now();
      const memo: Memo = {
        id: uid(),
        title: String(input.title ?? "").trim(),
        content: String(input.content ?? ""),
        tags: normalizeMemoTags(input.tags),
        isPinned: false,
        createdAt: now,
        updatedAt: now,
      };
      db.memos.push(memo);
      result = clone(memo);
      break;
    }
    case "update_memo": {
      const input = args.input as UpdateMemoInput;
      const memo = findMemo(db, String(input.id));
      if (input.title !== undefined) memo.title = String(input.title).trim();
      if (input.content !== undefined) memo.content = String(input.content);
      if (input.tags !== undefined) memo.tags = normalizeMemoTags(input.tags);
      memo.updatedAt = Date.now();
      result = clone(memo);
      break;
    }
    case "delete_memo": {
      const id = String(args.id);
      findMemo(db, id);
      db.memos = db.memos.filter((memo) => memo.id !== id);
      result = null;
      break;
    }
    case "toggle_memo_pin": {
      const memo = findMemo(db, String(args.id));
      memo.isPinned = !memo.isPinned;
      result = memo.isPinned;
      break;
    }
    case "create_data_table": {
      const input = (args.input ?? {}) as CreateDataTableInput;
      const now = Date.now();
      const table: DataTable = {
        id: uid(),
        name: String(input.name ?? "").trim() || "未命名数据表",
        description: String(input.description ?? "").trim(),
        icon: String(input.icon ?? "database"),
        columns:
          Array.isArray(input.columns) && input.columns.length
            ? clone(input.columns)
            : defaultDataTableColumns(),
        rows: Array.isArray(input.rows) ? clone(input.rows) : [],
        createdAt: now,
        updatedAt: now,
      };
      db.dataTables.push(table);
      result = clone(table);
      break;
    }
    case "update_data_table": {
      const input = args.input as UpdateDataTableInput;
      const table = findDataTable(db, String(input.id));
      if (input.name !== undefined && input.name.trim()) {
        table.name = input.name.trim();
      }
      if (input.description !== undefined) {
        table.description = String(input.description);
      }
      if (input.icon !== undefined) table.icon = String(input.icon);
      if (Array.isArray(input.columns)) table.columns = clone(input.columns);
      if (Array.isArray(input.rows)) table.rows = clone(input.rows);
      table.updatedAt = Date.now();
      result = clone(table);
      break;
    }
    case "delete_data_table": {
      const id = String(args.id);
      findDataTable(db, id);
      db.dataTables = db.dataTables.filter((table) => table.id !== id);
      result = null;
      break;
    }
    case "search_documents": {
      const query = String(args.query ?? "").trim().toLowerCase();
      if (!query) {
        result = [];
        break;
      }
      const matches: SearchResult[] = db.documents
        .filter(
          (doc) =>
            !doc.isDeleted &&
            (doc.title.toLowerCase().includes(query) ||
              doc.contentText.toLowerCase().includes(query)),
        )
        .sort((a, b) => {
          const aTitle = Number(a.title.toLowerCase().includes(query));
          const bTitle = Number(b.title.toLowerCase().includes(query));
          return bTitle - aTitle || b.updatedAt - a.updatedAt;
        })
        .slice(0, 40)
        .map((doc) => {
          const index = doc.contentText.toLowerCase().indexOf(query);
          const start = Math.max(0, index - 36);
          const end = Math.min(doc.contentText.length, start + 132);
          return {
            id: doc.id,
            bookId: doc.bookId,
            bookName: doc.bookName,
            title: doc.title,
            excerpt: doc.contentText.slice(start, end),
            updatedAt: doc.updatedAt,
          };
        });
      result = matches;
      break;
    }
    case "list_versions": {
      const documentId = String(args.documentId);
      result = db.versions
        .filter((version) => version.documentId === documentId)
        .sort((a, b) => b.createdAt - a.createdAt);
      break;
    }
    case "snapshot_document": {
      const input = args.input as SnapshotInput;
      const doc = findDocument(db, input.documentId);
      const version: DocumentVersion = {
        id: uid(),
        documentId: doc.id,
        title: doc.title,
        contentJson: doc.contentJson,
        contentHtml: doc.contentHtml,
        contentMarkdown: doc.contentMarkdown,
        label: input.label?.trim() || "手动保存",
        createdAt: Date.now(),
      };
      db.versions.push(version);
      result = clone(version);
      break;
    }
    case "restore_version": {
      const version = db.versions.find((item) => item.id === String(args.versionId));
      if (!version) throw new Error("版本不存在");
      const doc = findDocument(db, version.documentId);
      const now = Date.now();
      db.versions.push({
        id: uid(),
        documentId: doc.id,
        title: doc.title,
        contentJson: doc.contentJson,
        contentHtml: doc.contentHtml,
        contentMarkdown: doc.contentMarkdown,
        label: "恢复前自动备份",
        createdAt: now,
      });
      doc.title = version.title;
      doc.contentJson = version.contentJson;
      doc.contentHtml = version.contentHtml;
      doc.contentMarkdown = version.contentMarkdown;
      doc.contentText = htmlToPlainText(version.contentHtml);
      doc.excerpt = makeExcerpt(doc.contentText);
      doc.wordCount = estimateWordCount(doc.contentText);
      doc.version += 1;
      doc.updatedAt = now;
      result = clone(doc);
      break;
    }
    case "set_setting": {
      db.settings[String(args.key)] = String(args.value);
      result = null;
      break;
    }
    case "get_plugin_data": {
      const pluginId = String(args.pluginId);
      const key = String(args.key);
      result = db.pluginData?.[pluginId]?.[key] ?? null;
      break;
    }
    case "set_plugin_data": {
      const pluginId = String(args.pluginId);
      const key = String(args.key);
      if (!db.pluginData) db.pluginData = {};
      if (!db.pluginData[pluginId]) db.pluginData[pluginId] = {};
      db.pluginData[pluginId][key] = String(args.value);
      result = null;
      break;
    }
    case "delete_plugin_data": {
      const pluginId = String(args.pluginId);
      const key = String(args.key);
      if (db.pluginData?.[pluginId]) {
        delete db.pluginData[pluginId][key];
      }
      result = null;
      break;
    }
    case "list_plugin_data": {
      const pluginId = String(args.pluginId);
      result = { ...(db.pluginData?.[pluginId] ?? {}) };
      break;
    }
    case "read_text_file":
    case "read_binary_file":
    case "write_text_file": {
      throw new Error("浏览器预览不支持直接访问本地文件");
    }
    case "scan_agent_skills":
      result = [];
      break;
    case "agent_list_directory": {
      if (
        !isMockUpdatePreview() ||
        db.settings.agentFileScope === "system"
      ) {
        throw new Error("浏览器预览无法访问本地工作区，请在桌面应用中使用");
      }
      result = [];
      break;
    }
    case "agent_read_file":
    case "agent_write_file":
    case "mcp_stdio_exchange": {
      throw new Error("浏览器预览不支持本地 Agent 系统能力，请在桌面应用中使用");
    }
    case "outbound_mcp_restart": {
      result = {
        running: false,
        port: Number(args.port) || 37821,
        endpoint: `http://127.0.0.1:${Number(args.port) || 37821}/mcp`,
        error: "浏览器预览不支持启动本地 MCP 服务，请在桌面应用中使用",
      };
      break;
    }
    case "outbound_mcp_status": {
      const port = Number(args.port) || 37821;
      result = {
        running: false,
        port,
        endpoint: `http://127.0.0.1:${port}/mcp`,
        error: null,
      };
      break;
    }
    case "mcp_bridge_respond": {
      result = null;
      break;
    }
    case "get_app_version": {
      result = __MAQUE_VERSION__;
      break;
    }
    case "check_update": {
      if (!isMockUpdatePreview()) {
        throw new Error("浏览器预览无法连接 GitHub Release，请在桌面应用中使用自动更新");
      }
      const latestVersion = previewNextVersion();
      const previewAsset = previewUpdateAsset(latestVersion);
      result = {
        currentVersion: __MAQUE_VERSION__,
        latestVersion,
        tagName: `v${latestVersion}`,
        releaseName: `麻雀文档 v${latestVersion}`,
        publishedAt: new Date().toISOString(),
        notes:
          "## 本次更新\n- 新增应用内更新，自动检查 GitHub Release 并提示下载安装\n- 默认探测可用 GitHub 镜像，照顾无法直连 GitHub 的网络环境\n- 更新后自动校验数据库版本，结构变化前会先备份数据库再执行迁移\n- 优化更新流程与桌面端设置体验",
        releaseUrl: "https://github.com/skywalkerch/maque/releases",
        asset: {
          name: previewAsset.name,
          size: 24_800_000,
          sha256: null,
          installKind: previewAsset.installKind,
        },
        hasUpdate: true,
        checkedAt: Date.now(),
      } satisfies UpdateInfo;
      break;
    }
    case "install_update": {
      if (!isMockUpdatePreview()) {
        throw new Error("浏览器预览不支持自动安装更新");
      }
      result = {
        message: "浏览器预览已完成更新流程模拟",
        autoRestart: false,
      } satisfies UpdateInstallResult;
      break;
    }
    default:
      throw new Error(`未知的本地命令：${command}`);
  }

  saveDatabase(db);
  return clone(result) as T;
}

export function resetLocalDatabase() {
  localStorage.removeItem(STORAGE_KEY);
}
