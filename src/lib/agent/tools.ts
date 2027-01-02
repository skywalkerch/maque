import type {
  AgentTool,
  AgentToolResult,
} from "@earendil-works/pi-agent-core";
import { api } from "../api";
import {
  flushPendingEditors,
  getActiveDocumentBridge,
  type AgentBlockSpec,
  type DocumentAgentBridge,
  type DocumentAgentEdit,
} from "../../editor/bridge";
import {
  htmlToMarkdown,
  markdownToHtml,
  markdownToPlainText,
} from "../markdown";
import { estimateWordCount, makeExcerpt, uid } from "../utils";
import { useAppStore } from "../../store/useAppStore";
import type {
  AgentSkill,
  DataCellValue,
  DataColumn,
  DataColumnOption,
  DataColumnType,
  DataRow,
  DataTable,
  DocumentDetail,
  Navigation,
  TodoPriority,
} from "../../types";
import { extractMemoTags } from "../memoTags";
import { findSkill } from "./skills";
import {
  BOARD_SHAPE_KINDS,
  type ArrowElement,
  type BoardScene,
  type BoardShapeKind,
  type MindmapNode,
  type ShapeElement,
} from "../../editor/board/model";
import {
  isNavigationAllowed,
  isPluginEnabled,
  pluginForAgentCapability,
} from "../../plugins/registry";
import {
  clearCompletedTodos,
  createTodo,
  deleteTodo,
  loadTodos,
  updateTodo,
} from "../../plugins/todos/store";
import {
  ensureFreshWikiIndex,
  refreshWikiIndex,
  searchWikiEntries,
  useWikiStore,
} from "../../plugins/wiki/store";
import type { WikiEntry } from "../../plugins/wiki/types";
import {
  buildWhiteboardScene,
  countSceneElements,
  useWhiteboardStore,
  type WhiteboardEdgeSpec,
  type WhiteboardNodeSpec,
} from "../../plugins/whiteboard/store";

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function textResult(
  text: string,
  details: Record<string, unknown> = {},
  isError = false,
): AgentToolResult<Record<string, unknown>> {
  return {
    content: [{ type: "text", text }],
    details,
    ...(isError ? { isError: true } : {}),
  };
}

export interface BuiltinCapability {
  name: string;
  label: string;
  description: string;
  category: string;
  parameters: Record<string, unknown>;
  execute: (
    params: Record<string, any>,
    signal?: AbortSignal,
  ) => Promise<AgentToolResult<any>>;
}

export interface BuiltinCapabilityDescriptor {
  name: string;
  label: string;
  description: string;
  category: string;
  inputSchema: Record<string, unknown>;
}

const CAPABILITY_CATEGORY_RULES: Array<{
  category: string;
  match: (name: string) => boolean;
}> = [
  {
    category: "工作区",
    match: (name) => name === "get_workspace_overview" || name === "navigate_workspace",
  },
  {
    category: "文档",
    match: (name) =>
      name === "search_workspace" ||
      name === "list_documents" ||
      name === "read_document" ||
      name === "create_document" ||
      name === "edit_document" ||
      name === "organize_document" ||
      name === "duplicate_document" ||
      name.startsWith("list_document_") ||
      name.includes("document_version") ||
      name === "snapshot_document",
  },
  {
    category: "知识库",
    match: (name) => name.endsWith("_book") || name === "list_books",
  },
  {
    category: "小记",
    match: (name) => name.endsWith("_memo") || name === "list_memos",
  },
  {
    category: "排版与绘图",
    match: (name) =>
      name === "create_diagram" ||
      name === "insert_formula" ||
      name === "insert_mermaid" ||
      name === "insert_table" ||
      name === "insert_callout",
  },
  {
    category: "多维表格",
    match: (name) => name.includes("data_table"),
  },
  {
    category: "待办",
    match: (name) => name.includes("todo"),
  },
  {
    category: "贴纸",
    match: (name) => name.includes("sticker"),
  },
  {
    category: "知识索引",
    match: (name) =>
      name.includes("knowledge_index") ||
      name === "read_indexed_entry" ||
      name === "list_knowledge_links",
  },
  {
    category: "自由画板",
    match: (name) => name.includes("whiteboard"),
  },
  {
    category: "Skills",
    match: (name) => name === "list_skills" || name === "read_skill",
  },
  {
    category: "文件与权限",
    match: (name) =>
      name === "get_agent_permissions" ||
      name.startsWith("list_agent_") ||
      name.startsWith("read_agent_") ||
      name.startsWith("write_agent_") ||
      name.startsWith("import_agent_"),
  },
];

function capabilityCategory(name: string) {
  return (
    CAPABILITY_CATEGORY_RULES.find((rule) => rule.match(name))?.category ??
    "其他"
  );
}

function capabilityAllowed(name: string) {
  const pluginId = pluginForAgentCapability(name);
  if (!pluginId) return true;
  return isPluginEnabled(
    pluginId,
    useAppStore.getState().settings.disabledPlugins,
  );
}

function createTool(
  name: string,
  label: string,
  description: string,
  parameters: Record<string, unknown>,
  execute: (
    params: Record<string, any>,
    signal?: AbortSignal,
  ) => Promise<AgentToolResult<any>>,
): BuiltinCapability {
  return {
    name,
    label,
    description,
    category: capabilityCategory(name),
    parameters,
    execute: async (params, signal) =>
      execute(normalizeParams(params), signal),
  };
}

function normalizeParams(params: unknown): Record<string, any> {
  if (!params || typeof params !== "object" || Array.isArray(params)) return {};
  return params as Record<string, any>;
}

function truncateText(value: string, max = 30000) {
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n\n…（内容过长，已截断，共 ${value.length} 字符）`;
}

async function waitForDocumentBridge(
  documentId: string,
  attempts = 36,
): Promise<DocumentAgentBridge | null> {
  for (let index = 0; index < attempts; index += 1) {
    const bridge = getActiveDocumentBridge();
    if (bridge && bridge.getSnapshot()?.id === documentId) return bridge;
    await sleep(100);
  }
  return getActiveDocumentBridge();
}

async function openDocumentForAgent(
  documentId: string,
): Promise<DocumentAgentBridge> {
  const store = useAppStore.getState();
  const current = getActiveDocumentBridge();
  if (current?.getSnapshot()?.id === documentId) return current;
  await store.openDocument(documentId);
  const bridge = await waitForDocumentBridge(documentId);
  if (!bridge || bridge.getSnapshot()?.id !== documentId) {
    throw new Error("无法打开目标文档，请稍后重试");
  }
  return bridge;
}

async function ensureActiveDocumentBridge(title: string): Promise<{
  bridge: DocumentAgentBridge | null;
  createdDocument: boolean;
}> {
  let bridge = getActiveDocumentBridge();
  if (bridge?.getSnapshot()) {
    return { bridge, createdDocument: false };
  }
  await flushPendingEditors();
  const created = await useAppStore.getState().createDocument({
    title,
    contentMarkdown: "",
    contentHtml: "",
    contentJson: "",
    contentText: "",
    excerpt: "",
    wordCount: 0,
  });
  if (!created) return { bridge: null, createdDocument: false };
  bridge = await waitForDocumentBridge(created.id);
  return { bridge, createdDocument: true };
}

function compactWikiEntry(entry: WikiEntry) {
  return {
    id: entry.id,
    kind: entry.kind,
    targetId: entry.targetId,
    title: entry.title,
    book: entry.bookName,
    summary: entry.summary,
    keywords: entry.keywords,
    category: entry.category,
    headings: entry.headings.slice(0, 8),
    tags: entry.tags,
    links: entry.links,
    relatedIds: entry.relatedIds,
    wordCount: entry.wordCount,
    updatedAt: entry.updatedAt,
  };
}

function parseWhiteboardNodes(value: unknown): WhiteboardNodeSpec[] {
  if (!Array.isArray(value)) return [];
  const result: WhiteboardNodeSpec[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const label = String(item.label ?? item.text ?? "").trim();
    if (!label) continue;
    const type =
      item.type === "ellipse" || item.type === "diamond"
        ? item.type
        : "rectangle";
    result.push({
      ...(item.id ? { id: String(item.id) } : {}),
      label: label.slice(0, 400),
      type,
      ...(Number.isFinite(item.x) ? { x: Number(item.x) } : {}),
      ...(Number.isFinite(item.y) ? { y: Number(item.y) } : {}),
      ...(Number.isFinite(item.width) ? { width: Number(item.width) } : {}),
      ...(Number.isFinite(item.height) ? { height: Number(item.height) } : {}),
      ...(item.color ? { color: String(item.color) } : {}),
      ...(item.background ? { background: String(item.background) } : {}),
    });
  }
  return result;
}

function parseWhiteboardEdges(value: unknown): WhiteboardEdgeSpec[] {
  if (!Array.isArray(value)) return [];
  const result: WhiteboardEdgeSpec[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const from = String(item.from ?? "").trim();
    const to = String(item.to ?? "").trim();
    if (!from || !to) continue;
    const style =
      item.style === "dashed" || item.style === "dotted"
        ? item.style
        : "solid";
    result.push({
      from,
      to,
      ...(item.label ? { label: String(item.label).slice(0, 200) } : {}),
      ...(item.color ? { color: String(item.color) } : {}),
      style,
      arrowStart: Boolean(item.arrowStart),
      arrowEnd: item.arrowEnd !== false,
    });
  }
  return result;
}

function findWhiteboard(
  boards: ReturnType<typeof useWhiteboardStore.getState>["boards"],
  params: Record<string, any>,
) {
  const id = String(params.id ?? params.boardId ?? "").trim();
  const title = String(params.title ?? params.name ?? "").trim();
  if (id) return boards.find((board) => board.id === id) ?? null;
  if (title) {
    return (
      boards.find((board) => board.title === title) ??
      boards.find((board) =>
        board.title.toLowerCase().includes(title.toLowerCase()),
      ) ??
      null
    );
  }
  return null;
}

function documentToMarkdown(doc: DocumentDetail) {
  if (doc.contentMarkdown?.trim()) return doc.contentMarkdown.trim();
  if (doc.contentHtml?.trim()) {
    return htmlToMarkdown(doc.contentHtml).trim();
  }
  return doc.contentText?.trim() ?? "";
}

function buildDiagramScene(input: {
  kind: "board" | "mindmap";
  title: string;
  direction?: "horizontal" | "vertical";
  nodes: Array<{
    id?: string;
    text: string;
    shape?: string;
    x?: number;
    y?: number;
  }>;
  edges?: Array<{
    from: string;
    to: string;
    label?: string;
    fromPort?: "top" | "right" | "bottom" | "left";
    toPort?: "top" | "right" | "bottom" | "left";
  }>;
}): BoardScene {
  const rawNodes = input.nodes.length
    ? input.nodes
    : [{ text: input.title || "中心主题" }];
  const usedIds = new Set<string>();
  const nodes = rawNodes.map((node, index) => {
    let id = (node.id ?? `n${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!id || usedIds.has(id)) id = `n${index + 1}`;
    usedIds.add(id);
    return {
      ...node,
      id,
      text: String(node.text ?? "未命名主题").trim() || "未命名主题",
    };
  });
  const ids = new Set(nodes.map((node) => node.id));
  const edges = (input.edges ?? []).filter(
    (edge) => ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to,
  );
  const incoming = new Map<string, string[]>();
  edges.forEach((edge) => {
    const list = incoming.get(edge.to) ?? [];
    list.push(edge.from);
    incoming.set(edge.to, list);
  });
  const root =
    nodes.find((node) => !incoming.has(node.id)) ?? nodes[0];

  if (input.kind === "mindmap") {
    const parentById = new Map<string, string | null>();
    parentById.set(root.id, null);
    const queue = [root.id];
    while (queue.length) {
      const current = queue.shift() as string;
      nodes.forEach((node) => {
        if (node.id === root.id || parentById.has(node.id)) return;
        if (edges.some((edge) => edge.from === current && edge.to === node.id)) {
          parentById.set(node.id, current);
          queue.push(node.id);
        }
      });
    }
    const mindmapNodes: MindmapNode[] = nodes.map((node) => ({
      id: node.id,
      parentId:
        node.id === root.id
          ? null
          : parentById.get(node.id) ?? root.id,
      text: node.text,
    }));
    return {
      version: 1,
      kind: "mindmap",
      elements: [],
      mindmap: {
        rootId: root.id,
        palette: "fresh",
        nodes: mindmapNodes,
      },
    };
  }

  const levels = new Map<string, number>();
  nodes.forEach((node) => levels.set(node.id, 0));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false;
    edges.forEach((edge) => {
      const fromLevel = levels.get(edge.from) ?? 0;
      const toLevel = levels.get(edge.to) ?? 0;
      if (toLevel < fromLevel + 1 && toLevel < nodes.length) {
        levels.set(edge.to, fromLevel + 1);
        changed = true;
      }
    });
    if (!changed) break;
  }
  const levelBuckets = new Map<number, typeof nodes>();
  nodes.forEach((node) => {
    const level = levels.get(node.id) ?? 0;
    const bucket = levelBuckets.get(level) ?? [];
    bucket.push(node);
    levelBuckets.set(level, bucket);
  });
  const direction = input.direction ?? "horizontal";
  const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
  levelBuckets.forEach((bucket, level) => {
    bucket.forEach((node, row) => {
      const width = 176;
      const height = 76;
      const x =
        typeof node.x === "number"
          ? node.x
          : direction === "horizontal"
            ? 60 + level * 250
            : 60 + row * 230;
      const y =
        typeof node.y === "number"
          ? node.y
          : direction === "horizontal"
            ? 60 + row * 126
            : 60 + level * 150;
      positions.set(node.id, { x, y, w: width, h: height });
    });
  });
  const shapeElements: ShapeElement[] = nodes.map((node) => {
    const position = positions.get(node.id) ?? { x: 60, y: 60, w: 176, h: 76 };
    const shape: BoardShapeKind = BOARD_SHAPE_KINDS.includes(
      node.shape as BoardShapeKind,
    )
      ? (node.shape as BoardShapeKind)
      : "roundRect";
    return {
      id: node.id,
      type: "shape",
      shape,
      x: position.x,
      y: position.y,
      width: position.w,
      height: position.h,
      text: node.text,
      fill: "rgba(43, 138, 239, 0.10)",
      stroke: "#3b82f6",
      strokeWidth: 2,
    };
  });
  const arrowElements: ArrowElement[] = edges.map((edge, index) => {
    const from = positions.get(edge.from) ?? { x: 60, y: 60, w: 176, h: 76 };
    const to = positions.get(edge.to) ?? { x: 320, y: 60, w: 176, h: 76 };
    const fromPort =
      edge.fromPort ??
      (direction === "horizontal" ? "right" : "bottom");
    const toPort =
      edge.toPort ??
      (direction === "horizontal" ? "left" : "top");
    const point = (
      box: { x: number; y: number; w: number; h: number },
      port: "top" | "right" | "bottom" | "left",
    ) => {
      if (port === "top") return { x: box.x + box.w / 2, y: box.y };
      if (port === "bottom") return { x: box.x + box.w / 2, y: box.y + box.h };
      if (port === "left") return { x: box.x, y: box.y + box.h / 2 };
      return { x: box.x + box.w, y: box.y + box.h / 2 };
    };
    const start = point(from, fromPort);
    const end = point(to, toPort);
    return {
      id: `arrow-${index + 1}-${uid().slice(0, 4)}`,
      type: "arrow",
      startX: start.x,
      startY: start.y,
      endX: end.x,
      endY: end.y,
      color: "#64748b",
      width: 2.2,
      text: edge.label ?? "",
      labelT: 0.5,
      startBinding: { elementId: edge.from, port: fromPort },
      endBinding: { elementId: edge.to, port: toPort },
    };
  });
  return {
    version: 1,
    kind: "board",
    elements: [...shapeElements, ...arrowElements],
    mindmap: {
      rootId: root.id,
      palette: "fresh",
      nodes: [{ id: root.id, parentId: null, text: root.text }],
    },
  };
}

const emptyObjectSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const DATA_COLUMN_TYPES: DataColumnType[] = [
  "text",
  "longText",
  "number",
  "select",
  "multiSelect",
  "date",
  "checkbox",
  "url",
];

const DATA_OPTION_COLORS = [
  "#00b96b",
  "#3370ff",
  "#fa8c16",
  "#eb2f96",
  "#722ed1",
  "#13c2c2",
  "#8a8f8d",
];

function isDataColumnType(value: unknown): value is DataColumnType {
  return (
    typeof value === "string" &&
    DATA_COLUMN_TYPES.includes(value as DataColumnType)
  );
}

function normalizeDataColumns(
  input: unknown,
  previousColumns: DataColumn[] = [],
): DataColumn[] {
  if (!Array.isArray(input)) return [];
  const usedIds = new Set<string>();
  return input.map((raw, index) => {
    const record =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : { name: typeof raw === "string" ? raw : "" };
    const name =
      String(record.name ?? record.label ?? "").trim() || `字段 ${index + 1}`;
    const previous = previousColumns.find((column) => column.name === name);
    let id =
      String(record.id ?? "").trim() || previous?.id || `col-${uid()}`;
    while (usedIds.has(id)) id = `col-${uid()}`;
    usedIds.add(id);
    const type = isDataColumnType(record.type) ? record.type : "text";
    const rawOptions = Array.isArray(record.options)
      ? record.options
      : previous?.options ?? [];
    const options = rawOptions
      .map((option, optionIndex) => {
        if (typeof option === "string") {
          const label = option.trim();
          if (!label) return null;
          return {
            id: `opt-${uid()}`,
            label,
            color: DATA_OPTION_COLORS[optionIndex % DATA_OPTION_COLORS.length],
          } satisfies DataColumnOption;
        }
        if (!option || typeof option !== "object" || Array.isArray(option)) {
          return null;
        }
        const item = option as Record<string, unknown>;
        const label = String(item.label ?? item.name ?? item.value ?? "").trim();
        if (!label) return null;
        return {
          id: String(item.id ?? "").trim() || `opt-${uid()}`,
          label,
          color:
            String(item.color ?? "").trim() ||
            DATA_OPTION_COLORS[optionIndex % DATA_OPTION_COLORS.length],
        } satisfies DataColumnOption;
      })
      .filter((option): option is DataColumnOption => Boolean(option));
    return {
      id,
      name,
      type,
      options,
      ...(typeof record.width === "number" &&
      Number.isFinite(record.width) &&
      record.width > 0
        ? { width: record.width }
        : {}),
    } satisfies DataColumn;
  });
}

function optionForValue(column: DataColumn, value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const existing = column.options.find(
    (option) => option.id === trimmed || option.label === trimmed,
  );
  if (existing) return existing.id;
  const option: DataColumnOption = {
    id: `opt-${uid()}`,
    label: trimmed,
    color: DATA_OPTION_COLORS[column.options.length % DATA_OPTION_COLORS.length],
  };
  column.options.push(option);
  return option.id;
}

function coerceDataCell(column: DataColumn, value: unknown): DataCellValue {
  if (column.type === "checkbox") {
    return value === true || value === "true" || value === 1 || value === "1";
  }
  if (column.type === "number") {
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }
  if (column.type === "multiSelect") {
    const items = Array.isArray(value)
      ? value.map((item) => String(item ?? "").trim()).filter(Boolean)
      : typeof value === "string"
        ? value
            .split(/[,，、\n]/)
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    return Array.from(
      new Set(items.map((item) => optionForValue(column, item))),
    ).filter(Boolean);
  }
  if (column.type === "select") {
    return optionForValue(column, String(value ?? ""));
  }
  return String(value ?? "");
}

function emptyDataCell(type: DataColumnType): DataCellValue {
  if (type === "checkbox") return false;
  if (type === "number") return 0;
  if (type === "multiSelect") return [];
  return "";
}

function rowCellsFromInput(
  input: unknown,
  columns: DataColumn[],
  existing?: Record<string, DataCellValue>,
): Record<string, DataCellValue> {
  const raw =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const cells: Record<string, DataCellValue> = {};
  for (const column of columns) {
    const hasId = Object.prototype.hasOwnProperty.call(raw, column.id);
    const hasName = Object.prototype.hasOwnProperty.call(raw, column.name);
    const value = hasId
      ? raw[column.id]
      : hasName
        ? raw[column.name]
        : undefined;
    cells[column.id] =
      value === undefined
        ? (existing?.[column.id] ?? emptyDataCell(column.type))
        : coerceDataCell(column, value);
  }
  return cells;
}

