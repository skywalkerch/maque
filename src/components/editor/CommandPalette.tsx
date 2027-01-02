import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Input, type InputRef } from "antd";
import { AnimatePresence, motion } from "motion/react";
import { TWEEN_EXIT, TWEEN_FAST } from "../../lib/motion";
import {
  AtSign,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCheck,
  ChevronsDownUp,
  Code2,
  Columns2,
  FileText,
  FileUp,
  GitBranch,
  Globe2,
  Heading1,
  Heading2,
  Heading3,
  Image,
  ImagePlus,
  Images,
  Kanban,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  LockKeyhole,
  MessageSquareText,
  Minus,
  Network,
  PencilRuler,
  Quote,
  Redo2,
  Save,
  Search,
  Sigma,
  Smile,
  Sparkles,
  SquareCode,
  StickyNote,
  Table2,
  Type,
  Undo2,
  Vote,
  Workflow,
} from "../ui/icons";
import type { Editor } from "@tiptap/react";
import { getCaretCoords } from "../../editor/caret";
import { flushPendingEditors } from "../../editor/bridge";
import { useAppStore } from "../../store/useAppStore";
import { matchesBinding, shortcutFor } from "../../lib/shortcuts";
import { cn, getMemoTitle, makeExcerpt } from "../../lib/utils";
import { markdownToPlainText } from "../../lib/markdown";
import { useDisabledPlugins } from "../../plugins/hooks";
import { isPluginEnabled } from "../../plugins/registry";

const DEFAULT_TEXT_DIAGRAM = `sequenceDiagram
  participant U as 用户
  participant A as 应用
  participant D as 本地数据库
  U->>A: 打开文档
  A->>D: 读取内容
  D-->>A: 返回快照
  A-->>U: 渲染页面`;

const FLOWCHART_TEMPLATE = `flowchart TD
  A[开始] --> B[收集需求]
  B --> C{方案可行？}
  C -->|是| D[进入实现]
  C -->|否| E[调整方案]
  E --> B
  D --> F[完成]`;

const UML_TEMPLATE = `classDiagram
  class Document {
    +String id
    +String title
    +save()
  }
  class Book {
    +String name
    +addDocument()
  }
  Book "1" o-- "*" Document`;

const DEFAULT_POLL_OPTIONS = JSON.stringify([
  { id: "opt-1", label: "方案 A", votes: 0 },
  { id: "opt-2", label: "方案 B", votes: 0 },
]);

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function todayDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function currentMonthString() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

type CommandGroup =
  | "基础格式"
  | "基础内容"
  | "画板类"
  | "数据表"
  | "程序员专区"
  | "布局和样式"
  | "小工具"
  | "AI"
  | "小记"
  | "文档"
  | "操作";

interface CommandItem {
  id: string;
  group: CommandGroup;
  title: string;
  description: string;
  keywords: string[];
  slashAlias?: string;
  aliases?: string[];
  shortcut?: string;
  recentLabel?: string;
  icon: ReactNode;
  run: () => void;
}

function normalizeAlias(value: string) {
  return value.trim().toLowerCase().replace(/^\/+/, "");
}

function commandAliases(item: CommandItem) {
  const values = [item.slashAlias, ...(item.aliases ?? [])]
    .filter((value): value is string => Boolean(value))
    .map(normalizeAlias);
  return Array.from(new Set(values));
}

function displayAlias(item: CommandItem) {
  if (item.slashAlias) return item.slashAlias;
  const first = item.aliases?.[0];
  return first ? `/${normalizeAlias(first)}` : undefined;
}

function matchesCommandKeyword(
  keyword: string,
  values: Array<string | null | undefined>,
) {
  const tokens = keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return true;
  const haystack = values.filter(Boolean).join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function scoreCommandMatch(keyword: string, item: CommandItem) {
  const raw = keyword.trim().toLowerCase();
  if (!raw) return 0;
  const aliases = commandAliases(item);
  const aliasQuery = raw.replace(/^\/+/, "");
  const isSlashQuery = /^\/[^\s]+$/.test(raw);
  if (isSlashQuery && aliasQuery) {
    if (aliases.includes(aliasQuery)) return -3;
    if (aliases.some((alias) => alias.startsWith(aliasQuery))) return -2;
    const directMatch = [
      item.title.toLowerCase(),
      ...item.keywords.map((value) => value.toLowerCase()),
      ...aliases,
    ].some((value) => value.startsWith(aliasQuery));
    if (!directMatch) return null;
  }
  const tokens = raw
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.replace(/^\/+/, ""))
    .filter(Boolean);
  if (!tokens.length) return raw === "/" ? 0 : null;
  const title = item.title.toLowerCase();
  const description = item.description.toLowerCase();
  const group = item.group.toLowerCase();
  const keywords = item.keywords.map((value) => value.toLowerCase());
  const matchesToken = (token: string) => {
    const asciiToken = /^[a-z0-9_@]+$/.test(token);
    const matchesValue = (value: string) =>
      value === token ||
      value.startsWith(token) ||
      (!asciiToken && value.includes(token));
    if (aliases.some((alias) => alias.startsWith(token))) return true;
    if (matchesValue(title) || matchesValue(group) || matchesValue(description)) {
      return true;
    }
    return keywords.some(
      (value) =>
        matchesValue(value) ||
        value
          .split(/[\s·/_-]+/)
          .some(
            (part) =>
              part === token ||
              part.startsWith(token) ||
              (!asciiToken && part.includes(token)),
          ),
    );
  };
  if (!tokens.every(matchesToken)) return null;
  return Math.max(
    ...tokens.map((token) => {
      if (aliases.includes(token)) return -2;
      if (aliases.some((alias) => alias.startsWith(token))) return -1;
      if (title === token) return 0;
      if (title.startsWith(token)) return 1;
      if (
        keywords.some(
          (value) =>
            value === token ||
            value.split(/[\s·/_-]+/).some((part) => part === token),
        )
      ) {
        return 1;
      }
      if (title.includes(token) || group === token) return 3;
      return 6;
    }),
  );
}

