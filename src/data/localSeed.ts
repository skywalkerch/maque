import type {
  Book,
  DataTable,
  DocumentDetail,
  DocumentVersion,
  Memo,
  Workspace,
} from "../types";
import { htmlToPlainText, markdownToHtml } from "../lib/markdown";
import { estimateWordCount, makeExcerpt, uid } from "../lib/utils";

export interface LocalDatabase {
  workspaces: Workspace[];
  books: Book[];
  documents: DocumentDetail[];
  versions: DocumentVersion[];
  memos: Memo[];
  dataTables: DataTable[];
  settings: Record<string, string>;
  pluginData: Record<string, Record<string, string>>;
}

interface SeedDocument {
  id: string;
  bookId: string;
  parentId: string | null;
  title: string;
  icon: string;
  markdown: string;
  starred?: boolean;
  offset?: number;
  sortOrder: number;
}

const SEED_DOCUMENTS: SeedDocument[] = [
  {
    id: "doc-welcome",
    bookId: "book-start",
    parentId: null,
    title: "欢迎使用麻雀文档",
    icon: "sparrow",
    starred: true,
    sortOrder: 0,
    markdown:
      "# 欢迎使用麻雀文档\n\n**麻雀**是一款本地优先、完全离线可用的知识库应用。内容默认保存在本机 SQLite 数据库中，不依赖云端服务。\n\n> 💡 所有编辑都会防抖自动保存，并保留本地版本历史。中文输入法组合期间不会触发额外渲染或快捷键。\n\n## 你可以在这里做什么\n\n- [x] 创建知识库并整理多层级文档\n- [x] 使用富文本、表格、代码块和 Markdown 快捷输入\n- [x] 插入画板、脑图、Mermaid 图表与网页嵌入\n- [ ] 使用模板快速创建文档、小记和数据表\n\n## Markdown 与快捷键\n\n输入 `#`、`-`、`>` 和 ```` ``` ```` 即可使用 Markdown 输入规则。按 `Ctrl + K` 搜索，按 `Ctrl + /` 打开光标处功能面板，按 `Ctrl + S` 保存。\n\n> 好的工具应该让内容本身成为主角。\n",
  },
  {
    id: "doc-prd",
    bookId: "book-product",
    parentId: null,
    title: "麻雀桌面端产品需求文档",
    icon: "file-text",
    starred: true,
    sortOrder: 10,
    markdown:
      '# 麻雀桌面端产品需求文档\n\n本文定义麻雀桌面端第一阶段的离线能力、交互边界与验收标准。\n\n## 目标用户与场景\n\n- 需要离线沉淀个人或团队知识的用户\n- 关注中文输入体验和长文档编辑性能的用户\n- 需要图表、流程图和手绘图混合表达的场景\n\n## 第一阶段能力\n\n| 模块 | 能力 | 状态 |\n| --- | --- | --- |\n| 知识库 | 多知识库、文档树、收藏、回收站 | 本地可用 |\n| 编辑器 | 富文本、Markdown、版本历史 | 本地可用 |\n| 本地工具 | 画板、思维导图、图表与公式 | 本地可用 |\n\n## 相关内容\n\n<div data-type="doc-reference" data-doc-id="doc-architecture" data-doc-title="技术架构与离线存储方案" data-doc-excerpt="桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。" data-doc-book="研发文档" data-doc-updated-at="0"></div>\n\n<div data-type="memo-block" data-memo-id="memo-writing-principles" data-memo-title="写作时的三个提醒" data-memo-excerpt="先写清楚，再写漂亮。" data-memo-updated-at="0"></div>\n\n<div data-type="database-block" data-table-id="table-content-calendar" data-table-title="内容选题库" data-table-icon="database"></div>\n',
  },
  {
    id: "doc-changelog",
    bookId: "book-product",
    parentId: "doc-prd",
    title: "版本迭代记录",
    icon: "git-branch",
    sortOrder: 11,
    markdown:
      "# 版本迭代记录\n\n当前阶段：本地离线 MVP。\n\n- 0.1.0：完成桌面壳、SQLite 数据层、富文本编辑、绘图与嵌入基础能力。\n",
  },
  {
    id: "doc-architecture",
    bookId: "book-engineering",
    parentId: null,
    title: "技术架构与离线存储方案",
    icon: "cpu",
    starred: true,
    sortOrder: 20,
    markdown:
      '# 技术架构与离线存储方案\n\n桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。\n\n## 编辑器数据流\n\n1. TipTap 维护 ProseMirror 文档模型，输入过程不触发 React 整树重渲染。\n2. 内容变化后延迟序列化，并在防抖窗口结束后写入 SQLite。\n3. 版本历史保存 JSON、HTML 与 Markdown，恢复前自动备份当前内容。\n\n```mermaid\nflowchart LR\n  A[输入] --> B[ProseMirror]\n  B --> C[防抖序列化]\n  C --> D[(SQLite)]\n```\n\n```typescript\ntype SaveDocument = {\n  id: string\n  title: string\n  contentJson: string\n  contentMarkdown: string\n}\n\nasync function save(input: SaveDocument) {\n  return invoke(\'save_document\', { input })\n}\n```\n\n## 延伸阅读\n\n<div data-type="doc-reference" data-doc-id="doc-welcome" data-doc-title="欢迎使用麻雀文档" data-doc-excerpt="麻雀是一款本地优先、完全离线可用的知识库应用。" data-doc-book="开始使用" data-doc-updated-at="0"></div>\n',
  },
  {
    id: "doc-personal",
    bookId: "book-personal",
    parentId: null,
    title: "2026 年度个人计划",
    icon: "target",
    sortOrder: 30,
    markdown:
      "# 2026 年度个人计划\n\n把注意力放在长期有价值的事情上，持续记录，定期复盘。\n\n- [x] 完成个人知识库的离线化整理\n- [ ] 每月输出一篇深度技术文章\n- [ ] 系统学习一本技术书籍并整理读书笔记\n",
  },
];