function normalizeTableRow(
  input: unknown,
  columns: DataColumn[],
  existingRows: DataRow[] = [],
  fallbackIndex?: number,
): DataRow {
  const record =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const requestedId = typeof record.id === "string" ? record.id.trim() : "";
  const existing = requestedId
    ? existingRows.find((row) => row.id === requestedId)
    : fallbackIndex !== undefined
      ? existingRows[fallbackIndex]
      : undefined;
  const rawCells =
    record.cells &&
    typeof record.cells === "object" &&
    !Array.isArray(record.cells)
      ? record.cells
      : record;
  const now = Date.now();
  const id = existing?.id ?? (requestedId || `row-${uid()}`);
  return {
    id,
    cells: rowCellsFromInput(rawCells, columns, existing?.cells),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

function normalizeTableRows(
  input: unknown,
  columns: DataColumn[],
  existingRows: DataRow[] = [],
) {
  if (!Array.isArray(input)) return [];
  return input.map((row, index) =>
    normalizeTableRow(row, columns, existingRows, index),
  );
}

function findDataTable(state: ReturnType<typeof useAppStore.getState>, params: Record<string, any>) {
  const id = String(params.id ?? params.tableId ?? "").trim();
  const name = String(params.name ?? "").trim();
  if (id) return state.dataTables.find((table) => table.id === id) ?? null;
  if (name) {
    return (
      state.dataTables.find((table) => table.name === name) ??
      state.dataTables.find((table) =>
        table.name.toLowerCase().includes(name.toLowerCase()),
      ) ??
      null
    );
  }
  return null;
}

function defaultAgentDataColumns(): DataColumn[] {
  return [
    { id: `col-${uid()}`, name: "名称", type: "text", options: [], width: 240 },
    {
      id: `col-${uid()}`,
      name: "状态",
      type: "select",
      options: [
        { id: `opt-${uid()}`, label: "待处理", color: "#8a8f8d" },
        { id: `opt-${uid()}`, label: "进行中", color: "#3370ff" },
        { id: `opt-${uid()}`, label: "已完成", color: "#00b96b" },
      ],
      width: 132,
    },
    {
      id: `col-${uid()}`,
      name: "标签",
      type: "multiSelect",
      options: [],
      width: 160,
    },
    {
      id: `col-${uid()}`,
      name: "备注",
      type: "longText",
      options: [],
      width: 260,
    },
  ];
}

function dataTableSnapshot(table: DataTable, includeRows = true) {
  return {
    id: table.id,
    name: table.name,
    description: table.description,
    icon: table.icon,
    columns: table.columns.map((column) => ({
      id: column.id,
      name: column.name,
      type: column.type,
      options: column.options,
      ...(column.width ? { width: column.width } : {}),
    })),
    rowCount: table.rows.length,
    ...(includeRows
      ? {
          rows: table.rows.slice(0, 200),
          truncated: table.rows.length > 200,
        }
      : {}),
    updatedAt: table.updatedAt,
  };
}

// 单一能力源：Pi Agent 适配器与对外 MCP 的 list/call 都从这份原子能力定义派生。
export function createBuiltinCapabilities(
  skills: AgentSkill[] = [],
): BuiltinCapability[] {
  const capabilities: BuiltinCapability[] = [
    createTool(
      "get_workspace_overview",
      "查看工作区概览",
      "读取当前麻雀工作区的概览：当前页面、打开的文档、知识库、小记与数据表数量。修改前先调用此工具了解上下文。",
      emptyObjectSchema,
      async () => {
        const state = useAppStore.getState();
        const bridge = getActiveDocumentBridge();
        const snapshot = bridge?.getSnapshot() ?? null;
        const currentMemo = state.memos.find(
          (memo) => memo.id === state.selectedMemoId,
        );
        return textResult(
          JSON.stringify(
            {
              navigation: state.navigation,
              openDocument: snapshot
                ? {
                    id: snapshot.id,
                    title: snapshot.title,
                    selection: snapshot.selection,
                    hasSelection: snapshot.selection.to > snapshot.selection.from,
                    preview: truncateText(snapshot.markdown, 1200),
                  }
                : state.document
                  ? {
                      id: state.document.id,
                      title: state.document.title,
                      loadingEditor: true,
                    }
                  : null,
              currentMemo: currentMemo
                ? {
                    id: currentMemo.id,
                    title: currentMemo.title,
                    tags: currentMemo.tags,
                  }
                : null,
              books: state.books.map((book) => ({
                id: book.id,
                name: book.name,
              })),
              documents: state.documents
                .filter((doc) => !doc.isDeleted)
                .slice(0, 80)
                .map((doc) => ({
                  id: doc.id,
                  title: doc.title,
                  book: doc.bookName,
                })),
              counts: {
                documents: state.documents.filter((doc) => !doc.isDeleted).length,
                memos: state.memos.length,
                dataTables: state.dataTables.length,
              },
            },
            null,
            2,
          ),
          { kind: "overview" },
        );
      },
    ),
    createTool(
      "list_documents",
      "列出文档",
      "列出本地知识库中的文档，可按关键词或知识库筛选。",
      {
        type: "object",
        properties: {
          query: { type: "string", description: "标题关键词（可选）" },
          bookId: { type: "string", description: "知识库 ID（可选）" },
          limit: { type: "number", description: "最多返回数量，默认 30" },
        },
        additionalProperties: false,
      },
      async (params) => {
        const state = useAppStore.getState();
        const query = String(params.query ?? "").trim().toLowerCase();
        const bookId = String(params.bookId ?? "").trim();
        const limit = Math.max(
          1,
          Math.min(80, Number(params.limit ?? 30) || 30),
        );
        const items = state.documents
          .filter((doc) => !doc.isDeleted)
          .filter((doc) => !bookId || doc.bookId === bookId)
          .filter(
            (doc) =>
              !query ||
              doc.title.toLowerCase().includes(query) ||
              doc.excerpt.toLowerCase().includes(query),
          )
          .slice(0, limit)
          .map((doc) => ({
            id: doc.id,
            title: doc.title || "无标题文档",
            bookId: doc.bookId,
            book: doc.bookName,
            parentId: doc.parentId,
            updatedAt: doc.updatedAt,
          }));
        return textResult(JSON.stringify(items, null, 2), { count: items.length });
      },
    ),
    createTool(
      "read_document",
      "读取文档",
      "读取一篇文档的 Markdown 正文。优先使用当前打开文档的实时内容；也可以用 documentId 或 title 定位其他文档。",
      {
        type: "object",
        properties: {
          documentId: { type: "string", description: "文档 ID（可选）" },
          title: { type: "string", description: "文档标题关键词（可选）" },
        },
        additionalProperties: false,
      },
      async (params) => {
        const state = useAppStore.getState();
        const current = getActiveDocumentBridge()?.getSnapshot();
        const targetId = String(params.documentId ?? "").trim();
        const titleQuery = String(params.title ?? "").trim().toLowerCase();
        if (
          (!targetId || targetId === current?.id) &&
          (!titleQuery ||
            (current?.title ?? "").toLowerCase().includes(titleQuery))
        ) {
          if (current) {
            return textResult(
              JSON.stringify(
                {
                  id: current.id,
                  title: current.title,
                  markdown: truncateText(current.markdown, 36000),
                  selection: current.selection,
                  selectionText: current.selectionText,
                },
                null,
                2,
              ),
            );
          }
        }
        const summary = state.documents.find(
          (doc) =>
            !doc.isDeleted &&
            (targetId
              ? doc.id === targetId
              : titleQuery
                ? doc.title.toLowerCase().includes(titleQuery)
                : false),
        );
        const id = targetId || summary?.id;
        if (!id) {
          return textResult(
            "没有找到匹配的文档，请先使用 list_documents 查询。",
            {},
            true,
          );
        }
        const doc = await api.getDocument(id);
        return textResult(
          JSON.stringify(
            {
              id: doc.id,
              title: doc.title,
              book: doc.bookName,
              markdown: truncateText(documentToMarkdown(doc), 36000),
            },
            null,
            2,
          ),
        );
      },
    ),
    createTool(
      "create_document",
      "创建文档",
      "在麻雀知识库中创建一篇新文档并打开，可同时写入 Markdown 正文。",
      {
        type: "object",
        properties: {
          title: { type: "string", description: "文档标题" },
          markdown: { type: "string", description: "Markdown 正文（可选）" },
          bookId: { type: "string", description: "知识库 ID（可选）" },
          parentId: { type: "string", description: "父文档 ID（可选）" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const title = String(params.title ?? "").trim() || "无标题文档";
        const markdown = String(params.markdown ?? "");
        const html = markdown ? markdownToHtml(markdown) : "";
        const plain = markdown ? markdownToPlainText(markdown) : "";
        const created = await useAppStore.getState().createDocument({
          title,
          bookId: params.bookId ? String(params.bookId) : undefined,
          parentId: params.parentId ? String(params.parentId) : null,
          contentMarkdown: markdown,
          contentHtml: html,
          contentJson: "",
          contentText: plain,
          excerpt: makeExcerpt(plain),
          wordCount: estimateWordCount(plain),
        });
        if (!created) {
          return textResult("创建文档失败，请检查是否存在可用知识库。", {}, true);
        }
        await waitForDocumentBridge(created.id);
        return textResult(
          JSON.stringify({
            ok: true,
            id: created.id,
            title: created.title,
            book: created.bookName,
            message: "文档已创建并打开。",
          }),
        );
      },
    ),
    createTool(
      "edit_document",
      "编辑文档",
      "修改文档正文或标题。默认操作当前打开的文档；可用 documentId 切换到其他文档。支持 append、insert、replace_selection、replace_document。",
      {
        type: "object",
        properties: {
          documentId: {
            type: "string",
            description: "目标文档 ID（可选，默认当前文档）",
          },
          title: {
            type: "string",
            description: "新的文档标题（可选）",
          },
          mode: {
            type: "string",
            enum: ["append", "insert", "replace_selection", "replace_document"],
            description:
              "编辑模式：append 追加到末尾；insert 在光标处插入；replace_selection 替换选区；replace_document 替换全文。",
          },
          markdown: { type: "string", description: "要写入的 Markdown 内容" },
        },
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        let bridge = getActiveDocumentBridge();
        const requestedId = String(params.documentId ?? "").trim();
        if (requestedId) {
          bridge = await openDocumentForAgent(requestedId);
        }
        if (!bridge || !bridge.getSnapshot()) {
          return textResult(
            "当前没有打开的文档。请先使用 create_document 创建文档，或指定 documentId。",
            {},
            true,
          );
        }
        const snapshot = bridge.getSnapshot();
        if (!snapshot) {
          return textResult("无法读取当前文档状态。", {}, true);
        }
        const messages: string[] = [];
        if (typeof params.title === "string" && params.title.trim()) {
          if (bridge.setTitle(params.title)) {
            messages.push(`标题已更新为「${params.title.trim()}」`);
          }
        }
        const markdown = String(params.markdown ?? "");
        if (markdown.trim()) {
          const mode = String(params.mode ?? "insert");
          const validMode: DocumentAgentEdit["mode"] =
            mode === "append"
              ? "append"
              : mode === "replace_selection" || mode === "replace-selection"
                ? "replace-selection"
                : mode === "replace_document" || mode === "replace-document"
                  ? "replace-document"
                  : "insert";
          const result = bridge.applyEdit({
            mode: validMode,
            markdown,
          });
          if (!result.ok) {
            return textResult(result.message, {}, true);
          }
          messages.push(result.message);
        }
        if (!messages.length) {
          return textResult("没有提供需要修改的内容。", {}, true);
        }
        return textResult(
          JSON.stringify({
            ok: true,
            documentId: snapshot.id,
            title: params.title || snapshot.title,
            messages,
          }),
        );
      },
    ),
    createTool(
      "organize_document",
      "整理文档",
      "整理文档归属与状态：移动到知识库、调整父文档、收藏、置顶、移入回收站或从回收站恢复。只修改明确传入的属性，其余保持不变。",
      {
        type: "object",
        properties: {
          documentId: { type: "string", description: "文档 ID" },
          bookId: { type: "string", description: "目标知识库 ID（可选）" },
          parentId: {
            type: ["string", "null"],
            description: "父文档 ID；传 null 表示移到知识库根级（可选）",
          },
          isStarred: { type: "boolean", description: "是否收藏（可选）" },
          isPinned: { type: "boolean", description: "是否置顶（可选）" },
          trashed: {
            type: "boolean",
            description: "true 移入回收站；false 从回收站恢复（可选）",
          },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const id = String(params.documentId ?? "").trim();
        const doc = state.documents.find((item) => item.id === id);
        if (!doc) return textResult("没有找到该文档。", {}, true);
        const changes: string[] = [];
        if (typeof params.trashed === "boolean") {
          if (params.trashed && !doc.isDeleted) {
            await state.trashDocument(id);
            changes.push("已移入回收站");
          } else if (!params.trashed && doc.isDeleted) {
            await state.restoreDocument(id);
            changes.push("已从回收站恢复");
          }
        }
        if (typeof params.isStarred === "boolean") {
          if (doc.isStarred !== params.isStarred) {
            await state.toggleStar(id);
            changes.push(params.isStarred ? "已收藏" : "已取消收藏");
          }
        }
        if (typeof params.isPinned === "boolean") {
          if (doc.isPinned !== params.isPinned) {
            await state.togglePin(id);
            changes.push(params.isPinned ? "已置顶" : "已取消置顶");
          }
        }
        const nextBookId =
          typeof params.bookId === "string" && params.bookId.trim()
            ? params.bookId.trim()
            : doc.bookId;
        const hasParent = Object.prototype.hasOwnProperty.call(params, "parentId");
        const nextParentId = hasParent
          ? params.parentId === null
            ? null
            : String(params.parentId ?? "").trim() || null
          : doc.parentId;
        if (nextBookId !== doc.bookId || nextParentId !== doc.parentId) {
          await state.moveDocument({
            id,
            bookId: nextBookId,
            parentId: nextParentId,
          });
          changes.push("归属位置已更新");
        }
        if (!changes.length) {
          return textResult(
            JSON.stringify({
              ok: true,
              documentId: id,
              message: "文档已是目标状态，无需修改。",
            }),
          );
        }
        return textResult(
          JSON.stringify({
            ok: true,
            documentId: id,
            message: changes.join("；"),
          }),
        );
      },
    ),
    createTool(
      "duplicate_document",
      "复制文档",
      "复制一篇文档（包含正文和子文档），返回新文档 ID。",
      {
        type: "object",
        properties: {
          documentId: { type: "string", description: "要复制的文档 ID" },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        try {
          const duplicate = await api.duplicateDocument(
            String(params.documentId ?? ""),
          );
          await useAppStore.getState().refreshBootstrap();
          return textResult(
            JSON.stringify({
              ok: true,
              id: duplicate.id,
              title: duplicate.title,
              message: "已创建文档副本。",
            }),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "list_books",
      "列出知识库",
      "列出麻雀中的全部知识库及其文档数量。",
      emptyObjectSchema,
      async () => {
        const state = useAppStore.getState();
        const books = state.books.map((book) => ({
          id: book.id,
          name: book.name,
          description: book.description,
          icon: book.icon,
          color: book.color,
          documentCount: state.documents.filter(
            (doc) => !doc.isDeleted && doc.bookId === book.id,
          ).length,
        }));
        return textResult(JSON.stringify(books, null, 2));
      },
    ),
    createTool(
      "create_book",
      "创建知识库",
      "创建一个新的知识库，用于归类文档。",
      {
        type: "object",
        properties: {
          name: { type: "string", description: "知识库名称" },
          description: { type: "string", description: "简介（可选）" },
          icon: { type: "string", description: "图标名称或 emoji（可选）" },
          color: { type: "string", description: "主题色十六进制值（可选）" },
        },
        required: ["name"],
        additionalProperties: false,
      },
      async (params) => {
        const name = String(params.name ?? "").trim();
        if (!name) return textResult("知识库名称不能为空。", {}, true);
        const book = await useAppStore.getState().createBook({
          name,
          description: String(params.description ?? "").trim(),
          icon: String(params.icon ?? "").trim() || "book",
          color: String(params.color ?? "").trim() || "#00b96b",
        });
        if (!book) return textResult("创建知识库失败。", {}, true);
        return textResult(
          JSON.stringify({ ok: true, id: book.id, name: book.name }),
        );
      },
    ),
    createTool(
      "update_book",
      "编辑知识库",
      "修改知识库的名称、简介、图标或颜色。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "知识库 ID" },
          name: { type: "string", description: "新名称（可选）" },
          description: { type: "string", description: "新简介（可选）" },
          icon: { type: "string", description: "新图标（可选）" },
          color: { type: "string", description: "新颜色（可选）" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        const id = String(params.id ?? "").trim();
        const ok = await useAppStore.getState().updateBook({
          id,
          ...(typeof params.name === "string" ? { name: params.name.trim() } : {}),
          ...(typeof params.description === "string"
            ? { description: params.description.trim() }
            : {}),
          ...(typeof params.icon === "string" ? { icon: params.icon.trim() } : {}),
          ...(typeof params.color === "string" ? { color: params.color.trim() } : {}),
        });
        return ok
          ? textResult(JSON.stringify({ ok: true, id, message: "知识库已更新。" }))
          : textResult("更新知识库失败。", {}, true);
      },
    ),
    createTool(
      "delete_book",
      "删除知识库",
      "删除一个知识库。仅在用户明确要求删除该知识库时使用；删除前请先确认知识库 ID。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "知识库 ID" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        const id = String(params.id ?? "").trim();
        const state = useAppStore.getState();
        const book = state.books.find((item) => item.id === id);
        if (!book) return textResult("没有找到该知识库。", {}, true);
        await state.deleteBook(id);
        const exists = useAppStore
          .getState()
          .books.some((item) => item.id === id);
        return exists
          ? textResult("删除知识库失败，请检查其中是否还有关联内容。", {}, true)
          : textResult(
              JSON.stringify({
                ok: true,
                id,
                name: book.name,
                message: "知识库已删除。",
              }),
            );
      },
    ),
    createTool(
      "list_document_versions",
      "列出文档历史版本",
      "读取指定文档的历史快照列表，可用于审阅或恢复。",
      {
        type: "object",
        properties: {
          documentId: { type: "string", description: "文档 ID" },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
      async (params) => {
        try {
          const versions = await api.listVersions(
            String(params.documentId ?? ""),
          );
          return textResult(
            JSON.stringify(
              versions.map((version) => ({
                id: version.id,
                label: version.label,
                title: version.title,
                createdAt: version.createdAt,
              })),
              null,
              2,
            ),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "snapshot_document",
      "创建文档快照",
      "为指定文档创建历史版本快照，便于后续恢复。",
      {
        type: "object",
        properties: {
          documentId: { type: "string", description: "文档 ID" },
          label: { type: "string", description: "版本说明（可选）" },
        },
        required: ["documentId"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        try {
          const version = await api.snapshotDocument({
            documentId: String(params.documentId ?? ""),
            label: typeof params.label === "string" ? params.label : undefined,
          });
          return textResult(
            JSON.stringify({ ok: true, id: version.id, label: version.label }),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "restore_document_version",
      "恢复文档版本",
      "把文档恢复到指定历史版本快照，会覆盖当前正文。仅在用户明确要求回滚到某个版本时使用。",
      {
        type: "object",
        properties: {
          versionId: { type: "string", description: "历史版本 ID" },
        },
        required: ["versionId"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        try {
          const restored = await api.restoreVersion(
            String(params.versionId ?? ""),
          );
          useAppStore.getState().applyRestoredDocument(restored);
          await waitForDocumentBridge(restored.id);
          return textResult(
            JSON.stringify({
              ok: true,
              documentId: restored.id,
              title: restored.title,
              message: "文档已恢复到所选历史版本。",
            }),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "search_workspace",
      "搜索工作区",
      "同时搜索文档、小记、数据表和当前文档正文，返回匹配摘要。",
      {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词" },
          limit: { type: "number", description: "最多结果数，默认 12" },
        },
        required: ["query"],
        additionalProperties: false,
      },
      async (params) => {
        const query = String(params.query ?? "").trim().toLowerCase();
        if (!query) return textResult("搜索关键词不能为空。", {}, true);
        const limit = Math.max(1, Math.min(30, Number(params.limit ?? 12) || 12));
        const state = useAppStore.getState();
        const results: Array<Record<string, unknown>> = [];
        const snapshot = getActiveDocumentBridge()?.getSnapshot();
        if (snapshot && snapshot.markdown.toLowerCase().includes(query)) {
          const index = snapshot.markdown.toLowerCase().indexOf(query);
          results.push({
            kind: "current_document",
            id: snapshot.id,
            title: snapshot.title,
            excerpt: snapshot.markdown.slice(
              Math.max(0, index - 60),
              index + 180,
            ),
          });
        }
        state.documents
          .filter((doc) => !doc.isDeleted)
          .forEach((doc) => {
            if (results.length >= limit) return;
            const haystack = `${doc.title}\n${doc.excerpt}`.toLowerCase();
            if (!haystack.includes(query)) return;
            results.push({
              kind: "document",
              id: doc.id,
              title: doc.title,
              book: doc.bookName,
              excerpt: doc.excerpt,
            });
          });
        state.memos.forEach((memo) => {
          if (results.length >= limit) return;
          const plain = markdownToPlainText(memo.content);
          const haystack =
            `${memo.title}\n${plain}\n${memo.tags.join(" ")}`.toLowerCase();
          if (!haystack.includes(query)) return;
          results.push({
            kind: "memo",
            id: memo.id,
            title: memo.title || makeExcerpt(plain, 36),
            tags: memo.tags,
            excerpt: makeExcerpt(plain, 180),
          });
        });
        state.dataTables.forEach((table) => {
          if (results.length >= limit) return;
          const haystack =
            `${table.name}\n${table.description}`.toLowerCase();
          if (!haystack.includes(query)) return;
          results.push({
            kind: "data_table",
            id: table.id,
            title: table.name,
            excerpt: table.description,
          });
        });
        return textResult(
          JSON.stringify({ query, results: results.slice(0, limit) }, null, 2),
          { count: Math.min(results.length, limit) },
        );
      },
    ),
    createTool(
      "list_memos",
      "列出小记",
      "列出本地小记，可按关键词或标签筛选。",
      {
        type: "object",
        properties: {
          query: { type: "string", description: "关键词（可选）" },
          tag: { type: "string", description: "标签（可选，不含 #）" },
          limit: { type: "number", description: "最多返回数量，默认 30" },
        },
        additionalProperties: false,
      },
      async (params) => {
        const state = useAppStore.getState();
        const query = String(params.query ?? "").trim().toLowerCase();
        const tag = String(params.tag ?? "").replace(/^#/, "").trim().toLowerCase();
        const limit = Math.max(1, Math.min(80, Number(params.limit ?? 30) || 30));
        const memos = state.memos
          .filter((memo) => !tag || memo.tags.some((item) => item.toLowerCase() === tag))
          .filter((memo) => {
            if (!query) return true;
            return `${memo.title}\n${memo.content}\n${memo.tags.join(" ")}`
              .toLowerCase()
              .includes(query);
          })
          .slice(0, limit)
          .map((memo) => ({
            id: memo.id,
            title: memo.title,
            content: makeExcerpt(markdownToPlainText(memo.content), 220),
            tags: memo.tags,
            isPinned: memo.isPinned,
            updatedAt: memo.updatedAt,
          }));
        return textResult(JSON.stringify(memos, null, 2), { count: memos.length });
      },
    ),
    createTool(
      "create_memo",
      "创建小记",
      "创建一条轻量灵感小记。标签直接从正文中的 #标签 自动提取，也可额外提供 tags。",
      {
        type: "object",
        properties: {
          content: { type: "string", description: "小记正文（Markdown，可用 #标签）" },
          title: { type: "string", description: "可选标题" },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "额外标签（可选）",
          },
          pin: { type: "boolean", description: "是否置顶（可选）" },
        },
        required: ["content"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const content = String(params.content ?? "").trim();
        if (!content) return textResult("小记正文不能为空。", {}, true);
        const explicitTags = Array.isArray(params.tags)
          ? params.tags.map((item: unknown) => String(item).replace(/^#/, "").trim())
          : [];
        const tags = Array.from(
          new Set([...extractMemoTags(content), ...explicitTags]),
        )
          .filter(Boolean)
          .slice(0, 12);
        const memo = await useAppStore.getState().createMemo({
          title: String(params.title ?? "").trim(),
          content,
          tags,
        });
        if (!memo) return textResult("创建小记失败。", {}, true);
        if (params.pin) {
          await useAppStore.getState().toggleMemoPin(memo.id);
        }
        return textResult(
          JSON.stringify({
            ok: true,
            id: memo.id,
            tags,
            message: "小记已创建。标签已从正文提取并保存。",
          }),
        );
      },
    ),
    createTool(
      "update_memo",
      "编辑小记",
      "编辑已有小记的标题或正文；如正文包含 #标签，将自动同步标签列表。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "小记 ID" },
          title: { type: "string", description: "新标题（可选）" },
          content: { type: "string", description: "新正文（可选）" },
          mode: {
            type: "string",
            enum: ["replace", "append"],
            description: "替换或追加正文，默认 replace",
          },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const memo = state.memos.find((item) => item.id === String(params.id));
        if (!memo) return textResult("没有找到该小记。", {}, true);
        const nextContent =
          typeof params.content === "string"
            ? params.mode === "append"
              ? `${memo.content}\n\n${params.content}`.trim()
              : params.content
            : memo.content;
        const tags = extractMemoTags(nextContent);
        const saved = await state.saveMemo({
          id: memo.id,
          title:
            typeof params.title === "string" ? params.title.trim() : memo.title,
          content: nextContent,
          tags: tags.length ? tags : extractMemoTags(memo.content).length ? [] : memo.tags,
        });
        if (!saved) return textResult("保存小记失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            id: saved.id,
            tags: saved.tags,
            message: "小记已更新。",
          }),
        );
      },
    ),
    createTool(
      "delete_memo",
      "删除小记",
      "永久删除一条小记。仅在用户明确要求删除时使用。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "小记 ID" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        const id = String(params.id ?? "").trim();
        const state = useAppStore.getState();
        if (!state.memos.some((memo) => memo.id === id)) {
          return textResult("没有找到该小记。", {}, true);
        }
        await state.deleteMemo(id);
        return textResult(JSON.stringify({ ok: true, id, message: "小记已删除。" }));
      },
    ),
    createTool(
      "create_diagram",
      "创建思维导图或画板",
      "在当前文档插入一个可继续编辑的自研画布，支持思维导图或流程图形状。节点和连线会自动布局，连线绑定到形状连接点。",
      {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["mindmap", "board"],
            description: "mindmap 为思维导图，board 为形状画板",
          },
          title: { type: "string", description: "画布标题" },
          direction: {
            type: "string",
            enum: ["horizontal", "vertical"],
            description: "画板自动布局方向，默认 horizontal",
          },
          nodes: {
            type: "array",
            description: "节点列表",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                text: { type: "string" },
                shape: {
                  type: "string",
                  enum: [...BOARD_SHAPE_KINDS],
                },
                x: { type: "number" },
                y: { type: "number" },
              },
              required: ["text"],
              additionalProperties: false,
            },
          },
          edges: {
            type: "array",
            description: "节点之间的有向连线",
            items: {
              type: "object",
              properties: {
                from: { type: "string" },
                to: { type: "string" },
                label: { type: "string" },
              },
              required: ["from", "to"],
              additionalProperties: false,
            },
          },
        },
        required: ["kind", "title", "nodes"],
        additionalProperties: false,
      },
      async (params) => {
        const kind = params.kind === "mindmap" ? "mindmap" : "board";
        const title = String(params.title ?? "").trim() ||
          (kind === "mindmap" ? "思维导图" : "画板");
        const nodes = Array.isArray(params.nodes) ? params.nodes : [];
        if (!nodes.length) {
          return textResult("至少需要一个节点。", {}, true);
        }
        const scene = buildDiagramScene({
          kind,
          title,
          direction: params.direction === "vertical" ? "vertical" : "horizontal",
          nodes,
          edges: Array.isArray(params.edges) ? params.edges : [],
        });
        let bridge = getActiveDocumentBridge();
        let createdDocument = false;
        if (!bridge?.getSnapshot()) {
          await flushPendingEditors();
          const created = await useAppStore.getState().createDocument({
            title,
            contentMarkdown: "",
            contentHtml: "",
            contentJson: "",
            contentText: "",
            excerpt: "",
            wordCount: 0,
          });
          if (!created) {
            return textResult("当前没有打开的文档，且无法自动创建文档。", {}, true);
          }
          bridge = await waitForDocumentBridge(created.id);
          createdDocument = true;
        }
        if (!bridge) {
          return textResult("无法连接到当前文档编辑器。", {}, true);
        }
        const result = bridge.insertBlock({
          type: "drawing",
          kind,
          title,
          scene: JSON.stringify(scene),
        });
        if (!result.ok) return textResult(result.message, {}, true);
        return textResult(
          JSON.stringify({
            ...result,
            ok: true,
            createdDocument,
            kind,
            title,
            nodeCount: nodes.length,
            edgeCount: Array.isArray(params.edges) ? params.edges.length : 0,
            message: `${kind === "mindmap" ? "思维导图" : "画板"}已插入，可在文档中直接继续编辑。`,
          }),
        );
      },
    ),
    createTool(
      "get_knowledge_index",
      "查看知识索引",
      "读取整个知识库的索引总览、统计、主题分类；可选返回索引条目目录。索引包含摘要、关键词和关联，不包含全文。未编译时会先建立本地索引。",
      {
        type: "object",
        properties: {
          category: { type: "string", description: "按主题分类筛选（可选）" },
          includeEntries: {
            type: "boolean",
            description: "是否返回条目目录，默认 false",
          },
          limit: {
            type: "number",
            description: "包含条目时的最大数量，默认 60，最大 200",
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        const index = await ensureFreshWikiIndex();
        if (!index) return textResult("无法建立知识索引，请稍后重试。", {}, true);
        const category = String(params.category ?? "").trim();
        const limit = Math.max(
          1,
          Math.min(200, Number(params.limit ?? 60) || 60),
        );
        const categoryEntryIds = category
          ? (index.categories.find((item) => item.name === category)?.entryIds ??
            [])
          : null;
        const entries =
          params.includeEntries === true
            ? index.entries
                .filter(
                  (entry) =>
                    !categoryEntryIds ||
                    categoryEntryIds.includes(entry.id) ||
                    entry.category === category,
                )
                .slice(0, limit)
                .map(compactWikiEntry)
            : undefined;
        return textResult(
          JSON.stringify(
            {
              compiledBy: index.compiledBy,
              provider: index.provider,
              model: index.model,
              generatedAt: index.generatedAt,
              lastLlmAt: index.lastLlmAt,
              overview: index.overview,
              stats: index.stats,
              totalEntries: index.entries.length,
              categories: index.categories,
              ...(entries ? { entries } : {}),
            },
            null,
            2,
          ),
          { kind: "knowledge_index", compiledBy: index.compiledBy },
        );
      },
    ),
    createTool(
      "search_knowledge_index",
      "检索知识索引",
      "按关键词、标签、主题分类与类型检索知识索引，返回匹配条目的摘要和关联 ID。定位后再用 read_indexed_entry 读取原文，不要把整个知识库塞入上下文。",
      {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词，可空格分词" },
          kind: {
            type: "string",
            enum: ["all", "doc", "memo", "table"],
            description: "条目类型，默认 all",
          },
          category: { type: "string", description: "主题分类（可选）" },
          limit: {
            type: "number",
            description: "最多返回条数，默认 10，最大 50",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
      async (params) => {
        const index = await ensureFreshWikiIndex();
        if (!index) return textResult("知识索引尚未建立。", {}, true);
        const query = String(params.query ?? "").trim();
        const kind =
          params.kind === "doc" ||
          params.kind === "memo" ||
          params.kind === "table"
            ? params.kind
            : "all";
        const category = String(params.category ?? "").trim() || undefined;
        const limit = Math.max(
          1,
          Math.min(50, Number(params.limit ?? 10) || 10),
        );
        const results = searchWikiEntries(index, query, {
          kind,
          category,
          limit,
        });
        return textResult(
          JSON.stringify(
            {
              query,
              compiledBy: index.compiledBy,
              generatedAt: index.generatedAt,
              count: results.length,
              results: results.map(({ entry, score }) => ({
                ...compactWikiEntry(entry),
                score,
              })),
            },
            null,
            2,
          ),
          { kind: "knowledge_index_search", count: results.length },
        );
      },
    ),
    createTool(
      "read_indexed_entry",
      "读取索引条目原文",
      "读取知识索引中某个条目的原文或结构化内容。文档返回 Markdown 截断文本，小记返回正文，数据表返回字段与记录；同时返回关联条目提示。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "索引条目 ID 或目标 ID" },
          title: { type: "string", description: "也可按标题关键词定位" },
          maxChars: {
            type: "number",
            description: "正文最大字符数，默认 8000，最大 30000",
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        const index = await ensureFreshWikiIndex();
        if (!index) return textResult("知识索引尚未建立。", {}, true);
        const id = String(params.id ?? "").trim();
        const titleQuery = String(params.title ?? "").trim().toLowerCase();
        const entry =
          index.entries.find(
            (item) => item.id === id || item.targetId === id,
          ) ??
          (titleQuery
            ? index.entries.find((item) =>
                item.title.toLowerCase().includes(titleQuery),
              )
            : undefined);
        if (!entry) {
          return textResult(
            "没有找到对应的索引条目。请先使用 search_knowledge_index 定位。",
            {},
            true,
          );
        }
        const maxChars = Math.max(
          500,
          Math.min(30000, Number(params.maxChars ?? 8000) || 8000),
        );
        const state = useAppStore.getState();
        let content = "";
        let extra: Record<string, unknown> = {};
        if (entry.kind === "doc") {
          const doc = await api.getDocument(entry.targetId);
          if (!doc) {
            return textResult("原文文档可能已被删除。", {}, true);
          }
          content = truncateText(documentToMarkdown(doc), maxChars);
          extra = {
            bookId: doc.bookId,
            bookName: doc.bookName,
            version: doc.version,
            updatedAt: doc.updatedAt,
          };
        } else if (entry.kind === "memo") {
          const memo = state.memos.find((item) => item.id === entry.targetId);
          if (!memo) return textResult("原文小记可能已被删除。", {}, true);
          content = truncateText(memo.content, maxChars);
          extra = { tags: memo.tags, updatedAt: memo.updatedAt };
        } else {
          const table = state.dataTables.find(
            (item) => item.id === entry.targetId,
          );
          if (!table) return textResult("原数据表可能已被删除。", {}, true);
          content = truncateText(
            JSON.stringify(dataTableSnapshot(table, true), null, 2),
            maxChars,
          );
          extra = { rowCount: table.rows.length, updatedAt: table.updatedAt };
        }
        const related = index.entries
          .filter(
            (item) =>
              entry.relatedIds.includes(item.id) ||
              item.relatedIds.includes(entry.id) ||
              item.title === entry.title,
          )
          .filter((item) => item.id !== entry.id)
          .slice(0, 10)
          .map(compactWikiEntry);
        return textResult(
          JSON.stringify(
            {
              entry: compactWikiEntry(entry),
              ...extra,
              content,
              related,
            },
            null,
            2,
          ),
          { kind: "indexed_entry", id: entry.id },
        );
      },
    ),
    createTool(
      "list_knowledge_links",
      "查看知识关联",
      "查看索引条目之间的关联关系。提供 id 时返回该条目的出链、关联合并反向引用；不提供时返回全库关联边。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "索引条目 ID（可选）" },
          limit: {
            type: "number",
            description: "返回条目数上限，默认 120，最大 300",
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        const index = await ensureFreshWikiIndex();
        if (!index) return textResult("知识索引尚未建立。", {}, true);
        const limit = Math.max(
          1,
          Math.min(300, Number(params.limit ?? 120) || 120),
        );
        const id = String(params.id ?? "").trim();
        if (id) {
          const entry = index.entries.find(
            (item) => item.id === id || item.targetId === id,
          );
          if (!entry) return textResult("没有找到该索引条目。", {}, true);
          const related = index.entries
            .filter(
              (item) =>
                item.id !== entry.id &&
                (entry.relatedIds.includes(item.id) ||
                  item.relatedIds.includes(entry.id) ||
                  entry.links.includes(item.title) ||
                  item.links.includes(entry.title)),
            )
            .map((item) => ({
              id: item.id,
              title: item.title,
              kind: item.kind,
              summary: item.summary,
            }));
          return textResult(
            JSON.stringify(
              {
                entry: compactWikiEntry(entry),
                links: entry.links,
                related,
              },
              null,
              2,
            ),
          );
        }
        const entries = index.entries.slice(0, limit).map((entry) => ({
          id: entry.id,
          title: entry.title,
          kind: entry.kind,
          category: entry.category,
          links: entry.links,
          relatedIds: entry.relatedIds,
        }));
        return textResult(
          JSON.stringify(
            {
              total: index.entries.length,
              truncated: index.entries.length > limit,
              entries,
            },
            null,
            2,
          ),
        );
      },
    ),
    createTool(
      "rebuild_knowledge_index",
      "重建知识索引",
      "重新扫描整个知识库并编译索引。useLlm 为 true 时使用当前配置模型整理摘要、关键词、主题分类与关联；未配置模型时自动回退本地索引。",
      {
        type: "object",
        properties: {
          useLlm: {
            type: "boolean",
            description: "是否调用当前模型编译，默认 true",
          },
        },
        additionalProperties: false,
      },
      async (params, signal) => {
        const useLlm = params.useLlm !== false;
        const index = await refreshWikiIndex({ useLlm, signal });
        if (!index) return textResult("重建知识索引失败。", {}, true);
        return textResult(
          JSON.stringify(
            {
              ok: true,
              compiledBy: index.compiledBy,
              provider: index.provider,
              model: index.model,
              overview: index.overview,
              stats: index.stats,
              categoryCount: index.categories.length,
              generatedAt: index.generatedAt,
              note: useWikiStore.getState().lastCompileNote,
            },
            null,
            2,
          ),
          { kind: "knowledge_index_rebuilt", compiledBy: index.compiledBy },
        );
      },
    ),
    createTool(
      "list_whiteboards",
      "列出自由画板",
      "列出本地保存的所有自由画板及其元素数量和更新时间。",
      emptyObjectSchema,
      async () => {
        await useWhiteboardStore.getState().load();
        const boards = useWhiteboardStore.getState().boards.map((board) => ({
          id: board.id,
          title: board.title,
          elementCount: countSceneElements(board.scene),
          hasPreview: Boolean(board.svg),
          updatedAt: board.updatedAt,
        }));
        return textResult(JSON.stringify(boards, null, 2), {
          count: boards.length,
        });
      },
    ),
    createTool(
      "get_whiteboard",
      "读取自由画板",
      "读取指定自由画板的标题、场景数据与基础统计。可用 id 或标题定位。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "画板 ID（可选）" },
          title: { type: "string", description: "画板标题（可选）" },
        },
        additionalProperties: false,
      },
      async (params) => {
        await useWhiteboardStore.getState().load();
        const board = findWhiteboard(
          useWhiteboardStore.getState().boards,
          params,
        );
        if (!board) return textResult("没有找到该自由画板。", {}, true);
        return textResult(
          JSON.stringify(
            {
              id: board.id,
              title: board.title,
              elementCount: countSceneElements(board.scene),
              hasPreview: Boolean(board.svg),
              createdAt: board.createdAt,
              updatedAt: board.updatedAt,
              scene: truncateText(board.scene, 24000),
            },
            null,
            2,
          ),
        );
      },
    ),
    createTool(
      "create_whiteboard",
      "创建自由画板",
      "新建一个手绘风自由画板。可提供语义节点与连线（自动布局并绑定连接点），也可传入底层画布元素骨架；可选同时把画板嵌入当前文档。",
      {
        type: "object",
        properties: {
          title: { type: "string", description: "画板标题" },
          nodes: {
            type: "array",
            description: "节点列表",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                label: { type: "string" },
                type: {
                  type: "string",
                  enum: ["rectangle", "ellipse", "diamond"],
                },
                x: { type: "number" },
                y: { type: "number" },
                width: { type: "number" },
                height: { type: "number" },
                color: { type: "string" },
                background: { type: "string" },
              },
              required: ["label"],
              additionalProperties: false,
            },
          },
          edges: {
            type: "array",
            description: "节点连线",
            items: {
              type: "object",
              properties: {
                from: { type: "string" },
                to: { type: "string" },
                label: { type: "string" },
                color: { type: "string" },
                style: {
                  type: "string",
                  enum: ["solid", "dashed", "dotted"],
                },
                arrowStart: { type: "boolean" },
                arrowEnd: { type: "boolean" },
              },
              required: ["from", "to"],
              additionalProperties: false,
            },
          },
          elements: {
            type: "array",
            description: "底层画布元素骨架（可选，供高级场景使用）",
            items: { type: "object" },
          },
          insertIntoDocument: {
            type: "boolean",
            description: "是否同时把画板嵌入当前文档，默认 false",
          },
          open: {
            type: "boolean",
            description: "创建后是否切换到自由画板页面，默认 false",
          },
        },
        required: ["title"],
        additionalProperties: false,
      },
      async (params) => {
        const title = String(params.title ?? "").trim() || "未命名画板";
        const nodes = parseWhiteboardNodes(params.nodes);
        const edges = parseWhiteboardEdges(params.edges);
        const elements = Array.isArray(params.elements)
          ? (params.elements as unknown[])
          : undefined;
        const built = await buildWhiteboardScene({ nodes, edges, elements });
        const board = await useWhiteboardStore.getState().create({
          title,
          scene: built.scene,
          svg: built.svg,
        });
        let inserted = false;
        let createdDocument = false;
        if (params.insertIntoDocument === true) {
          const context = await ensureActiveDocumentBridge(title);
          if (!context.bridge) {
            return textResult(
              JSON.stringify({
                ok: false,
                id: board.id,
                title: board.title,
                message: "画板已创建，但当前没有可用文档，未能嵌入。",
              }),
              {},
              true,
            );
          }
          const result = context.bridge.insertBlock({
            type: "whiteboard",
            title: board.title,
            scene: board.scene,
            svg: board.svg,
          });
          if (!result.ok) {
            return textResult(result.message, {}, true);
          }
          inserted = true;
          createdDocument = context.createdDocument;
        }
        if (
          params.open === true &&
          isPluginEnabled(
            "whiteboard",
            useAppStore.getState().settings.disabledPlugins,
          )
        ) {
          useAppStore.getState().setNavigation({ type: "whiteboard" });
        }
        return textResult(
          JSON.stringify(
            {
              ok: true,
              id: board.id,
              title: board.title,
              elementCount: built.elementCount,
              hasPreview: Boolean(board.svg),
              inserted,
              createdDocument,
              message: inserted
                ? "自由画板已创建并嵌入当前文档。"
                : "自由画板已创建，可在自由画板页面继续编辑。",
            },
            null,
            2,
          ),
          { kind: "whiteboard", id: board.id },
        );
      },
    ),
    createTool(
      "update_whiteboard",
      "更新自由画板",
      "修改自由画板标题或重新生成场景内容。提供 nodes/edges/elements 时会重新计算布局与预览；只改标题时保留原画面。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "画板 ID" },
          title: { type: "string", description: "新标题（可选）" },
          nodes: {
            type: "array",
            description: "新的节点列表（可选）",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                label: { type: "string" },
                type: {
                  type: "string",
                  enum: ["rectangle", "ellipse", "diamond"],
                },
                x: { type: "number" },
                y: { type: "number" },
                width: { type: "number" },
                height: { type: "number" },
                color: { type: "string" },
                background: { type: "string" },
              },
              required: ["label"],
              additionalProperties: false,
            },
          },
          edges: {
            type: "array",
            description: "新的连线列表（可选）",
            items: {
              type: "object",
              properties: {
                from: { type: "string" },
                to: { type: "string" },
                label: { type: "string" },
                color: { type: "string" },
                style: {
                  type: "string",
                  enum: ["solid", "dashed", "dotted"],
                },
                arrowStart: { type: "boolean" },
                arrowEnd: { type: "boolean" },
              },
              required: ["from", "to"],
              additionalProperties: false,
            },
          },
          elements: {
            type: "array",
            description: "新的底层画布元素骨架（可选）",
            items: { type: "object" },
          },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        await useWhiteboardStore.getState().load();
        const board = findWhiteboard(
          useWhiteboardStore.getState().boards,
          params,
        );
        if (!board) return textResult("没有找到该自由画板。", {}, true);
        const patch: {
          title?: string;
          scene?: string;
          svg?: string;
        } = {};
        if (typeof params.title === "string" && params.title.trim()) {
          patch.title = params.title.trim();
        }
        const hasGeometry =
          Array.isArray(params.nodes) ||
          Array.isArray(params.edges) ||
          Array.isArray(params.elements);
        if (hasGeometry) {
          const built = await buildWhiteboardScene({
            nodes: parseWhiteboardNodes(params.nodes),
            edges: parseWhiteboardEdges(params.edges),
            elements: Array.isArray(params.elements)
              ? (params.elements as unknown[])
              : undefined,
          });
          patch.scene = built.scene;
          patch.svg = built.svg;
        }
        if (!Object.keys(patch).length) {
          return textResult("没有提供需要更新的字段。", {}, true);
        }
        const updated = await useWhiteboardStore
          .getState()
          .update(board.id, patch);
        if (!updated) return textResult("更新自由画板失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            id: updated.id,
            title: updated.title,
            elementCount: countSceneElements(updated.scene),
            hasPreview: Boolean(updated.svg),
            message: "自由画板已更新。",
          }),
        );
      },
    ),
    createTool(
      "insert_whiteboard",
      "将自由画板嵌入文档",
      "把已有的自由画板作为可双击编辑的块插入当前文档；没有打开文档时会自动创建一篇。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "画板 ID（可选）" },
          title: { type: "string", description: "画板标题（可选）" },
        },
        additionalProperties: false,
      },
      async (params) => {
        await useWhiteboardStore.getState().load();
        const board = findWhiteboard(
          useWhiteboardStore.getState().boards,
          params,
        );
        if (!board) return textResult("没有找到该自由画板。", {}, true);
        const context = await ensureActiveDocumentBridge(board.title);
        if (!context.bridge) {
          return textResult("无法连接到当前文档编辑器。", {}, true);
        }
        const result = context.bridge.insertBlock({
          type: "whiteboard",
          title: board.title,
          scene: board.scene,
          svg: board.svg,
        });
        if (!result.ok) return textResult(result.message, {}, true);
        return textResult(
          JSON.stringify({
            ...result,
            ok: true,
            boardId: board.id,
            title: board.title,
            createdDocument: context.createdDocument,
          }),
        );
      },
    ),
    createTool(
      "delete_whiteboard",
      "删除自由画板",
      "永久删除一个自由画板。仅在用户明确要求删除时使用；已嵌入文档的预览块不会自动移除。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "画板 ID" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        const id = String(params.id ?? "").trim();
        const removed = await useWhiteboardStore.getState().remove(id);
        if (!removed) return textResult("没有找到该自由画板。", {}, true);
        return textResult(JSON.stringify({ ok: true, id, message: "自由画板已删除。" }));
      },
    ),
    createTool(
      "insert_formula",
      "插入公式",
      "在当前文档光标处插入 LaTeX 公式块。排版对齐沿用统一公式节点属性。",
      {
        type: "object",
        properties: {
          latex: { type: "string", description: "LaTeX 公式内容，不含 $$" },
          align: {
            type: "string",
            enum: ["left", "center", "right", "justify"],
            description: "对齐方式，默认 left",
          },
        },
        required: ["latex"],
        additionalProperties: false,
      },
      async (params) => {
        const bridge = getActiveDocumentBridge();
        if (!bridge?.getSnapshot()) {
          return textResult("请先打开一篇文档再插入公式。", {}, true);
        }
        const block: AgentBlockSpec = {
          type: "formula",
          latex: String(params.latex ?? ""),
          align:
            params.align === "center" ||
            params.align === "right" ||
            params.align === "justify"
              ? params.align
              : "left",
        };
        const result = bridge.insertBlock(block);
        return result.ok
          ? textResult(JSON.stringify({ ...result, ok: true }))
          : textResult(result.message, {}, true);
      },
    ),
    createTool(
      "insert_mermaid",
      "插入 Mermaid 图表",
      "在当前文档光标处插入可编辑的 Mermaid 图表块。",
      {
        type: "object",
        properties: {
          code: { type: "string", description: "Mermaid 源码" },
        },
        required: ["code"],
        additionalProperties: false,
      },
      async (params) => {
        const bridge = getActiveDocumentBridge();
        if (!bridge?.getSnapshot()) {
          return textResult("请先打开一篇文档再插入图表。", {}, true);
        }
        const result = bridge.insertBlock({
          type: "mermaid",
          code: String(params.code ?? ""),
        });
        return result.ok
          ? textResult(JSON.stringify({ ...result, ok: true }))
          : textResult(result.message, {}, true);
      },
    ),
    createTool(
      "insert_table",
      "插入表格",
      "在当前文档光标处插入可编辑表格。第一行作为表头。",
      {
        type: "object",
        properties: {
          rows: {
            type: "array",
            description: "二维字符串数组，第一行为表头",
            items: {
              type: "array",
              items: { type: "string" },
            },
          },
        },
        required: ["rows"],
        additionalProperties: false,
      },
      async (params) => {
        const bridge = getActiveDocumentBridge();
        if (!bridge?.getSnapshot()) {
          return textResult("请先打开一篇文档再插入表格。", {}, true);
        }
        const rows = Array.isArray(params.rows)
          ? params.rows.map((row: unknown) =>
              Array.isArray(row) ? row.map((cell) => String(cell ?? "")) : [],
            )
          : [];
        const result = bridge.insertBlock({ type: "table", rows });
        return result.ok
          ? textResult(JSON.stringify({ ...result, ok: true }))
          : textResult(result.message, {}, true);
      },
    ),
    createTool(
      "insert_callout",
      "插入提示块",
      "在当前文档插入突出显示的提示块。",
      {
        type: "object",
        properties: {
          text: { type: "string", description: "提示内容" },
          tone: {
            type: "string",
            enum: ["info", "tip", "success", "warning", "danger"],
            description: "提示类型，默认 info",
          },
        },
        required: ["text"],
        additionalProperties: false,
      },
      async (params) => {
        const bridge = getActiveDocumentBridge();
        if (!bridge?.getSnapshot()) {
          return textResult("请先打开一篇文档再插入提示块。", {}, true);
        }
        const result = bridge.insertBlock({
          type: "callout",
          text: String(params.text ?? ""),
          tone:
            params.tone === "tip" ||
            params.tone === "success" ||
            params.tone === "warning" ||
            params.tone === "danger"
              ? params.tone
              : "info",
        });
        return result.ok
          ? textResult(JSON.stringify({ ...result, ok: true }))
          : textResult(result.message, {}, true);
      },
    ),
    createTool(
      "navigate_workspace",
      "切换工作区页面",
      "切换麻雀中的页面：首页、知识库、小记、待办、多维表格、知识图谱、知识索引或自由画板，也可以打开某篇文档。只能切换到当前已启用插件对应的页面。",
      {
        type: "object",
        properties: {
          target: {
            type: "string",
            enum: [
              "home",
              "books",
              "memos",
              "todos",
              "databases",
              "graph",
              "wiki",
              "whiteboard",
              "document",
            ],
          },
          documentId: { type: "string", description: "当 target=document 时必填" },
        },
        required: ["target"],
        additionalProperties: false,
      },
      async (params) => {
        const target = String(params.target ?? "");
        if (target === "document") {
          const id = String(params.documentId ?? "").trim();
          if (!id) return textResult("打开文档需要提供 documentId。", {}, true);
          await useAppStore.getState().openDocument(id);
          return textResult(`已打开文档 ${id}`);
        }
        const navigation: Navigation =
          target === "books"
            ? { type: "books" }
            : target === "memos"
              ? { type: "memos" }
              : target === "todos"
                ? { type: "todos" }
              : target === "databases"
                ? { type: "databases" }
                : target === "graph"
                  ? { type: "graph" }
                  : target === "wiki"
                    ? { type: "wiki" }
                    : target === "whiteboard"
                      ? { type: "whiteboard" }
                  : { type: "home" };
        const store = useAppStore.getState();
        if (!isNavigationAllowed(navigation, store.settings.disabledPlugins)) {
          return textResult(
            `目标页面 ${target} 所属插件当前已关闭，请先在设置 → 插件中启用。`,
            { target, code: "plugin_disabled" },
            true,
          );
        }
        store.setNavigation(navigation);
        return textResult(`已切换到 ${target}`);
      },
    ),
    createTool(
      "list_data_tables",
      "列出多维表格",
      "列出本地多维表格的名称、说明与记录数。",
      emptyObjectSchema,
      async () => {
        const tables = useAppStore.getState().dataTables.map((table) => ({
          id: table.id,
          name: table.name,
          description: table.description,
          columns: table.columns.map((column) => ({
            id: column.id,
            name: column.name,
            type: column.type,
          })),
          rowCount: table.rows.length,
          updatedAt: table.updatedAt,
        }));
        return textResult(JSON.stringify(tables, null, 2));
      },
    ),
    createTool(
      "get_data_table",
      "读取多维表格",
      "读取指定多维表格的字段定义与记录。可用 id 或表格名称定位。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID（可选）" },
          name: { type: "string", description: "数据表名称或名称关键词（可选）" },
          includeRows: {
            type: "boolean",
            description: "是否包含记录，默认 true",
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        const state = useAppStore.getState();
        const table = findDataTable(state, params);
        if (!table) {
          const available = state.dataTables
            .map((item) => `${item.name}（${item.id}）`)
            .join("、");
          return textResult(
            `没有找到目标数据表。${available ? `可用数据表：${available}` : "当前没有数据表。"}`,
            {},
            true,
          );
        }
        return textResult(
          JSON.stringify(
            dataTableSnapshot(table, params.includeRows !== false),
            null,
            2,
          ),
        );
      },
    ),
    createTool(
      "create_data_table",
      "创建多维表格",
      "创建一个新的多维表格，可同时定义字段与初始记录。记录用字段名或字段 ID 作为键；单选/多选列会自动补全选项。",
      {
        type: "object",
        properties: {
          name: { type: "string", description: "数据表名称" },
          description: { type: "string", description: "说明（可选）" },
          icon: { type: "string", description: "图标（可选）" },
          columns: {
            type: "array",
            description:
              "字段定义：{ name, type, options? }；type 可为 text/longText/number/select/multiSelect/date/checkbox/url。不传则使用默认字段。",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                type: { type: "string" },
                options: {
                  type: "array",
                  items: { type: "string" },
                },
                width: { type: "number" },
              },
              required: ["name"],
            },
          },
          rows: {
            type: "array",
            description: "初始记录，每项为以字段名/字段 ID 为键的对象",
            items: { type: "object" },
          },
        },
        required: ["name"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const name = String(params.name ?? "").trim();
        if (!name) return textResult("数据表名称不能为空。", {}, true);
        const columnsInput = normalizeDataColumns(params.columns);
        const columns = columnsInput.length
          ? columnsInput
          : defaultAgentDataColumns();
        const rows = normalizeTableRows(params.rows, columns, []);
        const created = await useAppStore.getState().createDataTable({
          name,
          description: String(params.description ?? "").trim(),
          icon: String(params.icon ?? "").trim() || "database",
          columns,
          rows,
        });
        if (!created) return textResult("创建数据表失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            ...dataTableSnapshot(created),
            message: `数据表「${created.name}」已创建。`,
          }),
        );
      },
    ),
    createTool(
      "update_data_table",
      "编辑多维表格结构",
      "修改数据表名称、说明、图标，或替换字段定义与记录。仅修改传入的字段，其余保持原样。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID" },
          name: { type: "string", description: "新名称（可选）" },
          description: { type: "string", description: "新说明（可选）" },
          icon: { type: "string", description: "新图标（可选）" },
          columns: {
            type: "array",
            description: "新的字段定义数组（可选，传则整体替换字段）",
            items: { type: "object" },
          },
          rows: {
            type: "array",
            description: "新的记录数组（可选，传则整体替换记录）",
            items: { type: "object" },
          },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const id = String(params.id ?? "").trim();
        const table = state.dataTables.find((item) => item.id === id);
        if (!table) return textResult("没有找到该数据表。", {}, true);
        const columnsChanged = Array.isArray(params.columns);
        const nextColumns = columnsChanged
          ? normalizeDataColumns(params.columns, table.columns)
          : table.columns;
        if (columnsChanged && !nextColumns.length) {
          return textResult("数据表至少需要保留一个字段。", {}, true);
        }
        const nextRows = Array.isArray(params.rows)
          ? normalizeTableRows(params.rows, nextColumns, [])
          : columnsChanged
            ? normalizeTableRows(
                table.rows.map((row) => ({ id: row.id, cells: row.cells })),
                nextColumns,
                table.rows,
              )
            : table.rows;
        const saved = await state.saveDataTable({
          id,
          ...(typeof params.name === "string" && params.name.trim()
            ? { name: params.name.trim() }
            : {}),
          ...(typeof params.description === "string"
            ? { description: params.description.trim() }
            : {}),
          ...(typeof params.icon === "string" && params.icon.trim()
            ? { icon: params.icon.trim() }
            : {}),
          ...(columnsChanged ? { columns: nextColumns } : {}),
          ...(Array.isArray(params.rows) || columnsChanged
            ? { rows: nextRows }
            : {}),
        });
        if (!saved) return textResult("保存数据表失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            ...dataTableSnapshot(saved),
            message: "数据表已更新。",
          }),
        );
      },
    ),
    createTool(
      "append_data_table_rows",
      "追加数据表记录",
      "向已有数据表追加一条或多条记录。记录字段按字段名或字段 ID 填写，未填字段使用默认值。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID" },
          rows: {
            type: "array",
            description: "要追加的记录对象数组",
            items: { type: "object" },
          },
        },
        required: ["id", "rows"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const table = findDataTable(state, params);
        if (!table) return textResult("没有找到该数据表。", {}, true);
        if (!Array.isArray(params.rows) || !params.rows.length) {
          return textResult("至少需要提供一条记录。", {}, true);
        }
        const appended = normalizeTableRows(params.rows, table.columns, []);
        const saved = await state.saveDataTable({
          id: table.id,
          rows: [...table.rows, ...appended],
        });
        if (!saved) return textResult("追加记录失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            tableId: table.id,
            appended: appended.length,
            rowIds: appended.map((row) => row.id),
            rowCount: saved.rows.length,
            message: `已追加 ${appended.length} 条记录。`,
          }),
        );
      },
    ),
    createTool(
      "update_data_table_row",
      "编辑数据表记录",
      "修改数据表中某条记录的单元格，只更新传入的字段。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID" },
          rowId: { type: "string", description: "记录 ID" },
          cells: {
            type: "object",
            description: "要更新的字段值，键为字段名或字段 ID",
          },
        },
        required: ["id", "rowId", "cells"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const table = findDataTable(state, params);
        if (!table) return textResult("没有找到该数据表。", {}, true);
        const rowId = String(params.rowId ?? "").trim();
        const row = table.rows.find((item) => item.id === rowId);
        if (!row) return textResult("没有找到该记录。", {}, true);
        const rawCells =
          params.cells &&
          typeof params.cells === "object" &&
          !Array.isArray(params.cells)
            ? params.cells
            : {};
        const cells = rowCellsFromInput(rawCells, table.columns, row.cells);
        const saved = await state.saveDataTable({
          id: table.id,
          rows: table.rows.map((item) =>
            item.id === rowId
              ? { ...item, cells, updatedAt: Date.now() }
              : item,
          ),
        });
        if (!saved) return textResult("更新记录失败。", {}, true);
        const savedRow = saved.rows.find((item) => item.id === rowId);
        return textResult(
          JSON.stringify({
            ok: true,
            tableId: table.id,
            row: savedRow,
            message: "记录已更新。",
          }),
        );
      },
    ),
    createTool(
      "delete_data_table_row",
      "删除数据表记录",
      "从数据表中删除指定记录。仅在用户明确要求删除该记录时使用。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID" },
          rowId: { type: "string", description: "记录 ID" },
        },
        required: ["id", "rowId"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const table = findDataTable(state, params);
        if (!table) return textResult("没有找到该数据表。", {}, true);
        const rowId = String(params.rowId ?? "").trim();
        if (!table.rows.some((item) => item.id === rowId)) {
          return textResult("没有找到该记录。", {}, true);
        }
        const saved = await state.saveDataTable({
          id: table.id,
          rows: table.rows.filter((item) => item.id !== rowId),
        });
        if (!saved) return textResult("删除记录失败。", {}, true);
        return textResult(
          JSON.stringify({
            ok: true,
            tableId: table.id,
            rowId,
            rowCount: saved.rows.length,
            message: "记录已删除。",
          }),
        );
      },
    ),
    createTool(
      "delete_data_table",
      "删除多维表格",
      "永久删除一个多维表格。仅在用户明确要求删除该数据表时使用。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "数据表 ID" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        await flushPendingEditors();
        const state = useAppStore.getState();
        const table = findDataTable(state, params);
        if (!table) return textResult("没有找到该数据表。", {}, true);
        await state.deleteDataTable(table.id);
        const exists = useAppStore
          .getState()
          .dataTables.some((item) => item.id === table.id);
        return exists
          ? textResult("删除数据表失败。", {}, true)
          : textResult(
              JSON.stringify({
                ok: true,
                id: table.id,
                name: table.name,
                message: "数据表已删除。",
              }),
            );
      },
    ),
    createTool(
      "list_skills",
      "查看 Agent Skills",
      "列出从 ~/.agent 目录发现的本地 Skills。",
      emptyObjectSchema,
      async () =>
        textResult(
          JSON.stringify(
            skills.map((skill) => ({
              name: skill.name,
              description: skill.description,
              path: skill.path,
            })),
            null,
            2,
          ),
        ),
    ),
    createTool(
      "read_skill",
      "读取 Skill 内容",
      "读取一个已发现 Skill 的完整说明并在后续任务中遵循它。",
      {
        type: "object",
        properties: {
          name: { type: "string", description: "Skill 名称或路径关键词" },
        },
        required: ["name"],
        additionalProperties: false,
      },
      async (params) => {
        const skill = findSkill(skills, String(params.name ?? ""));
        if (!skill) {
          return textResult(
            `没有找到匹配的 Skill。可用 Skills：${skills.map((item) => item.name).join("、") || "无"}`,
            {},
            true,
          );
        }
        return textResult(
          `# ${skill.name}\n\n路径：${skill.path}\n\n${skill.content}`,
        );
      },
    ),
    createTool(
      "get_agent_permissions",
      "查看文件权限",
      "查看当前 Agent 的文件访问范围与是否允许写入。默认只允许访问麻雀工作区且只读。",
      emptyObjectSchema,
      async () => {
        const settings = useAppStore.getState().settings;
        return textResult(
          JSON.stringify(
            {
              scope: settings.agentFileScope,
              scopeLabel:
                settings.agentFileScope === "system"
                  ? "系统目录（危险权限，用户已开启）"
                  : "麻雀工作区（默认）",
              access: settings.agentFileWrite ? "read-write" : "read-only",
              note:
                settings.agentFileScope === "workspace"
                  ? "只能访问麻雀应用数据目录下的 workspace 文件夹。"
                  : "已允许访问系统目录；写入仍需单独开启写权限。",
            },
            null,
            2,
          ),
        );
      },
    ),
    createTool(
      "list_agent_directory",
      "浏览本地目录",
      "列出 Agent 可访问范围内的目录内容。默认范围为麻雀工作区；只有用户开启危险系统目录权限后才可传入系统路径。",
      {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "目录路径（可选，默认麻雀工作区）",
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        try {
          const entries = await api.agentListDirectory(
            typeof params.path === "string" ? params.path : undefined,
          );
          return textResult(
            JSON.stringify(
              entries.slice(0, 200).map((entry) => ({
                name: entry.name,
                path: entry.path,
                isDir: entry.isDir,
                size: entry.size,
              })),
              null,
              2,
            ),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "read_agent_file",
      "读取本地文件",
      "读取当前权限范围内的文本文件，或获取图片/PDF 的元信息。系统目录访问必须由用户在设置中明确开启危险权限。",
      {
        type: "object",
        properties: {
          path: { type: "string", description: "文件路径" },
        },
        required: ["path"],
        additionalProperties: false,
      },
      async (params) => {
        try {
          const file = await api.agentReadFile(String(params.path ?? ""));
          if (file.encoding === "base64") {
            return textResult(
              JSON.stringify({
                path: file.path,
                name: file.name,
                mime: file.mime,
                size: file.size,
                encoding: "base64",
                note: "二进制文件请使用 import_agent_file 直接导入。",
              }),
            );
          }
          return textResult(
            JSON.stringify({
              path: file.path,
              name: file.name,
              mime: file.mime,
              size: file.size,
              content: truncateText(file.content, 40000),
            }),
          );
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "import_agent_file",
      "导入本地文件到文档",
      "把允许访问范围内的 Markdown、文本、JSON、代码文件导入为麻雀文档，或把图片插入当前文档。默认只能访问麻雀工作区，系统目录需危险权限。",
      {
        type: "object",
        properties: {
          path: { type: "string", description: "要导入的文件路径" },
          title: { type: "string", description: "新文档标题（可选）" },
        },
        required: ["path"],
        additionalProperties: false,
      },
      async (params) => {
        let file;
        try {
          file = await api.agentReadFile(String(params.path ?? ""));
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
        const titleFromName = file.name.replace(/\.[^.]+$/, "") || "导入文件";
        const title = String(params.title ?? "").trim() || titleFromName;
        if (file.encoding === "base64") {
          if (!file.mime.startsWith("image/")) {
            return textResult(
              `暂不支持把 ${file.mime} 直接导入编辑器，可改用文本文件或图片。`,
              {},
              true,
            );
          }
          const bridge = getActiveDocumentBridge();
          if (!bridge?.getSnapshot()) {
            return textResult(
              "当前没有打开的文档，请先使用 create_document 创建文档后再导入图片。",
              {},
              true,
            );
          }
          const result = bridge.insertBlock({
            type: "image",
            src: `data:${file.mime};base64,${file.content}`,
            alt: title,
          });
          return result.ok
            ? textResult(
                JSON.stringify({
                  imported: "image",
                  ...result,
                  ok: true,
                }),
              )
            : textResult(result.message, {}, true);
        }
        const markdown =
          file.mime === "text/markdown"
            ? file.content
            : `# ${title}\n\n${file.content}`;
        await flushPendingEditors();
        const created = await useAppStore.getState().createDocument({
          title,
          contentMarkdown: markdown,
          contentHtml: markdownToHtml(markdown),
          contentJson: "",
          contentText: markdownToPlainText(markdown),
          excerpt: makeExcerpt(markdownToPlainText(markdown)),
          wordCount: estimateWordCount(markdownToPlainText(markdown)),
        });
        if (!created) return textResult("创建文档失败。", {}, true);
        await waitForDocumentBridge(created.id);
        return textResult(
          JSON.stringify({
            ok: true,
            imported: "document",
            documentId: created.id,
            title: created.title,
          }),
        );
      },
    ),
    createTool(
      "list_todos",
      "列出待办",
      "列出本地待办清单，可按完成状态、优先级、# 标签和关键词筛选。",
      {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["all", "open", "done"],
            description: "all=全部，open=未完成，done=已完成",
          },
          priority: {
            type: "string",
            enum: ["none", "low", "medium", "high"],
          },
          tag: { type: "string", description: "按标签筛选，可省略 #" },
          query: { type: "string", description: "按标题关键词筛选" },
        },
        additionalProperties: false,
      },
      async (params) => {
        const items = await loadTodos();
        const status =
          params.status === "open" || params.status === "done"
            ? params.status
            : "all";
        const priority = ["none", "low", "medium", "high"].includes(
          String(params.priority ?? ""),
        )
          ? (String(params.priority) as TodoPriority)
          : null;
        const tag = String(params.tag ?? "").trim().replace(/^#+/, "");
        const query = String(params.query ?? "").trim().toLowerCase();
        const filtered = items
          .filter((item) => {
            if (status === "open" && item.done) return false;
            if (status === "done" && !item.done) return false;
            if (priority && item.priority !== priority) return false;
            if (tag && !item.tags.includes(tag)) return false;
            if (query && !item.title.toLowerCase().includes(query)) return false;
            return true;
          })
          .sort(
            (left, right) =>
              Number(left.done) - Number(right.done) ||
              right.updatedAt - left.updatedAt,
          )
          .slice(0, 150);
        return textResult(
          JSON.stringify({ count: filtered.length, todos: filtered }),
        );
      },
    ),
    createTool(
      "create_todo",
      "创建待办",
      "创建一条本地待办，可设置优先级、截止日期和 # 标签。",
      {
        type: "object",
        properties: {
          title: { type: "string", description: "待办内容" },
          priority: {
            type: "string",
            enum: ["none", "low", "medium", "high"],
          },
          dueDate: {
            type: "string",
            description: "截止日期，格式 YYYY-MM-DD，可留空",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "标签列表，不需要加 #",
          },
        },
        required: ["title"],
        additionalProperties: false,
      },
      async (params) => {
        try {
          const priority = ["none", "low", "medium", "high"].includes(
            String(params.priority ?? ""),
          )
            ? (String(params.priority) as TodoPriority)
            : "none";
          const item = await createTodo({
            title: String(params.title ?? ""),
            priority,
            dueDate: String(params.dueDate ?? "").trim(),
            tags: Array.isArray(params.tags)
              ? params.tags.map((tag: unknown) => String(tag))
              : [],
          });
          return textResult(JSON.stringify({ ok: true, todo: item }));
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "update_todo",
      "更新待办",
      "修改指定待办的标题、完成状态、优先级、截止日期或标签。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "待办 ID" },
          title: { type: "string" },
          done: { type: "boolean" },
          priority: {
            type: "string",
            enum: ["none", "low", "medium", "high"],
          },
          dueDate: { type: "string", description: "YYYY-MM-DD 或空字符串" },
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        const patch: Parameters<typeof updateTodo>[1] = {};
        if (Object.prototype.hasOwnProperty.call(params, "title")) {
          patch.title = String(params.title ?? "");
        }
        if (Object.prototype.hasOwnProperty.call(params, "done")) {
          patch.done = Boolean(params.done);
        }
        if (Object.prototype.hasOwnProperty.call(params, "priority")) {
          patch.priority = ["none", "low", "medium", "high"].includes(
            String(params.priority ?? ""),
          )
            ? (String(params.priority) as TodoPriority)
            : "none";
        }
        if (Object.prototype.hasOwnProperty.call(params, "dueDate")) {
          patch.dueDate = String(params.dueDate ?? "").trim();
        }
        if (Object.prototype.hasOwnProperty.call(params, "tags")) {
          patch.tags = Array.isArray(params.tags)
            ? params.tags.map((tag: unknown) => String(tag))
            : [];
        }
        try {
          const item = await updateTodo(String(params.id ?? ""), patch);
          if (!item) {
            return textResult(
              `未找到待办：${String(params.id ?? "")}`,
              { code: "todo_not_found" },
              true,
            );
          }
          return textResult(JSON.stringify({ ok: true, todo: item }));
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
    createTool(
      "delete_todo",
      "删除待办",
      "删除指定待办。",
      {
        type: "object",
        properties: {
          id: { type: "string", description: "待办 ID" },
        },
        required: ["id"],
        additionalProperties: false,
      },
      async (params) => {
        await deleteTodo(String(params.id ?? ""));
        return textResult(JSON.stringify({ ok: true, id: String(params.id ?? "") }));
      },
    ),
    createTool(
      "clear_completed_todos",
      "清理已完成待办",
      "删除所有已完成的待办，保留未完成项。",
      emptyObjectSchema,
      async () => {
        const removed = await clearCompletedTodos();
        return textResult(JSON.stringify({ ok: true, removed }));
      },
    ),
    createTool(
      "create_document_stickers",
      "添加文档贴纸",
      "在当前文档正文可见位置直接贴放自由贴纸，可带文字、表情和配色，之后用户可拖动、缩放和编辑；不会插入贴纸板。",
      {
        type: "object",
        properties: {
          stickers: {
            type: "array",
            description: "初始贴纸列表，可留空",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "贴纸文字" },
                emoji: {
                  type: "string",
                  description: "贴纸表情（兼容单表情参数）",
                },
                emojis: {
                  type: "array",
                  description: "固定在贴纸底部的表情列表，可多个，最多 8 个",
                  items: { type: "string" },
                },
                color: {
                  type: "string",
                  enum: [
                    "sun",
                    "rose",
                    "sky",
                    "mint",
                    "lilac",
                    "paper",
                    "coral",
                    "sage",
                    "cocoa",
                  ],
                },
                pattern: {
                  type: "string",
                  description: "贴纸图案花色",
                  enum: [
                    "classic",
                    "dotted",
                    "striped",
                    "checker",
                    "notebook",
                    "grid",
                    "tape",
                    "confetti",
                    "stars",
                    "hearts",
                    "stitched",
                    "waves",
                  ],
                },
              },
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
      async (params) => {
        const bridge = getActiveDocumentBridge();
        if (!bridge?.getSnapshot()) {
          return textResult(
            "当前没有打开的文档，请先打开或创建文档后再添加文档贴纸。",
            {},
            true,
          );
        }
        const colors = [
          "sun",
          "rose",
          "sky",
          "mint",
          "lilac",
          "paper",
          "coral",
          "sage",
          "cocoa",
        ] as const;
        const patterns = [
          "classic",
          "dotted",
          "striped",
          "checker",
          "notebook",
          "grid",
          "tape",
          "confetti",
          "stars",
          "hearts",
          "stitched",
          "waves",
        ] as const;
        const rawStickers = Array.isArray(params.stickers)
          ? params.stickers.slice(0, 24)
          : [];
        const stickers = rawStickers.map((raw: Record<string, unknown>) => {
          const hasEmojiConfig =
            Array.isArray(raw?.emojis) || typeof raw?.emoji === "string";
          const rawEmojis = Array.isArray(raw?.emojis)
            ? raw.emojis
            : typeof raw?.emoji === "string"
              ? [raw.emoji]
              : ["✨"];
          const emojis = Array.from(
            new Set(
              rawEmojis
                .map((item) =>
                  String(item ?? "")
                    .trim()
                    .slice(0, 24),
                )
                .filter(Boolean),
            ),
          ).slice(0, 8);
          return {
            text: String(raw?.text ?? "").slice(0, 300),
            emojis: hasEmojiConfig ? emojis : ["✨"],
            color: colors.includes(
              String(raw?.color ?? "") as (typeof colors)[number],
            )
              ? (String(raw.color) as (typeof colors)[number])
              : undefined,
            pattern: patterns.includes(
              String(raw?.pattern ?? "") as (typeof patterns)[number],
            )
              ? (String(raw.pattern) as (typeof patterns)[number])
              : undefined,
          };
        });
        const result = bridge.insertBlock({
          type: "stickers",
          stickers,
        });
        return result.ok
          ? textResult(
              JSON.stringify({
                ...result,
                ok: true,
                count: stickers.length,
              }),
            )
          : textResult(result.message, {}, true);
      },
    ),
    createTool(
      "write_agent_file",
      "写入本地文件",
      "把文本内容写入允许范围内的文件。默认只读；需要用户在 Agent 设置中显式开启写入权限，且写系统目录还需要危险范围权限。",
      {
        type: "object",
        properties: {
          path: { type: "string", description: "目标文件路径" },
          content: { type: "string", description: "文件内容" },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
      async (params) => {
        try {
          const path = await api.agentWriteFile(
            String(params.path ?? ""),
            String(params.content ?? ""),
          );
          return textResult(JSON.stringify({ ok: true, path }));
        } catch (error) {
          return textResult(
            error instanceof Error ? error.message : String(error),
            {},
            true,
          );
        }
      },
    ),
  ];
  return capabilities.filter((capability) => capabilityAllowed(capability.name));
}

export function listBuiltinCapabilities(
  skills: AgentSkill[] = [],
): BuiltinCapabilityDescriptor[] {
  return createBuiltinCapabilities(skills).map((capability) => ({
    name: capability.name,
    label: capability.label,
    description: capability.description,
    category: capability.category,
    inputSchema: capability.parameters,
  }));
}

export function createBuiltinAgentTools(
  skills: AgentSkill[] = [],
): AgentTool<any>[] {
  return createBuiltinCapabilities(skills).map((capability) => ({
    name: capability.name,
    label: capability.label,
    description: capability.description,
    parameters: capability.parameters,
    execute: async (_callId, params, signal) =>
      capability.execute(normalizeParams(params), signal),
  }));
}

export async function invokeBuiltinCapability(
  name: string,
  args: unknown,
  options: {
    skills?: AgentSkill[];
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {},
): Promise<AgentToolResult<any>> {
  const pluginId = pluginForAgentCapability(name);
  if (
    pluginId &&
    !isPluginEnabled(
      pluginId,
      useAppStore.getState().settings.disabledPlugins,
    )
  ) {
    return textResult(
      `能力 ${name} 所属的插件已关闭。请先在设置 → 插件中启用后重试。`,
      { capability: name, code: "plugin_disabled" },
      true,
    );
  }
  const capability = createBuiltinCapabilities(options.skills ?? []).find(
    (item) => item.name === name,
  );
  if (!capability) {
    return textResult(
      `未找到麻雀能力：${name}。请先列出可用能力。`,
      { capability: name, code: "capability_not_found" },
      true,
    );
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let signal = options.signal;
  if (!signal && options.timeoutMs && options.timeoutMs > 0) {
    const controller = new AbortController();
    signal = controller.signal;
    timeout = setTimeout(() => controller.abort(), options.timeoutMs);
  }
  try {
    return await capability.execute(normalizeParams(args), signal);
  } catch (error) {
    if (signal?.aborted) {
      return textResult(
        `能力 ${name} 执行超时或已取消。`,
        { capability: name, code: "capability_aborted" },
        true,
      );
    }
    return textResult(
      error instanceof Error ? error.message : String(error),
      { capability: name, code: "capability_failed" },
      true,
    );
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