const RECENT_STORAGE_KEY = "maque-command-recent";
const DEFAULT_RECENT_IDS = ["board", "mindmap", "image"];
const QUICK_FORMAT_IDS = [
  "paragraph",
  "heading-1",
  "heading-2",
  "heading-3",
  "bullet-list",
  "ordered-list",
  "task-list",
  "inline-code",
];

const DISCOVERY_GROUPS: Array<{
  title: string;
  ids: string[];
  layout: "grid" | "list";
}> = [
  { title: "基础格式", ids: QUICK_FORMAT_IDS, layout: "grid" },
  { title: "画板类", ids: ["board", "mindmap", "flowchart"], layout: "list" },
  { title: "数据表", ids: ["datatable", "album", "kanban"], layout: "list" },
  {
    title: "程序员专区",
    ids: ["code-block", "uml", "mermaid"],
    layout: "list",
  },
  {
    title: "布局和样式",
    ids: [
      "callout",
      "details",
      "columns",
      "blockquote",
      "divider",
      "emoji",
      "gallery",
    ],
    layout: "list",
  },
  {
    title: "小工具",
    ids: [
      "mention",
      "knowledge-content",
      "todos",
      "sticker",
      "calendar",
      "date",
      "poll",
      "checkin",
      "encrypted",
      "local-file",
    ],
    layout: "list",
  },
  {
    title: "基础内容",
    ids: [
      "table",
      "image",
      "link",
      "wiki-link",
      "embed",
      "wiki-embed",
      "formula",
    ],
    layout: "list",
  },
  { title: "智能专区", ids: ["ai-assist"], layout: "list" },
];

function readRecentIds() {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return DEFAULT_RECENT_IDS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_RECENT_IDS;
    const ids = parsed.filter(
      (value): value is string => typeof value === "string" && Boolean(value),
    );
    return ids.length ? ids.slice(0, 5) : DEFAULT_RECENT_IDS;
  } catch {
    return DEFAULT_RECENT_IDS;
  }
}

