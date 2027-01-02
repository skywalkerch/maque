import type { Navigation } from "../types";

export type PluginId =
  | "memos"
  | "todos"
  | "databases"
  | "graph"
  | "wiki"
  | "whiteboard"
  | "agent"
  | "outbound-mcp"
  | "stickers";

export type PluginCategory =
  | "productivity"
  | "data"
  | "intelligence"
  | "editor";

export type PluginIconId =
  | "memo"
  | "todo"
  | "table"
  | "graph"
  | "wiki"
  | "board"
  | "agent"
  | "mcp"
  | "sticker";

export interface PluginNavigationContribution {
  type: Exclude<Navigation["type"], "doc">;
  label: string;
  order: number;
  primary: boolean;
}

export interface PluginManifest {
  id: PluginId;
  name: string;
  description: string;
  version: string;
  category: PluginCategory;
  icon: PluginIconId;
  defaultEnabled: boolean;
  core?: boolean;
  navigation?: PluginNavigationContribution;
  settingsTab?: "ai" | "mcp";
  features: string[];
  permissions: string[];
  dependencies?: PluginId[];
}

export const PLUGIN_CATEGORY_LABELS: Record<PluginCategory, string> = {
  productivity: "效率与记录",
  data: "数据与关系",
  intelligence: "智能与连接",
  editor: "编辑增强",
};

export const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: "memos",
    name: "小记",
    description:
      "随手记录灵感、片段和复盘，支持标签整理、置顶检索，并可在文档中直接引用。",
    version: "1.0.0",
    category: "productivity",
    icon: "memo",
    defaultEnabled: true,
    navigation: { type: "memos", label: "小记", order: 20, primary: true },
    features: [
      "富文本与 Markdown 快捷输入",
      "# 标签自由整理与筛选",
      "文档内插入小记引用",
      "Agent 与对外 MCP 小记能力",
    ],
    permissions: ["读写本地小记数据"],
  },
  {
    id: "todos",
    name: "待办清单",
    description:
      "独立的本地待办工作台，支持优先级、截止日期、标签、完成进度与筛选，并同步开放给 Agent。",
    version: "1.0.0",
    category: "productivity",
    icon: "todo",
    defaultEnabled: true,
    navigation: { type: "todos", label: "待办", order: 25, primary: true },
    features: [
      "快速添加与行内编辑",
      "优先级、截止日期和 # 标签",
      "未完成 / 已完成筛选与清理",
      "Agent 与对外 MCP 待办能力",
    ],
    permissions: ["通过插件数据表保存本地待办"],
  },
  {
    id: "databases",
    name: "多维表格",
    description:
      "用字段、筛选、分组和看板视图管理结构化内容，可嵌入文档并接受 Agent 整理。",
    version: "1.0.0",
    category: "data",
    icon: "table",
    defaultEnabled: true,
    navigation: { type: "databases", label: "多维表格", order: 30, primary: true },
    features: [
      "表格与看板视图",
      "文本、数字、日期、单选、多选等字段",
      "筛选、分组、排序与记录编辑",
      "文档嵌入及 Agent / MCP 数据能力",
    ],
    permissions: ["读写本地多维表格数据"],
  },
  {
    id: "graph",
    name: "知识图谱",
    description:
      "把文档、小记和数据表之间的引用关系展开成可探索的网络图，快速定位内容脉络。",
    version: "1.0.0",
    category: "data",
    icon: "graph",
    defaultEnabled: true,
    navigation: { type: "graph", label: "知识图谱", order: 40, primary: true },
    features: [
      "文档、小记、数据表关系可视化",
      "节点搜索、筛选与详情查看",
      "拖拽定位与画布缩放",
    ],
    permissions: ["读取本地文档与小记的引用关系"],
  },
  {
    id: "wiki",
    name: "知识索引",
    description:
      "把整个知识库持续编译为摘要、关键词、主题分类与关联目录，让 Agent 先查索引再按需读取原文。",
    version: "1.0.0",
    category: "intelligence",
    icon: "wiki",
    defaultEnabled: true,
    navigation: { type: "wiki", label: "知识索引", order: 35, primary: true },
    features: [
      "文档、小记、数据表统一目录",
      "本地摘录索引与模型周期编译",
      "摘要、关键词、主题分类与关联",
      "Agent 与对外 MCP 知识索引工具",
    ],
    permissions: ["读取本地知识库目录，并按周期调用已配置模型整理摘要"],
  },
  {
    id: "whiteboard",
    name: "自由画板",
    description:
      "独立的手绘风自由画板，支持形状、连线、文字、图片与自由绘制，可嵌入文档并交给 Agent 绘制。",
    version: "1.0.0",
    category: "editor",
    icon: "board",
    defaultEnabled: true,
    navigation: {
      type: "whiteboard",
      label: "自由画板",
      order: 45,
      primary: true,
    },
    features: [
      "无限画布与手绘风形状、连线、文字",
      "本地自动保存与 SVG 导出",
      "文档内嵌入自由画板块",
      "Agent 与对外 MCP 自由画板能力",
    ],
    permissions: ["通过插件数据表保存本地画板"],
  },
  {
    id: "agent",
    name: "AI Agent",
    description:
      "内置智能对话助手，统一管理模型供应商、API Key、思考强度、Skills 与内部 MCP 工具。",
    version: "1.0.0",
    category: "intelligence",
    icon: "agent",
    defaultEnabled: true,
    settingsTab: "ai",
    features: [
      "多供应商模型与多个 API Key",
      "可调思考强度与历史会话",
      "~/.agent Skills 自动发现",
      "按权限读写本地文件",
      "内部分发文档、小记、数据表与待办能力",
    ],
    permissions: [
      "调用用户配置的模型供应商",
      "默认仅可读写麻雀工作区文件，系统目录需显式授权",
    ],
  },
  {
    id: "outbound-mcp",
    name: "对外 MCP 服务",
    description:
      "在本机启动 MCP 服务，把麻雀的原子能力暴露给外部 Agent，用于读写、排版和整理文档。",
    version: "1.0.0",
    category: "intelligence",
    icon: "mcp",
    defaultEnabled: true,
    settingsTab: "mcp",
    features: [
      "本机回环地址 MCP 端点",
      "共享内置原子能力实现",
      "随插件启停自动启动或停止服务",
      "按已启用插件动态暴露工具",
    ],
    permissions: ["在本机回环地址监听并接受外部 MCP 请求"],
  },
  {
    id: "stickers",
    name: "自由贴纸",
    description:
      "在正文任意位置直接贴放自由贴纸，贴纸内可自由组合文字与表情，配有独立表情栏和就地编辑气泡。",
    version: "1.0.0",
    category: "editor",
    icon: "sticker",
    defaultEnabled: true,
    features: [
      "在文档任意位置直接贴放与拖动",
      "自由缩放、复制、置顶与删除",
      "文字与表情双栏编辑",
      "随文档本地持久化并支持禁用只读",
    ],
    permissions: ["通过插件数据表按文档保存贴纸"],
  },
];