export function createSeedDatabase(): LocalDatabase {
  const now = Date.now();
  const workspaceId = "workspace-default";
  const workspaces: Workspace[] = [
    {
      id: workspaceId,
      name: "麻雀工作台",
      icon: "sparkles",
      color: "#00b96b",
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const books: Book[] = [
    {
      id: "book-start",
      workspaceId,
      name: "开始使用",
      description: "了解麻雀的核心能力与快捷操作",
      icon: "sparkles",
      color: "#00b96b",
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "book-product",
      workspaceId,
      name: "产品设计",
      description: "需求、原型与版本规划",
      icon: "layout-dashboard",
      color: "#3370ff",
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "book-engineering",
      workspaceId,
      name: "研发文档",
      description: "架构设计、接口约定与工程实践",
      icon: "code-2",
      color: "#7e45e8",
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "book-personal",
      workspaceId,
      name: "个人成长",
      description: "计划、复盘与知识沉淀",
      icon: "sprout",
      color: "#ed740c",
      sortOrder: 3,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const bookNameMap = new Map(books.map((book) => [book.id, book.name]));
  const documents: DocumentDetail[] = SEED_DOCUMENTS.map((seed) => {
    const contentHtml = markdownToHtml(seed.markdown);
    const contentText = htmlToPlainText(contentHtml);
    const timestamp = now - (seed.offset ?? 0);
    return {
      id: seed.id,
      bookId: seed.bookId,
      bookName: bookNameMap.get(seed.bookId) ?? "",
      parentId: seed.parentId,
      title: seed.title,
      icon: seed.icon,
      contentJson: "",
      contentHtml,
      contentMarkdown: seed.markdown,
      contentText,
      excerpt: makeExcerpt(contentText),
      wordCount: estimateWordCount(contentText),
      isStarred: Boolean(seed.starred),
      isPinned: false,
      isDeleted: false,
      version: 1,
      sortOrder: seed.sortOrder,
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null,
    };
  });

  const versions: DocumentVersion[] = documents.map((doc) => ({
    id: uid(),
    documentId: doc.id,
    title: doc.title,
    contentJson: doc.contentJson,
    contentHtml: doc.contentHtml,
    contentMarkdown: doc.contentMarkdown,
    label: "初始版本",
    createdAt: doc.createdAt,
  }));

  return {
    workspaces,
    books,
    documents,
    versions,
    memos: createSeedMemos(),
    dataTables: createSeedDataTables(),
    settings: {},
    pluginData: {},
  };
}

export function createSeedDataTables(): DataTable[] {
  const now = Date.now();
  return [
    {
      id: "table-content-calendar",
      name: "内容选题库",
      description: "管理文章选题、状态、负责人和发布节奏",
      icon: "database",
      columns: [
        { id: "col-title", name: "选题", type: "text", options: [], width: 250 },
        {
          id: "col-status",
          name: "状态",
          type: "select",
          options: [
            { id: "idea", label: "待选题", color: "#8a8f8d" },
            { id: "writing", label: "撰写中", color: "#3370ff" },
            { id: "review", label: "待审核", color: "#ed740c" },
            { id: "published", label: "已发布", color: "#00a870" },
          ],
          width: 132,
        },
        { id: "col-owner", name: "负责人", type: "text", options: [], width: 130 },
        {
          id: "col-priority",
          name: "优先级",
          type: "select",
          options: [
            { id: "p0", label: "P0", color: "#df2a3f" },
            { id: "p1", label: "P1", color: "#ed740c" },
            { id: "p2", label: "P2", color: "#3370ff" },
          ],
          width: 104,
        },
        { id: "col-due", name: "截止日期", type: "date", options: [], width: 138 },
        { id: "col-published", name: "已发布", type: "checkbox", options: [], width: 92 },
        { id: "col-link", name: "发布链接", type: "url", options: [], width: 210 },
      ],
      rows: [
        {
          id: "row-content-1",
          cells: {
            "col-title": "麻雀桌面端离线知识库设计复盘",
            "col-status": "writing",
            "col-owner": "我",
            "col-priority": "p0",
            "col-due": "2026-12-31",
            "col-published": false,
            "col-link": "",
          },
          createdAt: now - 86_400_000 * 4,
          updatedAt: now - 3_600_000,
        },
        {
          id: "row-content-2",
          cells: {
            "col-title": "如何构建流畅的中文写作体验",
            "col-status": "review",
            "col-owner": "我",
            "col-priority": "p1",
            "col-due": "2027-01-04",
            "col-published": false,
            "col-link": "",
          },
          createdAt: now - 86_400_000 * 2,
          updatedAt: now - 5_400_000,
        },
        {
          id: "row-content-3",
          cells: {
            "col-title": "个人知识管理的本地化实践",
            "col-status": "published",
            "col-owner": "我",
            "col-priority": "p2",
            "col-due": "2026-12-20",
            "col-published": true,
            "col-link": "",
          },
          createdAt: now - 86_400_000 * 9,
          updatedAt: now - 86_400_000,
        },
        {
          id: "row-content-4",
          cells: {
            "col-title": "知识图谱与双向引用工作流",
            "col-status": "idea",
            "col-owner": "",
            "col-priority": "p1",
            "col-due": "",
            "col-published": false,
            "col-link": "",
          },
          createdAt: now - 86_400_000,
          updatedAt: now - 1_800_000,
        },
      ],
      createdAt: now - 86_400_000 * 12,
      updatedAt: now - 3_600_000,
    },
    {
      id: "table-reading-list",
      name: "读书清单",
      description: "记录想读、在读和已读完的书",
      icon: "book-open",
      columns: [
        { id: "book-title", name: "书名", type: "text", options: [], width: 230 },
        { id: "book-author", name: "作者", type: "text", options: [], width: 130 },
        {
          id: "book-status",
          name: "阅读状态",
          type: "select",
          options: [
            { id: "want", label: "想读", color: "#8a8f8d" },
            { id: "reading", label: "正在读", color: "#3370ff" },
            { id: "done", label: "已读完", color: "#00a870" },
          ],
          width: 132,
        },
        { id: "book-rating", name: "评分", type: "number", options: [], width: 90 },
        { id: "book-finished", name: "已读完", type: "checkbox", options: [], width: 92 },
        { id: "book-notes", name: "读书笔记", type: "longText", options: [], width: 260 },
      ],
      rows: [
        {
          id: "row-book-1",
          cells: {
            "book-title": "卡片笔记写作法",
            "book-author": "申克·阿伦斯",
            "book-status": "reading",
            "book-rating": 4.5,
            "book-finished": false,
            "book-notes": "把输入转成自己的语言，持续建立概念之间的连接。",
          },
          createdAt: now - 86_400_000 * 3,
          updatedAt: now - 7_200_000,
        },
        {
          id: "row-book-2",
          cells: {
            "book-title": "设计心理学",
            "book-author": "唐·诺曼",
            "book-status": "want",
            "book-rating": 0,
            "book-finished": false,
            "book-notes": "",
          },
          createdAt: now - 86_400_000,
          updatedAt: now - 86_400_000,
        },
        {
          id: "row-book-3",
          cells: {
            "book-title": "思考，快与慢",
            "book-author": "丹尼尔·卡尼曼",
            "book-status": "done",
            "book-rating": 5,
            "book-finished": true,
            "book-notes": "区分直觉系统与理性系统，做重要决策时主动放慢。",
          },
          createdAt: now - 86_400_000 * 14,
          updatedAt: now - 86_400_000 * 2,
        },
      ],
      createdAt: now - 86_400_000 * 15,
      updatedAt: now - 7_200_000,
    },
  ];
}

export function createSeedMemos(): Memo[] {
  const now = Date.now();
  return [
    {
      id: "memo-writing-principles",
      title: "写作时的三个提醒",
      content:
        "先写清楚，再写漂亮。\n每段只表达一个核心意思。\n引用别人的观点时，补上自己的判断。",
      tags: ["写作", "方法"],
      isPinned: true,
      createdAt: now - 86_400_000 * 3,
      updatedAt: now - 3_600_000 * 2,
    },
    {
      id: "memo-weekly-ideas",
      title: "本周灵感收集",
      content:
        "把零散想法先放进小记，等需要写文档时再整理成结构。\n可以在文档的 / 面板里直接搜索并引用小记内容。",
      tags: ["灵感", "待整理"],
      isPinned: false,
      createdAt: now - 86_400_000,
      updatedAt: now - 1_800_000,
    },
  ];
}