export function CommandPalette({
  editor,
  open,
  onClose,
  onInsertImage,
  onInsertLink,
  onInsertEmbed,
  onOpenDrawing,
  onOpenWhiteboard,
  onAddSticker,
  onOpenAi,
  onInsertGallery,
  onInsertLocalFile,
  onOpenEmojiPicker,
  onOpenContentPicker,
}: {
  editor: Editor;
  open: boolean;
  onClose: (refocusEditor?: boolean) => void;
  onInsertImage: () => void;
  onInsertLink: () => void;
  onInsertEmbed: () => void;
  onOpenDrawing: (kind: "board" | "mindmap") => void;
  onOpenWhiteboard: () => void;
  onAddSticker: () => void;
  onOpenAi: () => void;
  onInsertGallery: (variant: "gallery" | "album") => void;
  onInsertLocalFile: () => void;
  onOpenEmojiPicker: () => void;
  onOpenContentPicker: (
    mode: "reference" | "mention" | "wiki" | "embed",
  ) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentIds());
  const [position, setPosition] = useState({
    left: 24,
    top: 96,
    placement: "bottom" as "bottom" | "top",
  });
  const inputRef = useRef<InputRef | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const memos = useAppStore((state) => state.memos);
  const documents = useAppStore((state) => state.documents);
  const dataTables = useAppStore((state) => state.dataTables);
  const currentDocId = useAppStore((state) => state.document?.id ?? null);
  const disabledPlugins = useDisabledPlugins();
  const memosEnabled = isPluginEnabled("memos", disabledPlugins);
  const databasesEnabled = isPluginEnabled("databases", disabledPlugins);
  const agentEnabled = isPluginEnabled("agent", disabledPlugins);
  const todosEnabled = isPluginEnabled("todos", disabledPlugins);
  const whiteboardEnabled = isPluginEnabled("whiteboard", disabledPlugins);
  const stickersEnabled = isPluginEnabled("stickers", disabledPlugins);

  const commands = useMemo<CommandItem[]>(
    () => {
      const allCommands: CommandItem[] = [
      {
        id: "paragraph",
        group: "基础格式",
        title: "正文",
        description: "切换为普通段落",
        keywords: ["paragraph", "text", "p", "zhengwen", "wz"],
        slashAlias: "/zw",
        aliases: ["wz", "p"],
        shortcut: "Ctrl+Alt+0",
        icon: <Type size={17} />,
        run: () => editor.chain().focus().setParagraph().run(),
      },
      {
        id: "heading-1",
        group: "基础格式",
        title: "一级标题",
        description: "文档中的主要章节标题",
        keywords: ["h1", "heading", "title", "标题1", "biaoti1"],
        slashAlias: "/bt1",
        aliases: ["h1"],
        shortcut: "Ctrl+Alt+1",
        icon: <Heading1 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 1 }).run(),
      },
      {
        id: "heading-2",
        group: "基础格式",
        title: "二级标题",
        description: "章节下的小节标题",
        keywords: ["h2", "heading", "subtitle", "标题2", "biaoti2"],
        slashAlias: "/bt2",
        aliases: ["h2"],
        shortcut: "Ctrl+Alt+2",
        icon: <Heading2 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 2 }).run(),
      },
      {
        id: "heading-3",
        group: "基础格式",
        title: "三级标题",
        description: "更细层次的段落标题",
        keywords: ["h3", "heading", "标题3", "biaoti3"],
        slashAlias: "/bt3",
        aliases: ["h3"],
        shortcut: "Ctrl+Alt+3",
        icon: <Heading3 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 3 }).run(),
      },
      {
        id: "bullet-list",
        group: "基础格式",
        title: "无序列表",
        description: "用圆点组织并列内容",
        keywords: ["ul", "list", "bullet", "无序", "wuxuliebiao"],
        slashAlias: "/wxlb",
        aliases: ["ul"],
        shortcut: "Ctrl+Shift+8",
        icon: <List size={17} />,
        run: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        id: "ordered-list",
        group: "基础格式",
        title: "有序列表",
        description: "用数字组织步骤或顺序",
        keywords: ["ol", "list", "number", "有序", "youxuliebiao"],
        slashAlias: "/yxlb",
        aliases: ["ol"],
        shortcut: "Ctrl+Shift+7",
        icon: <ListOrdered size={17} />,
        run: () => editor.chain().focus().toggleOrderedList().run(),
      },
      {
        id: "task-list",
        group: "基础格式",
        title: "任务列表",
        description: "可勾选的待办事项",
        keywords: ["todo", "task", "check", "待办", "任务", "renwuliebiao"],
        slashAlias: "/rwlb",
        aliases: ["todo"],
        shortcut: "Ctrl+Shift+9",
        icon: <ListTodo size={17} />,
        run: () => editor.chain().focus().toggleTaskList().run(),
      },
      {
        id: "todos",
        group: "小工具",
        title: "待办清单",
        description: "打开本地待办工作台，管理优先级、日期和标签",
        keywords: ["todo", "todos", "task", "待办", "清单", "daiban"],
        slashAlias: "/dbqd",
        aliases: ["todo", "todos", "daiban", "dbqd"],
        recentLabel: "待办清单",
        icon: <ListTodo size={17} />,
        run: () => useAppStore.getState().setNavigation({ type: "todos" }),
      },
      {
        id: "sticker",
        group: "布局和样式",
        title: "自由贴纸",
        description: "在正文任意位置贴放文字与表情贴纸",
        keywords: ["sticker", "stickers", "贴纸", "表情贴纸", "tiezhi", "tz"],
        slashAlias: "/tz",
        aliases: ["sticker", "tiezhi", "tz"],
        recentLabel: "自由贴纸",
        icon: <Smile size={17} />,
        run: () => onAddSticker(),
      },
      {
        id: "inline-code",
        group: "基础格式",
        title: "行内代码",
        description: "将选中文字标记为代码",
        keywords: ["code", "inline", "行内代码", "hangneidaima"],
        slashAlias: "/hndm",
        aliases: ["code"],
        shortcut: "Ctrl+E",
        icon: <Code2 size={17} />,
        run: () => editor.chain().focus().toggleCode().run(),
      },
      {
        id: "blockquote",
        group: "布局和样式",
        title: "引用",
        description: "插入引用格式",
        keywords: ["quote", "blockquote", "引用", "yinyong"],
        slashAlias: "/yy",
        aliases: ["quote", "yinyong"],
        shortcut: "Ctrl+Shift+B",
        recentLabel: "引用",
        icon: <Quote size={17} />,
        run: () => editor.chain().focus().toggleBlockquote().run(),
      },
      {
        id: "code-block",
        group: "程序员专区",
        title: "代码块",
        description: "支持多标签、多语言高亮与折叠",
        keywords: ["code", "pre", "代码", "daimakuai"],
        slashAlias: "/dmk",
        aliases: ["code", "daimakuai"],
        shortcut: "Ctrl+Alt+C",
        recentLabel: "代码块",
        icon: <SquareCode size={17} />,
        run: () => editor.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: "callout",
        group: "布局和样式",
        title: "高亮块",
        description: "用彩色背景来高亮提示",
        keywords: ["callout", "tip", "warning", "提示", "高亮块", "gaoliangkuai"],
        slashAlias: "/glk",
        aliases: ["callout", "gaoliangkuai"],
        recentLabel: "高亮块",
        icon: <MessageSquareText size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "callout",
              attrs: { type: "info", emoji: "💡" },
              content: [{ type: "paragraph" }],
            })
            .run(),
      },
      {
        id: "table",
        group: "基础内容",
        title: "表格",
        description: "插入 3 × 3 可编辑表格",
        keywords: ["table", "grid", "表格", "biaoge"],
        slashAlias: "/bg",
        aliases: ["table", "biaoge"],
        recentLabel: "表格",
        icon: <Table2 size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run(),
      },
      {
        id: "image",
        group: "基础内容",
        title: "本地图片",
        description: "从本机选择图片并嵌入文档",
        keywords: ["image", "photo", "picture", "图片", "tupian"],
        slashAlias: "/tupian",
        aliases: ["img", "image", "tupian"],
        recentLabel: "图片",
        icon: <ImagePlus size={17} />,
        run: onInsertImage,
      },
      {
        id: "link",
        group: "基础内容",
        title: "链接",
        description: "为选中文本添加或编辑链接",
        keywords: ["link", "url", "href", "链接", "lianjie"],
        slashAlias: "/lj",
        aliases: ["link", "lianjie"],
        icon: <Link2 size={17} />,
        run: onInsertLink,
      },
      {
        id: "embed",
        group: "基础内容",
        title: "网页嵌入 / 书签",
        description: "嵌入音乐、视频、PDF、Figma、Draw.io 或书签卡片",
        keywords: ["embed", "iframe", "bookmark", "嵌入", "网页", "书签", "qianru"],
        slashAlias: "/qr",
        aliases: ["embed", "qianru"],
        recentLabel: "嵌入",
        icon: <Globe2 size={17} />,
        run: onInsertEmbed,
      },
      {
        id: "wiki-link",
        group: "基础内容",
        title: "双链",
        description: "链接到知识库中的另一篇文档",
        keywords: [
          "wiki",
          "wikilink",
          "backlink",
          "双链",
          "双向链接",
          "[[",
          "shuanglian",
        ],
        slashAlias: "/sl",
        aliases: ["wiki", "wikilink", "shuanglian"],
        recentLabel: "双链",
        icon: <Link2 size={17} />,
        run: () => onOpenContentPicker("wiki"),
      },
      {
        id: "wiki-embed",
        group: "基础内容",
        title: "嵌入文档",
        description: "在文档中显示另一篇文档或图片",
        keywords: [
          "embed",
          "transclusion",
          "wiki",
          "嵌入",
          "嵌入文档",
          "引入",
          "![[",
          "qianruwendang",
        ],
        slashAlias: "/qrd",
        aliases: ["wikembed", "embeddoc", "qianruwendang"],
        recentLabel: "嵌入文档",
        icon: <BookOpen size={17} />,
        run: () => onOpenContentPicker("embed"),
      },
      {
        id: "divider",
        group: "布局和样式",
        title: "插入分割线",
        description: "分割线",
        keywords: ["hr", "divider", "line", "分割线", "fengexian"],
        slashAlias: "/fgx",
        aliases: ["hr", "divider", "fengexian"],
        icon: <Minus size={17} />,
        run: () => editor.chain().focus().setHorizontalRule().run(),
      },
      {
        id: "formula",
        group: "基础内容",
        title: "公式",
        description: "输入 LaTeX，实时预览并跟随文本对齐",
        keywords: [
          "math",
          "latex",
          "formula",
          "katex",
          "公式",
          "公式块",
          "行内公式",
          "gongshi",
        ],
        slashAlias: "/gs",
        aliases: ["math", "latex", "gongshi"],
        recentLabel: "公式",
        icon: <Sigma size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "math",
              attrs: { latex: "" },
            })
            .run(),
      },
      {
        id: "board",
        group: "画板类",
        title: "画板",
        description: "可插入图形、连线和图片等",
        keywords: ["board", "draw", "whiteboard", "画图", "自由画图", "画板", "huaban"],
        slashAlias: "/hb",
        aliases: ["board", "huaban"],
        recentLabel: "画板",
        icon: <PencilRuler size={17} />,
        run: () => onOpenDrawing("board"),
      },
      {
        id: "freeboard",
        group: "画板类",
        title: "自由画板",
        description: "手绘风无限画布，可嵌入文档",
        keywords: [
          "freeboard",
          "whiteboard",
          "draw",
          "sketch",
          "画图",
          "自由画板",
          "zyb",
        ],
        slashAlias: "/zyb",
        aliases: ["freeboard", "whiteboard", "zyb"],
        recentLabel: "自由画板",
        icon: <PencilRuler size={17} />,
        run: onOpenWhiteboard,
      },
      {
        id: "mindmap",
        group: "画板类",
        title: "思维导图",
        description: "用于梳理信息和头脑风暴",
        keywords: ["mindmap", "brain", "tree", "思维导图", "脑图", "siweidaotu"],
        slashAlias: "/swdt",
        aliases: ["mindmap", "siweidaotu"],
        recentLabel: "思维导图",
        icon: <Network size={17} />,
        run: () => onOpenDrawing("mindmap"),
      },
      {
        id: "flowchart",
        group: "画板类",
        title: "流程图",
        description: "用于绘制流程",
        keywords: ["flowchart", "flow", "流程", "流程图", "liuchengtu"],
        slashAlias: "/lct",
        aliases: ["flowchart", "liuchengtu"],
        recentLabel: "流程图",
        icon: <Workflow size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "diagramBlock",
              attrs: { code: FLOWCHART_TEMPLATE, svg: "" },
            })
            .run(),
      },
      {
        id: "datatable",
        group: "数据表",
        title: "数据表",
        description: "支持数据的筛选、分组和排序",
        keywords: ["database", "datatable", "数据表", "多维表格", "shujubiao"],
        slashAlias: "/sjb",
        aliases: ["database", "shujubiao"],
        recentLabel: "数据表",
        icon: <Table2 size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          void useAppStore
            .getState()
            .createDataTable({ name: "未命名数据表" })
            .then((table) => {
              if (!table) return;
              editor
                .chain()
                .focus()
                .insertContentAt(insertAt, {
                  type: "databaseBlock",
                  attrs: {
                    tableId: table.id,
                    title: table.name,
                    icon: table.icon,
                  },
                })
                .run();
            });
        },
      },
      {
        id: "album",
        group: "数据表",
        title: "画册",
        description: "用于展示图片集",
        keywords: ["album", "gallery", "画册", "huace", "图片集"],
        slashAlias: "/hc",
        aliases: ["album", "huace"],
        recentLabel: "画册",
        icon: <Image size={17} />,
        run: () => onInsertGallery("album"),
      },
      {
        id: "kanban",
        group: "数据表",
        title: "看板",
        description: "用于任务管理",
        keywords: ["kanban", "board", "task", "看板", "kanbanban", "任务管理"],
        slashAlias: "/kb",
        aliases: ["kanban", "kanbanban"],
        recentLabel: "看板",
        icon: <Kanban size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({ type: "kanbanBlock" })
            .run(),
      },
      {
        id: "uml",
        group: "程序员专区",
        title: "UML 图",
        description: "支持用例图、类图、时序图等",
        keywords: ["uml", "class", "sequence", "uml图", "类图"],
        slashAlias: "/uml",
        aliases: ["uml"],
        recentLabel: "UML 图",
        icon: <GitBranch size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "diagramBlock",
              attrs: { code: UML_TEMPLATE, svg: "" },
            })
            .run(),
      },
      {
        id: "mermaid",
        group: "程序员专区",
        title: "文本绘图",
        description: "支持 Mermaid 等文本绘图",
        keywords: ["mermaid", "plantuml", "diagram", "文本绘图", "wenbentu"],
        slashAlias: "/wbt",
        aliases: ["mermaid", "wenbentu"],
        recentLabel: "文本绘图",
        icon: <FileText size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "diagramBlock",
              attrs: { code: DEFAULT_TEXT_DIAGRAM, svg: "" },
            })
            .run(),
      },
      {
        id: "details",
        group: "布局和样式",
        title: "折叠块",
        description: "可折叠内容",
        keywords: ["details", "collapse", "fold", "折叠块", "zhediekuai"],
        slashAlias: "/zdk",
        aliases: ["details", "zhediekuai"],
        recentLabel: "折叠块",
        icon: <ChevronsDownUp size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "detailsBlock",
              attrs: { summary: "折叠内容", open: true },
              content: [{ type: "paragraph" }],
            })
            .run(),
      },
      {
        id: "columns",
        group: "布局和样式",
        title: "分栏卡片",
        description: "使用分栏组织页面",
        keywords: ["columns", "column", "layout", "分栏", "分栏卡片", "fenlankapian"],
        slashAlias: "/flkp",
        aliases: ["columns", "flkp", "fenlan"],
        recentLabel: "分栏卡片",
        icon: <Columns2 size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "columnsBlock",
              content: [
                { type: "column", content: [{ type: "paragraph" }] },
                { type: "column", content: [{ type: "paragraph" }] },
              ],
            })
            .run(),
      },
      {
        id: "emoji",
        group: "布局和样式",
        title: "表情",
        description: "用 emoji 表达情绪",
        keywords: ["emoji", "smile", "face", "表情", "biaoqing"],
        slashAlias: "/bq",
        aliases: ["emoji", "biaoqing"],
        recentLabel: "表情",
        icon: <Smile size={17} />,
        run: onOpenEmojiPicker,
      },
      {
        id: "gallery",
        group: "布局和样式",
        title: "图册",
        description: "轮播、平铺等方式展示多图",
        keywords: ["gallery", "images", "图册", "tuce", "多图"],
        slashAlias: "/tc",
        aliases: ["gallery", "tuce"],
        recentLabel: "图册",
        icon: <Images size={17} />,
        run: () => onInsertGallery("gallery"),
      },
      {
        id: "mention",
        group: "小工具",
        title: "提及",
        description: "提及知识库文档或小记",
        keywords: ["mention", "at", "@", "提及", "tiji"],
        slashAlias: "@",
        aliases: ["mention", "at", "tiji"],
        recentLabel: "提及",
        icon: <AtSign size={17} />,
        run: () => onOpenContentPicker("mention"),
      },
      {
        id: "knowledge-content",
        group: "小工具",
        title: "知识库内容",
        description: "插入可打开的知识库内容引用",
        keywords: [
          "knowledge",
          "content",
          "reference",
          "知识库内容",
          "引用内容",
          "知识库",
          "zsk",
          "yq",
        ],
        slashAlias: "/yq",
        aliases: ["zsk", "knowledge", "reference"],
        recentLabel: "知识库内容",
        icon: <BookOpen size={17} />,
        run: () => onOpenContentPicker("reference"),
      },
      {
        id: "calendar",
        group: "小工具",
        title: "日历",
        description: "使用日历添加日程",
        keywords: ["calendar", "schedule", "日历", "rili", "日程"],
        slashAlias: "/rl",
        aliases: ["calendar", "rili"],
        recentLabel: "日历",
        icon: <CalendarDays size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "calendarBlock",
              attrs: { month: currentMonthString(), events: "[]" },
            })
            .run(),
      },
      {
        id: "date",
        group: "小工具",
        title: "日期",
        description: "插入日期",
        keywords: ["date", "day", "日期", "riqi"],
        slashAlias: "/rq",
        aliases: ["date", "riqi"],
        recentLabel: "日期",
        icon: <Calendar size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent([
              { type: "dateInline", attrs: { date: todayDateString() } },
              { type: "text", text: " " },
            ])
            .run(),
      },
      {
        id: "poll",
        group: "小工具",
        title: "投票",
        description: "发起投票活动",
        keywords: ["poll", "vote", "投票", "toupiao"],
        slashAlias: "/toup",
        aliases: ["poll", "vote", "toupiao", "tp"],
        recentLabel: "投票",
        icon: <Vote size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "pollBlock",
              attrs: {
                question: "你更倾向于哪个方案？",
                options: DEFAULT_POLL_OPTIONS,
              },
            })
            .run(),
      },
      {
        id: "checkin",
        group: "小工具",
        title: "打卡",
        description: "发起打卡活动",
        keywords: ["checkin", "habit", "打卡", "daka", "签到"],
        slashAlias: "/dk",
        aliases: ["checkin", "daka"],
        recentLabel: "打卡",
        icon: <CheckCheck size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "checkinBlock",
              attrs: { title: "每日打卡", records: "[]" },
            })
            .run(),
      },
      {
        id: "encrypted",
        group: "小工具",
        title: "加密文本",
        description: "支持设置密码访问",
        keywords: ["encrypt", "secure", "lock", "加密", "加密文本", "jiami"],
        slashAlias: "/jm",
        aliases: ["encrypt", "jiami"],
        recentLabel: "加密文本",
        icon: <LockKeyhole size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({ type: "encryptedBlock" })
            .run(),
      },
      {
        id: "local-file",
        group: "小工具",
        title: "本地文件",
        description: "嵌入并打开本地文件",
        keywords: ["file", "local", "attachment", "本地文件", "附件", "bendiwj"],
        slashAlias: "/bdwj",
        aliases: ["file", "bendiwj", "fujian"],
        recentLabel: "本地文件",
        icon: <FileUp size={17} />,
        run: onInsertLocalFile,
      },
      {
        id: "ai-assist",
        group: "AI",
        title: "AI 帮你写",
        description: "续写、润色、精简、扩写、生成大纲，支持离线降级",
        keywords: ["ai", "写作", "续写", "润色", "精简", "大纲", "gpt", "大模型"],
        slashAlias: "/ai",
        aliases: ["ai"],
        recentLabel: "AI 写作",
        icon: <Sparkles size={17} />,
        run: onOpenAi,
      },
      {
        id: "undo",
        group: "操作",
        title: "撤销",
        description: "撤销上一步编辑",
        keywords: ["undo", "back", "撤销"],
        slashAlias: "/cx",
        aliases: ["undo"],
        shortcut: "Ctrl+Z",
        icon: <Undo2 size={17} />,
        run: () => editor.chain().focus().undo().run(),
      },
      {
        id: "redo",
        group: "操作",
        title: "重做",
        description: "恢复刚刚撤销的编辑",
        keywords: ["redo", "forward", "重做"],
        slashAlias: "/cz",
        aliases: ["redo"],
        shortcut: "Ctrl+Shift+Z",
        icon: <Redo2 size={17} />,
        run: () => editor.chain().focus().redo().run(),
      },
      {
        id: "save",
        group: "操作",
        title: "立即保存",
        description: "刷新全部待保存内容并写入本地数据库",
        keywords: ["save", "flush", "保存"],
        slashAlias: "/bc",
        aliases: ["save"],
        shortcut: "Ctrl+S",
        icon: <Save size={17} />,
        run: () => {
          void flushPendingEditors();
          editor.commands.focus();
        },
      },
      {
        id: "search",
        group: "操作",
        title: "搜索文档",
        description: "打开全局搜索窗口",
        keywords: ["search", "find", "搜索", "查找"],
        slashAlias: "/ss",
        aliases: ["search"],
        shortcut: "Ctrl+K",
        icon: <Search size={17} />,
        run: () => useAppStore.getState().setOverlay("search"),
      },
      ];
      return allCommands.filter((item) => {
        if (item.id === "ai-assist") return agentEnabled;
        if (item.id === "datatable") return databasesEnabled;
        if (item.id === "todos") return todosEnabled;
        if (item.id === "sticker") return stickersEnabled;
        if (item.id === "freeboard") return whiteboardEnabled;
        return true;
      });
    },
    [
      agentEnabled,
      databasesEnabled,
      editor,
      onInsertEmbed,
      onInsertGallery,
      onInsertImage,
      onInsertLink,
      onInsertLocalFile,
      onAddSticker,
      onOpenAi,
      onOpenContentPicker,
      onOpenDrawing,
      onOpenWhiteboard,
      onOpenEmojiPicker,
      stickersEnabled,
      todosEnabled,
      whiteboardEnabled,
    ],
  );

  const memoCommands = useMemo<CommandItem[]>(() => {
    if (!memosEnabled) return [];
    const keyword = query.trim().toLowerCase();
    const matched = memos
      .map((memo) => {
        const title = getMemoTitle(memo);
        return {
          memo,
          title,
          displayTitle: `引用小记 · ${title}`,
          plainContent: markdownToPlainText(memo.content),
        };
      })
      .filter(({ memo, title, displayTitle, plainContent }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          memo.content,
          plainContent,
          ...memo.tags,
          "小记",
          "引用小记",
          "memo",
        ]);
      })
      .slice(0, keyword ? 12 : 8);
    return matched.map(({ memo, title, displayTitle, plainContent }): CommandItem => {
      return {
        id: `memo-${memo.id}`,
        group: "小记",
        title: displayTitle,
        description: makeExcerpt(plainContent || "空白小记", 66),
        keywords: [
          "memo",
          "小记",
          "引用",
          "笔记",
          displayTitle,
          title,
          memo.content,
          ...memo.tags,
        ],
        icon: <StickyNote size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "memoBlock",
              attrs: {
                memoId: memo.id,
                title,
                excerpt: makeExcerpt(plainContent, 180),
                updatedAt: memo.updatedAt,
              },
            })
            .run();
        },
      };
    });
  }, [editor, memos, memosEnabled, query]);

  const docCommands = useMemo<CommandItem[]>(() => {
    const keyword = query.trim().toLowerCase();
    const activeDocs = documents
      .filter((doc) => !doc.isDeleted && doc.id !== currentDocId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const matched = activeDocs
      .map((doc) => {
        const title = doc.title || "无标题文档";
        return {
          doc,
          title,
          displayTitle: `引用文档 · ${title}`,
        };
      })
      .filter(({ doc, title, displayTitle }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          doc.excerpt,
          doc.bookName,
          "引用文档",
          "双向链接",
          "doc",
        ]);
      })
      .slice(0, keyword ? 10 : 4);
    return matched.map(({ doc, title, displayTitle }): CommandItem => {
      return {
        id: `doc-reference-${doc.id}`,
        group: "文档",
        title: displayTitle,
        description: doc.excerpt || `${doc.bookName} · 暂无摘要`,
        keywords: [
          "doc",
          "reference",
          "文档",
          "引用",
          "双向链接",
          "backlink",
          displayTitle,
          title,
          doc.bookName,
          doc.excerpt,
        ],
        icon: <FileText size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "docReference",
              attrs: {
                docId: doc.id,
                title,
                excerpt: doc.excerpt,
                bookName: doc.bookName,
                updatedAt: doc.updatedAt,
              },
            })
            .run();
        },
      };
    });
  }, [currentDocId, documents, editor, query]);

  const databaseCommands = useMemo<CommandItem[]>(() => {
    if (!databasesEnabled) return [];
    const keyword = query.trim().toLowerCase();
    const matched = dataTables
      .map((table) => {
        const title = table.name || "未命名数据表";
        return {
          table,
          title,
          displayTitle: `嵌入数据表 · ${title}`,
        };
      })
      .filter(({ table, title, displayTitle }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          table.description,
          "数据表",
          "多维表格",
          "嵌入数据表",
          "database",
          "table",
        ]);
      })
      .slice(0, keyword ? 8 : 3);
    return matched.map(({ table, title, displayTitle }): CommandItem => {
      return {
        id: `database-block-${table.id}`,
        group: "数据表",
        title: displayTitle,
        description: `${table.rows.length} 条记录 · ${table.columns.length} 个字段`,
        keywords: [
          "database",
          "table",
          "数据表",
          "多维表格",
          "嵌入",
          "database-block",
          displayTitle,
          title,
          table.description,
        ],
        icon: <Table2 size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "databaseBlock",
              attrs: {
                tableId: table.id,
                title,
                icon: table.icon,
              },
            })
            .run();
        },
      };
    });
  }, [dataTables, databasesEnabled, editor, query]);

  const allCommands = useMemo(
    () => [
      ...commands,
      ...memoCommands,
      ...docCommands,
      ...databaseCommands,
    ],
    [commands, databaseCommands, docCommands, memoCommands],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return allCommands;
    return allCommands
      .map((item, index) => ({
        item,
        index,
        score: scoreCommandMatch(keyword, item),
      }))
      .filter(
        (entry): entry is { item: CommandItem; index: number; score: number } =>
          entry.score !== null,
      )
      .sort((left, right) => left.score - right.score || left.index - right.index)
      .map((entry) => entry.item);
  }, [allCommands, query]);

  const commandMap = useMemo(
    () => new Map(commands.map((item) => [item.id, item])),
    [commands],
  );

  const pickCommands = (ids: string[]) =>
    ids
      .map((id) => commandMap.get(id))
      .filter((item): item is CommandItem => Boolean(item));

  const recentCommands = useMemo(
    () => pickCommands(recentIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commandMap, recentIds],
  );

  const discoveryGroups = useMemo(
    () =>
      DISCOVERY_GROUPS.map((group) => ({
        title: group.title,
        layout: group.layout,
        items: group.ids
          .map((id) => commandMap.get(id))
          .filter((item): item is CommandItem => Boolean(item)),
      })).filter((group) => group.items.length > 0),
    [commandMap],
  );

  const discoveryCommands = useMemo(
    () => discoveryGroups.flatMap((group) => group.items),
    [discoveryGroups],
  );
  const discoveryIndex = useMemo(
    () =>
      new Map(
        discoveryCommands.map((item, index) => [item.id, index] as const),
      ),
    [discoveryCommands],
  );
  const keywordQuery = query.trim().length > 0;
  const visibleItems = keywordQuery ? filtered : discoveryCommands;

  useLayoutEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const selected = visibleItems[selectedIndex];
    if (selected) {
      itemRefs.current.get(selected.id)?.scrollIntoView({
        block: "nearest",
      });
    }
  }, [open, selectedIndex, visibleItems]);

  const reposition = () => {
    if (!open) return;
    const panel = panelRef.current;
    const panelWidth = panel?.offsetWidth || 432;
    const panelHeight = panel?.offsetHeight || 460;
    const margin = 12;
    const gap = 8;
    let caret = {
      left: Math.max(margin, (window.innerWidth - panelWidth) / 2),
      top: 96,
      bottom: 124,
    };
    try {
      const coords = getCaretCoords(editor);
      caret = {
        left: coords.left,
        top: coords.top,
        bottom: coords.bottom,
      };
    } catch {
      // Fall back to a viewport-relative position if there is no caret rect.
    }
    const maxLeft = Math.max(margin, window.innerWidth - panelWidth - margin);
    const left = Math.min(Math.max(margin, caret.left), maxLeft);
    const below = caret.bottom + gap;
    const above = caret.top - panelHeight - gap;
    let top = below;
    let placement: "bottom" | "top" = "bottom";
    if (below + panelHeight > window.innerHeight - margin) {
      if (above >= margin) {
        top = above;
        placement = "top";
      } else {
        top = Math.max(margin, window.innerHeight - panelHeight - margin);
      }
    }
    setPosition({ left, top, placement });
  };

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
    const frame = window.requestAnimationFrame(reposition);
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, visibleItems.length]);

  useEffect(() => {
    if (!open) return;
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        return;
      }
      const binding = shortcutFor(
        useAppStore.getState().settings,
        "commandPalette",
      );
      if (binding && matchesBinding(event, binding)) {
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }
    };
    window.addEventListener("keydown", handleWindowKeyDown, true);
    return () => window.removeEventListener("keydown", handleWindowKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleResize = () => reposition();
    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      window.requestAnimationFrame(() => {
        try {
          const coords = getCaretCoords(editor);
          if (coords.bottom < 0 || coords.top > window.innerHeight) {
            onClose(false);
            return;
          }
        } catch {
          // Keep the panel anchored to the viewport when the caret rect is unavailable.
        }
        reposition();
      });
    };
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      onClose(false);
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("pointerdown", handleOutsidePointer, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("pointerdown", handleOutsidePointer, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    if (item.recentLabel) {
      setRecentIds((current) => {
        const next = [item.id, ...current.filter((id) => id !== item.id)].slice(
          0,
          5,
        );
        try {
          window.localStorage.setItem(
            RECENT_STORAGE_KEY,
            JSON.stringify(next),
          );
        } catch {
          // Ignore unavailable storage in restricted webviews.
        }
        return next;
      });
    }
    onClose(false);
    item.run();
  };

  const moveSelection = (step: number) => {
    if (!visibleItems.length) return;
    setSelectedIndex((current) => {
      const next =
        (current + step + visibleItems.length) % visibleItems.length;
      return next;
    });
  };

  const bindItemRef =
    (id: string) => (element: HTMLButtonElement | null) => {
      if (element) {
        itemRefs.current.set(id, element);
      } else {
        itemRefs.current.delete(id);
      }
    };

  const isDiscoveryActive = (item: CommandItem) =>
    discoveryIndex.get(item.id) === selectedIndex;

  const renderCard = (item: CommandItem, compact: boolean) => {
    const active = isDiscoveryActive(item);
    const alias = displayAlias(item);
    return (
      <button
        key={item.id}
        ref={bindItemRef(item.id)}
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={active}
        aria-label={item.title}
        title={
          item.description
            ? `${item.title}${alias ? ` (${alias})` : ""} · ${item.description}`
            : item.title
        }
        className={cn(
          compact ? "command-card" : "command-card command-card-wide",
          active && "active",
        )}
        onMouseMove={() => setSelectedIndex(discoveryIndex.get(item.id) ?? 0)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => execute(item)}
      >
        <span className="command-card-icon">{item.icon}</span>
        <span className="command-card-copy">
          <strong>{item.title}</strong>
          {!compact && <small>{item.description}</small>}
        </span>
        {alias && <span className="command-card-hint">{alias}</span>}
      </button>
    );
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.section
          ref={panelRef}
          className="command-palette command-palette-v2"
          role="dialog"
          aria-modal="false"
          aria-label="功能面板"
          style={{
            left: position.left,
            top: position.top,
            transformOrigin:
              position.placement === "bottom" ? "top left" : "bottom left",
          }}
          initial={{
            opacity: 0,
            scale: 0.96,
            y: position.placement === "bottom" ? -6 : 6,
          }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: TWEEN_FAST }}
          exit={{ opacity: 0, scale: 0.97, y: -4, transition: TWEEN_EXIT }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveSelection(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              moveSelection(-1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              execute(visibleItems[selectedIndex]);
            } else if (event.key === "Tab") {
              event.preventDefault();
            }
          }}
        >
          <div className="command-palette-search">
            <Search size={16} />
            <Input
              ref={inputRef}
              variant="borderless"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedIndex(0);
              }}
              placeholder="输入 /hb、/swdt、/dmk 或功能名称…"
              aria-label="搜索功能"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd>/</kbd>
          </div>

          <div
            className="command-palette-list command-palette-scroll"
            role="listbox"
            aria-label={keywordQuery ? "搜索结果" : "快捷功能"}
          >
            {keywordQuery ? (
              filtered.length ? (
                <div className="command-result-list">
                  {filtered.map((item, index) => {
                    const showGroup =
                      index === 0 || filtered[index - 1].group !== item.group;
                    const active = index === selectedIndex;
                    const alias = displayAlias(item);
                    return (
                      <div key={item.id}>
                        {showGroup && (
                          <div className="command-section-title">
                            {item.group}
                          </div>
                        )}
                        <button
                          ref={bindItemRef(item.id)}
                          type="button"
                          role="option"
                          tabIndex={-1}
                          aria-selected={active}
                          className={cn(
                            "command-palette-item",
                            active && "active",
                          )}
                          onMouseMove={() => setSelectedIndex(index)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => execute(item)}
                        >
                          <span className="command-palette-icon">
                            {item.icon}
                          </span>
                          <span className="command-palette-copy">
                            <strong>{item.title}</strong>
                            <small>{item.description}</small>
                          </span>
                          <span className="command-item-hints">
                            {alias && (
                              <span className="command-item-slash">
                                {alias}
                              </span>
                            )}
                            {item.shortcut && <kbd>{item.shortcut}</kbd>}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="command-palette-empty">
                  <Search size={20} />
                  <strong>没有找到匹配的功能</strong>
                  <span>试试 /hb、/swdt、/dmk 或“画板”“公式”</span>
                </div>
              )
            ) : (
              <div className="command-discovery">
                {recentCommands.length > 0 && (
                  <section className="command-section command-recent-section">
                    <div className="command-section-title">最近使用</div>
                    <div className="command-recent-list">
                      {recentCommands.map((item) => (
                        <button
                          key={`recent-${item.id}`}
                          type="button"
                          tabIndex={-1}
                          className="command-recent-pill"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => execute(item)}
                        >
                          {item.recentLabel ?? item.title}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {discoveryGroups.map((group) => (
                  <section className="command-section" key={group.title}>
                    <div className="command-section-title">{group.title}</div>
                    {group.layout === "grid" ? (
                      <div className="command-card-grid">
                        {group.items.map((item) => renderCard(item, true))}
                      </div>
                    ) : (
                      <div className="command-card-list">
                        {group.items.map((item) => renderCard(item, false))}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>

          <footer className="command-palette-footer">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
              选择
            </span>
            <span>
              <kbd>Enter</kbd>
              确认
            </span>
            <span>
              <kbd>Esc</kbd>
              关闭
            </span>
            <span className="command-palette-brand">支持 /xxx 快捷输入</span>
          </footer>
        </motion.section>
      )}
    </AnimatePresence>,
    document.body,
  );
}
