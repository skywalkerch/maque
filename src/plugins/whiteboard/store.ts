import { create } from "zustand";
import { api } from "../../lib/api";
import { uid } from "../../lib/utils";

export const WHITEBOARD_PLUGIN_ID = "whiteboard";
const STORAGE_KEY = "boards";

export interface WhiteboardRecord {
  id: string;
  title: string;
  scene: string;
  svg: string;
  createdAt: number;
  updatedAt: number;
}

export interface WhiteboardNodeSpec {
  id?: string;
  label: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  type?: "rectangle" | "ellipse" | "diamond";
  color?: string;
  background?: string;
}

export interface WhiteboardEdgeSpec {
  from: string;
  to: string;
  label?: string;
  color?: string;
  style?: "solid" | "dashed" | "dotted";
  arrowStart?: boolean;
  arrowEnd?: boolean;
}

export interface WhiteboardSceneSpec {
  nodes?: WhiteboardNodeSpec[];
  edges?: WhiteboardEdgeSpec[];
  elements?: unknown[];
}

interface WhiteboardState {
  boards: WhiteboardRecord[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
  load: (force?: boolean) => Promise<WhiteboardRecord[]>;
  create: (input?: {
    title?: string;
    scene?: string;
    svg?: string;
  }) => Promise<WhiteboardRecord>;
  update: (
    id: string,
    patch: Partial<Pick<WhiteboardRecord, "title" | "scene" | "svg">>,
  ) => Promise<WhiteboardRecord | null>;
  remove: (id: string) => Promise<boolean>;
}

const EMPTY_SCENE = JSON.stringify({
  type: "excalidraw",
  version: 2,
  source: "maque",
  elements: [],
  appState: {},
  files: {},
});

function normalizeBoard(raw: unknown): WhiteboardRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Partial<WhiteboardRecord>;
  const id = String(record.id ?? "").trim();
  if (!id) return null;
  const now = Date.now();
  return {
    id,
    title: String(record.title ?? "").trim().slice(0, 160) || "未命名画板",
    scene:
      typeof record.scene === "string" && record.scene.trim()
        ? record.scene
        : EMPTY_SCENE,
    svg: typeof record.svg === "string" ? record.svg : "",
    createdAt: Number(record.createdAt) || now,
    updatedAt: Number(record.updatedAt) || now,
  };
}

function normalizeBoards(value: unknown): WhiteboardRecord[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const boards: WhiteboardRecord[] = [];
  for (const raw of value) {
    const board = normalizeBoard(raw);
    if (!board || seen.has(board.id)) continue;
    seen.add(board.id);
    boards.push(board);
  }
  return boards.sort((left, right) => right.updatedAt - left.updatedAt);
}

let loadPromise: Promise<WhiteboardRecord[]> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function persistBoards(boards: WhiteboardRecord[]) {
  const serialized = JSON.stringify(boards);
  writeChain = writeChain
    .catch(() => undefined)
    .then(() => api.setPluginData(WHITEBOARD_PLUGIN_ID, STORAGE_KEY, serialized));
  return writeChain;
}

export const useWhiteboardStore = create<WhiteboardState>((set, get) => ({
  boards: [],
  loaded: false,
  loading: false,
  error: null,

  load: async (force = false) => {
    if (get().loaded && !force) return get().boards;
    if (loadPromise) return loadPromise;
    set({ loading: true, error: null });
    loadPromise = api
      .getPluginData(WHITEBOARD_PLUGIN_ID, STORAGE_KEY)
      .then((raw) => {
        let parsed: unknown = [];
        if (raw) {
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = [];
          }
        }
        const boards = normalizeBoards(parsed);
        set({ boards, loaded: true, loading: false, error: null });
        return boards;
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        set({ loading: false, error: message });
        return get().boards;
      })
      .finally(() => {
        loadPromise = null;
      });
    return loadPromise;
  },

  create: async (input = {}) => {
    if (!get().loaded) await get().load();
    const now = Date.now();
    const board: WhiteboardRecord = {
      id: `wb-${uid()}`,
      title: String(input.title ?? "").trim().slice(0, 160) || "未命名画板",
      scene: input.scene?.trim() || EMPTY_SCENE,
      svg: input.svg ?? "",
      createdAt: now,
      updatedAt: now,
    };
    const boards = [board, ...get().boards];
    set({ boards, loaded: true, error: null });
    await persistBoards(boards);
    return board;
  },

  update: async (id, patch) => {
    if (!get().loaded) await get().load();
    const existing = get().boards.find((board) => board.id === id);
    if (!existing) return null;
    const next: WhiteboardRecord = {
      ...existing,
      ...(patch.title !== undefined
        ? {
            title:
              String(patch.title).trim().slice(0, 160) || existing.title,
          }
        : {}),
      ...(patch.scene !== undefined ? { scene: patch.scene } : {}),
      ...(patch.svg !== undefined ? { svg: patch.svg } : {}),
      updatedAt: Date.now(),
    };
    const boards = [next, ...get().boards.filter((board) => board.id !== id)];
    set({ boards, loaded: true, error: null });
    await persistBoards(boards);
    return next;
  },

  remove: async (id) => {
    if (!get().loaded) await get().load();
    const boards = get().boards.filter((board) => board.id !== id);
    if (boards.length === get().boards.length) return false;
    set({ boards, loaded: true, error: null });
    await persistBoards(boards);
    return true;
  },
}));

export async function buildWhiteboardScene(
  spec: WhiteboardSceneSpec,
): Promise<{ scene: string; svg: string; elementCount: number }> {
  const { convertToExcalidrawElements } = await import(
    "@excalidraw/excalidraw"
  );
  const nodes = Array.isArray(spec.nodes) ? spec.nodes : [];
  const edges = Array.isArray(spec.edges) ? spec.edges : [];
  const skeletons: Array<Record<string, unknown>> = [];
  const idMap = new Map<string, string>();
  const layoutMap = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();

  nodes.forEach((node, index) => {
    const inputId = String(node.id ?? "").trim() || `node-${index + 1}`;
    const id = `wb-${inputId}`;
    idMap.set(inputId, id);
    const column = index % 3;
    const row = Math.floor(index / 3);
    const type =
      node.type === "ellipse" || node.type === "diamond"
        ? node.type
        : "rectangle";
    const x = Number.isFinite(node.x) ? Number(node.x) : 80 + column * 260;
    const y = Number.isFinite(node.y) ? Number(node.y) : 80 + row * 170;
    const width = Number.isFinite(node.width) ? Number(node.width) : 170;
    const height = Number.isFinite(node.height) ? Number(node.height) : 78;
    layoutMap.set(inputId, { x, y, width, height });
    skeletons.push({
      type,
      id,
      x,
      y,
      width,
      height,
      strokeColor: node.color || "#1f2937",
      backgroundColor: node.background || "#ffffff",
      fillStyle: "solid",
      roundness: type === "rectangle" ? { type: 3 } : null,
      label: {
        text: String(node.label ?? "").slice(0, 400) || "节点",
        fontSize: 16,
        textAlign: "center",
        verticalAlign: "middle",
      },
    });
  });

  edges.forEach((edge) => {
    const fromKey = String(edge.from ?? "").trim();
    const toKey = String(edge.to ?? "").trim();
    const fromId = idMap.get(fromKey);
    const toId = idMap.get(toKey);
    const fromLayout = layoutMap.get(fromKey);
    const toLayout = layoutMap.get(toKey);
    if (!fromId || !toId || !fromLayout || !toLayout) return;
    const fromCenterX = fromLayout.x + fromLayout.width / 2;
    const fromCenterY = fromLayout.y + fromLayout.height / 2;
    const toCenterX = toLayout.x + toLayout.width / 2;
    const toCenterY = toLayout.y + toLayout.height / 2;
    const dx = toCenterX - fromCenterX;
    const dy = toCenterY - fromCenterY;
    let startX = fromCenterX;
    let startY = fromCenterY;
    let endX = toCenterX;
    let endY = toCenterY;
    if (Math.abs(dx) >= Math.abs(dy)) {
      startX = dx >= 0 ? fromLayout.x + fromLayout.width : fromLayout.x;
      endX = dx >= 0 ? toLayout.x : toLayout.x + toLayout.width;
    } else {
      startY = dy >= 0 ? fromLayout.y + fromLayout.height : fromLayout.y;
      endY = dy >= 0 ? toLayout.y : toLayout.y + toLayout.height;
    }
    const pointsDx = endX - startX;
    const pointsDy = endY - startY;
    const strokeStyle =
      edge.style === "dashed"
        ? "dashed"
        : edge.style === "dotted"
          ? "dotted"
          : "solid";
    skeletons.push({
      type: "arrow",
      x: startX,
      y: startY,
      width: Math.abs(pointsDx),
      height: Math.abs(pointsDy),
      points: [
        [0, 0],
        [pointsDx, pointsDy],
      ],
      start: { id: fromId },
      end: { id: toId },
      strokeColor: edge.color || "#4b5563",
      strokeStyle,
      strokeWidth: 2,
      startArrowhead: edge.arrowStart ? "arrow" : null,
      endArrowhead: edge.arrowEnd === false ? null : "arrow",
      ...(edge.label
        ? {
            label: {
              text: String(edge.label).slice(0, 200),
              fontSize: 13,
              textAlign: "center",
            },
          }
        : {}),
    });
  });

  if (Array.isArray(spec.elements)) {
    for (const element of spec.elements) {
      if (element && typeof element === "object") {
        skeletons.push(element as Record<string, unknown>);
      }
    }
  }

  const elements = convertToExcalidrawElements(
    skeletons as never[],
    { regenerateIds: false },
  );
  const scene = JSON.stringify({
    type: "excalidraw",
    version: 2,
    source: "maque",
    elements,
    appState: { viewBackgroundColor: "#ffffff", gridSize: null },
    files: {},
  });
  let svg = "";
  try {
    const { exportToSvg } = await import("@excalidraw/excalidraw");
    const svgElement = await exportToSvg({
      elements: elements.filter((element) => !element.isDeleted),
      appState: {
        viewBackgroundColor: "#ffffff",
        exportBackground: true,
      },
      files: {},
      exportPadding: 18,
      skipInliningFonts: true,
    });
    svg = new XMLSerializer().serializeToString(svgElement);
  } catch {
    svg = "";
  }
  return {
    scene,
    svg,
    elementCount: elements.filter((element) => !element.isDeleted).length,
  };
}

export function countSceneElements(scene: string) {
  try {
    const parsed = JSON.parse(scene) as { elements?: unknown[] };
    if (!Array.isArray(parsed.elements)) return 0;
    return parsed.elements.filter(
      (element) =>
        element &&
        typeof element === "object" &&
        !(element as { isDeleted?: boolean }).isDeleted,
    ).length;
  } catch {
    return 0;
  }
}
