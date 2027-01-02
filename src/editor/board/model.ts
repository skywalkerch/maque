import { uid } from "../../lib/utils";
import type { DrawingKind } from "../bridge";

export type BoardShapeKind =
  | "rect"
  | "roundRect"
  | "ellipse"
  | "diamond"
  | "parallelogram"
  | "hexagon"
  | "cylinder"
  | "document"
  | "sticky";

export const BOARD_SHAPE_KINDS: readonly BoardShapeKind[] = [
  "rect",
  "roundRect",
  "ellipse",
  "diamond",
  "parallelogram",
  "hexagon",
  "cylinder",
  "document",
  "sticky",
];

export type BoardTool = "select" | "hand" | "pen" | BoardShapeKind | "text" | "arrow";

export interface Point {
  x: number;
  y: number;
  pressure?: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ConnectionPort = "top" | "right" | "bottom" | "left";

export interface ArrowBinding {
  elementId: string;
  port: ConnectionPort;
}

interface BaseElement {
  id: string;
}

export interface FreehandElement extends BaseElement {
  type: "freehand";
  points: Point[];
  color: string;
  width: number;
}

export interface ShapeElement extends BaseElement {
  type: "shape";
  shape: BoardShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export interface TextElement extends BaseElement {
  type: "text";
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
  fontSize: number;
}

export interface ArrowElement extends BaseElement {
  type: "arrow";
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: string;
  width: number;
  text: string;
  labelT: number;
  bend?: number;
  startMarker?: ArrowMarker;
  endMarker?: ArrowMarker;
  lineStyle?: ArrowLineStyle;
  startBinding?: ArrowBinding;
  endBinding?: ArrowBinding;
}

export type ArrowMarker = "none" | "triangle" | "open" | "circle" | "diamond";
export type ArrowLineStyle = "solid" | "dashed" | "dotted";

export const ARROW_MARKERS: readonly ArrowMarker[] = [
  "none",
  "triangle",
  "open",
  "circle",
  "diamond",
];
export const ARROW_LINE_STYLES: readonly ArrowLineStyle[] = [
  "solid",
  "dashed",
  "dotted",
];

export type BoardElement =
  | FreehandElement
  | ShapeElement
  | TextElement
  | ArrowElement;

export type MindmapPaletteId = "fresh" | "ocean" | "berry" | "sunset";

export interface MindmapNode {
  id: string;
  parentId: string | null;
  text: string;
}

export interface MindmapData {
  rootId: string;
  palette: MindmapPaletteId;
  nodes: MindmapNode[];
}

export interface BoardScene {
  version: 1;
  kind: DrawingKind;
  elements: BoardElement[];
  mindmap: MindmapData;
}

export interface MindmapPalette {
  label: string;
  branches: string[];
  root: string;
  rootText: string;
  line: string;
}

export const MINDMAP_PALETTES: Record<MindmapPaletteId, MindmapPalette> = {
  fresh: {
    label: "默认",
    branches: ["#8b5cf6", "#3b82f6", "#14b8a6", "#f59e0b", "#ec4899", "#06b6d4"],
    root: "#f1f3f5",
    rootText: "#30343b",
    line: "#cbd5e1",
  },
  ocean: {
    label: "海蓝",
    branches: ["#2563eb", "#0ea5e9", "#0d9488", "#4f46e5", "#0284c7", "#6366f1"],
    root: "#eff6ff",
    rootText: "#1e3a5f",
    line: "#bfdbfe",
  },
  berry: {
    label: "紫藤",
    branches: ["#7c3aed", "#c026d3", "#6366f1", "#db2777", "#8b5cf6", "#a855f7"],
    root: "#f5f3ff",
    rootText: "#3b2a5f",
    line: "#ddd6fe",
  },
  sunset: {
    label: "暖橙",
    branches: ["#ea580c", "#e11d48", "#d97706", "#db2777", "#ca8a04", "#f97316"],
    root: "#fff7ed",
    rootText: "#5a3b20",
    line: "#fed7aa",
  },
};

export const BOARD_STROKE_COLORS = [
  "#30343b",
  "#3b82f6",
  "#8b5cf6",
  "#14b8a6",
  "#ef4444",
  "#f59e0b",
  "#ec4899",
];

export const BOARD_FILL_COLORS = [
  "transparent",
  "rgba(0, 168, 112, 0.13)",
  "rgba(43, 138, 239, 0.13)",
  "rgba(142, 78, 198, 0.13)",
  "rgba(245, 158, 11, 0.17)",
  "rgba(233, 61, 130, 0.13)",
];

export const STICKY_COLORS = [
  "#fff2b8",
  "#d9f7e4",
  "#dcecff",
  "#f0e1ff",
  "#ffe0d6",
];

export function cloneScene(scene: BoardScene): BoardScene {
  return JSON.parse(JSON.stringify(scene)) as BoardScene;
}

export function createMindmapData(): MindmapData {
  const rootId = uid();
  return {
    rootId,
    palette: "fresh",
    nodes: [{ id: rootId, parentId: null, text: "中心主题" }],
  };
}

export function createDefaultScene(kind: DrawingKind): BoardScene {
  return {
    version: 1,
    kind,
    elements: [],
    mindmap: createMindmapData(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function normalizePoint(value: unknown): Point | null {
  if (!isRecord(value)) return null;
  const x = Number(value.x);
  const y = Number(value.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const pressure = Number(value.pressure);
  return {
    x,
    y,
    pressure: Number.isFinite(pressure) ? pressure : 0.5,
  };
}

const CONNECTION_PORTS: readonly ConnectionPort[] = [
  "top",
  "right",
  "bottom",
  "left",
];

export function isConnectionPort(value: unknown): value is ConnectionPort {
  return (
    typeof value === "string" &&
    (CONNECTION_PORTS as readonly string[]).includes(value)
  );
}

function normalizeBinding(value: unknown): ArrowBinding | undefined {
  if (
    !isRecord(value) ||
    typeof value.elementId !== "string" ||
    !value.elementId
  ) {
    return undefined;
  }
  if (!isConnectionPort(value.port)) return undefined;
  return { elementId: value.elementId, port: value.port };
}

function normalizeElement(value: unknown): BoardElement | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  if (value.type === "freehand") {
    const points = Array.isArray(value.points)
      ? value.points.map(normalizePoint).filter((point): point is Point => Boolean(point))
      : [];
    if (!points.length) return null;
    return {
      id: value.id,
      type: "freehand",
      points,
      color: String(value.color || "#26312d"),
      width: Math.max(1, Number(value.width) || 3),
    };
  }
  if (value.type === "shape") {
    const shape = BOARD_SHAPE_KINDS.includes(value.shape as BoardShapeKind)
      ? (value.shape as BoardShapeKind)
      : "rect";
    return {
      id: value.id,
      type: "shape",
      shape,
      x: Number(value.x) || 0,
      y: Number(value.y) || 0,
      width: Math.max(32, Number(value.width) || 160),
      height: Math.max(32, Number(value.height) || 96),
      text: String(value.text ?? ""),
      fill: String(value.fill || "transparent"),
      stroke: String(value.stroke || "#26312d"),
      strokeWidth: Math.max(1, Number(value.strokeWidth) || 2.5),
    };
  }
  if (value.type === "text") {
    return {
      id: value.id,
      type: "text",
      x: Number(value.x) || 0,
      y: Number(value.y) || 0,
      width: Math.max(60, Number(value.width) || 220),
      height: Math.max(28, Number(value.height) || 48),
      text: String(value.text ?? ""),
      color: String(value.color || "#26312d"),
      fontSize: Math.max(12, Number(value.fontSize) || 18),
    };
  }
  if (value.type === "arrow") {
    const startBinding = normalizeBinding(value.startBinding);
    const endBinding = normalizeBinding(value.endBinding);
    const rawLabelT = Number(value.labelT);
    const rawBend = Number(value.bend);
    const bend = Number.isFinite(rawBend)
      ? Math.max(-4000, Math.min(4000, rawBend))
      : 0;
    const startMarker: ArrowMarker =
      typeof value.startMarker === "string" &&
      (ARROW_MARKERS as readonly string[]).includes(value.startMarker)
        ? (value.startMarker as ArrowMarker)
        : "none";
    const endMarker: ArrowMarker =
      typeof value.endMarker === "string" &&
      (ARROW_MARKERS as readonly string[]).includes(value.endMarker)
        ? (value.endMarker as ArrowMarker)
        : "triangle";
    const lineStyle: ArrowLineStyle =
      typeof value.lineStyle === "string" &&
      (ARROW_LINE_STYLES as readonly string[]).includes(value.lineStyle)
        ? (value.lineStyle as ArrowLineStyle)
        : "solid";
    return {
      id: value.id,
      type: "arrow",
      startX: Number(value.startX) || 0,
      startY: Number(value.startY) || 0,
      endX: Number(value.endX) || 0,
      endY: Number(value.endY) || 0,
      color: String(value.color || "#26312d"),
      width: Math.max(1, Number(value.width) || 2.5),
      text: String(value.text ?? ""),
      labelT: Number.isFinite(rawLabelT)
        ? Math.min(0.96, Math.max(0.04, rawLabelT))
        : 0.5,
      ...(Math.abs(bend) > 0.001 ? { bend } : {}),
      ...(startMarker !== "none" ? { startMarker } : {}),
      ...(endMarker !== "triangle" ? { endMarker } : {}),
      ...(lineStyle !== "solid" ? { lineStyle } : {}),
      ...(startBinding ? { startBinding } : {}),
      ...(endBinding ? { endBinding } : {}),
    };
  }
  return null;
}

function normalizeMindmap(
  value: unknown,
  fallbackText = "中心主题",
): MindmapData {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !value.nodes.length) {
    const fallback = createMindmapData();
    fallback.nodes[0].text = fallbackText;
    return fallback;
  }
  const nodes = value.nodes
    .filter((node): node is Record<string, unknown> => isRecord(node))
    .map((node) => ({
      id: typeof node.id === "string" && node.id ? node.id : uid(),
      parentId: typeof node.parentId === "string" ? node.parentId : null,
      text: String(node.text ?? "未命名主题"),
    }));
  if (!nodes.length) {
    const fallback = createMindmapData();
    fallback.nodes[0].text = fallbackText;
    return fallback;
  }
  const root =
    nodes.find(
      (node) =>
        typeof value.rootId === "string" && node.id === value.rootId,
    ) ?? nodes.find((node) => !node.parentId) ?? nodes[0];
  root.parentId = null;
  const validIds = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    if (node.id !== root.id && (!node.parentId || !validIds.has(node.parentId))) {
      node.parentId = root.id;
    }
  }
  const palette = String(value.palette);
  return {
    rootId: root.id,
    palette:
      palette in MINDMAP_PALETTES
        ? (palette as MindmapPaletteId)
        : "fresh",
    nodes,
  };
}

function migrateLegacyDrawingScene(value: Record<string, unknown>): BoardScene {
  const scene = createDefaultScene("board");
  if (!Array.isArray(value.elements)) return scene;
  for (const raw of value.elements) {
    if (!isRecord(raw) || raw.isDeleted === true || typeof raw.id !== "string") {
      continue;
    }
    const type = String(raw.type ?? "");
    const stroke = String(raw.strokeColor || "#26312d");
    const fill =
      raw.backgroundColor && raw.backgroundColor !== "transparent"
        ? String(raw.backgroundColor)
        : "transparent";
    if (type === "rectangle" || type === "ellipse" || type === "diamond") {
      scene.elements.push({
        id: raw.id,
        type: "shape",
        shape: type === "rectangle" ? "rect" : type,
        x: Number(raw.x) || 0,
        y: Number(raw.y) || 0,
        width: Math.max(32, Number(raw.width) || 160),
        height: Math.max(32, Number(raw.height) || 90),
        text: String(raw.text ?? ""),
        fill,
        stroke,
        strokeWidth: Math.max(1, Number(raw.strokeWidth) || 2.5),
      });
      continue;
    }
    if (type === "text") {
      const fontSize = Math.max(14, Number(raw.fontSize) || 20);
      const text = String(raw.text ?? "");
      scene.elements.push({
        id: raw.id,
        type: "text",
        x: Number(raw.x) || 0,
        y: Number(raw.y) || 0,
        width: Math.max(120, Number(raw.width) || text.length * fontSize + 24),
        height: Math.max(fontSize + 16, Number(raw.height) || fontSize * 1.5),
        text,
        color: stroke,
        fontSize,
      });
      continue;
    }
    if (type === "arrow" || type === "line") {
      const points = Array.isArray(raw.points)
        ? raw.points
            .filter((point): point is number[] => Array.isArray(point))
            .map(([x, y]) => [Number(x) || 0, Number(y) || 0])
        : [[0, 0], [Number(raw.width) || 120, Number(raw.height) || 0]];
      if (points.length >= 2) {
        const originX = Number(raw.x) || 0;
        const originY = Number(raw.y) || 0;
        scene.elements.push({
          id: raw.id,
          type: "arrow",
          startX: originX + points[0][0],
          startY: originY + points[0][1],
          endX: originX + points[points.length - 1][0],
          endY: originY + points[points.length - 1][1],
          color: stroke,
          width: Math.max(1.5, Number(raw.strokeWidth) || 2.5),
          text: "",
          labelT: 0.5,
        });
      }
      continue;
    }
    if (type === "freedraw") {
      const originX = Number(raw.x) || 0;
      const originY = Number(raw.y) || 0;
      const rawPoints = Array.isArray(raw.points) ? raw.points : [];
      const points = rawPoints
        .filter((point): point is number[] => Array.isArray(point))
        .map(([x, y, pressure]) => ({
          x: originX + (Number(x) || 0),
          y: originY + (Number(y) || 0),
          pressure:
            Number.isFinite(Number(pressure)) && Number(pressure) > 0
              ? Math.min(1, Number(pressure))
              : 0.5,
        }));
      if (points.length) {
        scene.elements.push({
          id: raw.id,
          type: "freehand",
          points,
          color: stroke,
          width: Math.max(2, (Number(raw.strokeWidth) || 2) * 1.8),
        });
      }
    }
  }
  return scene;
}

export function parseBoardScene(
  raw: string,
  kind: DrawingKind,
  title: string,
): BoardScene {
  if (!raw.trim()) {
    const scene = createDefaultScene(kind);
    if (kind === "mindmap") scene.mindmap.nodes[0].text = title || "中心主题";
    return scene;
  }
  try {
    const data = JSON.parse(raw) as unknown;
    if (!isRecord(data)) return createDefaultScene(kind);
    if (data.version === 1) {
      const parsedElements = Array.isArray(data.elements)
        ? data.elements
            .map(normalizeElement)
            .filter((element): element is BoardElement => Boolean(element))
        : [];
      const elements = reconcileArrowBindings(parsedElements);
      return {
        version: 1,
        kind: data.kind === "mindmap" ? "mindmap" : kind,
        elements,
        mindmap: normalizeMindmap(
          data.mindmap,
          kind === "mindmap" ? title || "中心主题" : "中心主题",
        ),
      };
    }
    if (Array.isArray(data.elements)) {
      return migrateLegacyDrawingScene(data);
    }
  } catch {
    // Fall back to a fresh scene for older or invalid payloads.
  }
  return createDefaultScene(kind);
}

export function getElementBounds(element: BoardElement): Bounds {
  if (element.type === "freehand") {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const point of element.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    const pad = Math.max(4, element.width);
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(1, maxX - minX + pad * 2),
      height: Math.max(1, maxY - minY + pad * 2),
    };
  }
  if (element.type === "arrow") {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let index = 0; index <= 16; index += 1) {
      const point = getArrowPointAt(element, index / 16);
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    const pad = Math.max(10, element.width * 4);
    return {
      x: minX - pad,
      y: minY - pad,
      width: Math.max(1, maxX - minX) + pad * 2,
      height: Math.max(1, maxY - minY) + pad * 2,
    };
  }
  return {
    x: element.x,
    y: element.y,
    width: element.width,
    height: element.height,
  };
}

export function getConnectionPorts(
  element: BoardElement,
): Array<{ port: ConnectionPort; point: Point }> {
  if (element.type === "arrow") return [];
  const bounds = getElementBounds(element);
  const left = bounds.x;
  const right = bounds.x + bounds.width;
  const top = bounds.y;
  const bottom = bounds.y + bounds.height;
  const centerX = left + bounds.width / 2;
  const centerY = top + bounds.height / 2;
  return [
    { port: "top", point: { x: centerX, y: top } },
    { port: "right", point: { x: right, y: centerY } },
    { port: "bottom", point: { x: centerX, y: bottom } },
    { port: "left", point: { x: left, y: centerY } },
  ];
}

export function getConnectionPortPoint(
  element: BoardElement,
  port: ConnectionPort,
): Point | null {
  return (
    getConnectionPorts(element).find((item) => item.port === port)?.point ?? null
  );
}

export function reconcileArrowBindings(
  elements: BoardElement[],
): BoardElement[] {
  const targets = new Map<string, BoardElement>();
  for (const element of elements) {
    if (element.type !== "arrow") targets.set(element.id, element);
  }

  let changed = false;
  const nextElements = elements.map((element) => {
    if (element.type !== "arrow") return element;

    const startTarget = element.startBinding
      ? targets.get(element.startBinding.elementId)
      : undefined;
    const endTarget = element.endBinding
      ? targets.get(element.endBinding.elementId)
      : undefined;
    const startBinding = startTarget ? element.startBinding : undefined;
    const endBinding = endTarget ? element.endBinding : undefined;

    let startX = element.startX;
    let startY = element.startY;
    let endX = element.endX;
    let endY = element.endY;
    let arrowChanged =
      startBinding !== element.startBinding ||
      endBinding !== element.endBinding;

    if (startBinding && startTarget) {
      const point = getConnectionPortPoint(startTarget, startBinding.port);
      if (point && (point.x !== startX || point.y !== startY)) {
        startX = point.x;
        startY = point.y;
        arrowChanged = true;
      }
    }
    if (endBinding && endTarget) {
      const point = getConnectionPortPoint(endTarget, endBinding.port);
      if (point && (point.x !== endX || point.y !== endY)) {
        endX = point.x;
        endY = point.y;
        arrowChanged = true;
      }
    }

    if (!arrowChanged) return element;
    changed = true;
    return {
      ...element,
      startX,
      startY,
      endX,
      endY,
      startBinding,
      endBinding,
    };
  });

  return changed ? nextElements : elements;
}

export function translateElement(
  element: BoardElement,
  dx: number,
  dy: number,
): BoardElement {
  if (element.type === "freehand") {
    return {
      ...element,
      points: element.points.map((point) => ({
        ...point,
        x: point.x + dx,
        y: point.y + dy,
      })),
    };
  }
  if (element.type === "arrow") {
    return {
      id: element.id,
      type: "arrow",
      startX: element.startX + dx,
      startY: element.startY + dy,
      endX: element.endX + dx,
      endY: element.endY + dy,
      color: element.color,
      width: element.width,
      text: element.text,
      labelT: element.labelT,
      ...(element.bend !== undefined ? { bend: element.bend } : {}),
      ...(element.startMarker !== undefined
        ? { startMarker: element.startMarker }
        : {}),
      ...(element.endMarker !== undefined
        ? { endMarker: element.endMarker }
        : {}),
      ...(element.lineStyle !== undefined
        ? { lineStyle: element.lineStyle }
        : {}),
    };
  }
  return { ...element, x: element.x + dx, y: element.y + dy };
}

export interface ArrowCurve {
  start: Point;
  control: Point;
  end: Point;
  normal: Point;
  bend: number;
}

export function getArrowCurve(element: ArrowElement): ArrowCurve {
  const dx = element.endX - element.startX;
  const dy = element.endY - element.startY;
  const length = Math.hypot(dx, dy);
  const midX = (element.startX + element.endX) / 2;
  const midY = (element.startY + element.endY) / 2;
  const bend = element.bend ?? 0;
  const nx = length > 0.001 ? -dy / length : 0;
  const ny = length > 0.001 ? dx / length : 0;
  return {
    start: { x: element.startX, y: element.startY },
    control: {
      x: midX + nx * bend * 2,
      y: midY + ny * bend * 2,
    },
    end: { x: element.endX, y: element.endY },
    normal: { x: nx, y: ny },
    bend,
  };
}

export function getArrowPointAt(element: ArrowElement, t: number): Point {
  const curve = getArrowCurve(element);
  const clamped = Math.min(1, Math.max(0, t));
  const inverse = 1 - clamped;
  return {
    x:
      inverse * inverse * curve.start.x +
      2 * inverse * clamped * curve.control.x +
      clamped * clamped * curve.end.x,
    y:
      inverse * inverse * curve.start.y +
      2 * inverse * clamped * curve.control.y +
      clamped * clamped * curve.end.y,
  };
}

export function findNearestPointOnArrow(
  element: ArrowElement,
  point: Point,
): { t: number; point: Point } {
  const steps = 32;
  let bestT = 0.5;
  let bestDistance = Infinity;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const sample = getArrowPointAt(element, t);
    const distance = Math.hypot(sample.x - point.x, sample.y - point.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestT = t;
    }
  }
  const span = 1 / steps;
  for (let round = 0; round < 2; round += 1) {
    const step = span / (round === 0 ? 4 : 16);
    for (let offset = -2; offset <= 2; offset += 1) {
      const candidate = Math.min(1, Math.max(0, bestT + offset * step));
      const sample = getArrowPointAt(element, candidate);
      const distance = Math.hypot(sample.x - point.x, sample.y - point.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestT = candidate;
      }
    }
  }
  return { t: bestT, point: getArrowPointAt(element, bestT) };
}

export function getArrowBendHandleInfo(
  element: ArrowElement,
): { t: number; point: Point } {
  const labelBounds = getArrowLabelBounds(element);
  const candidates = [
    0.5, 0.4, 0.6, 0.32, 0.68, 0.24, 0.76, 0.16, 0.84, 0.1, 0.9,
  ];
  let t = 0.5;
  if (labelBounds) {
    const padding = 8;
    for (const candidate of candidates) {
      const point = getArrowPointAt(element, candidate);
      const insideLabel =
        point.x >= labelBounds.x - padding &&
        point.x <= labelBounds.x + labelBounds.width + padding &&
        point.y >= labelBounds.y - padding &&
        point.y <= labelBounds.y + labelBounds.height + padding;
      if (!insideLabel) {
        t = candidate;
        break;
      }
    }
  }
  return { t, point: getArrowPointAt(element, t) };
}

export function getArrowBendHandlePoint(element: ArrowElement): Point {
  return getArrowBendHandleInfo(element).point;
}

export function getArrowLabelPoint(element: ArrowElement): Point {
  const t = Math.min(0.96, Math.max(0.04, element.labelT ?? 0.5));
  return getArrowPointAt(element, t);
}

export function getArrowLabelBounds(
  element: ArrowElement,
): Bounds | null {
  if (!element.text.trim()) return null;
  const point = getArrowLabelPoint(element);
  let textWidth = 0;
  for (const char of element.text) {
    textWidth += /[\u3400-\u9fff]/.test(char) ? 14 : 8.2;
  }
  const width = Math.min(220, Math.max(30, textWidth + 18));
  const height = 26;
  return {
    x: point.x - width / 2,
    y: point.y - height / 2,
    width,
    height,
  };
}

export function findArrowLabelAt(
  elements: BoardElement[],
  point: Point,
): ArrowElement | null {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.type !== "arrow") continue;
    const bounds = getArrowLabelBounds(element);
    if (!bounds) continue;
    if (
      point.x >= bounds.x &&
      point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y <= bounds.y + bounds.height
    ) {
      return element;
    }
  }
  return null;
}

export function resizeElement(
  element: BoardElement,
  original: Bounds,
  handle: "nw" | "ne" | "sw" | "se",
  dx: number,
  dy: number,
): BoardElement {
  if (element.type !== "shape" && element.type !== "text") return element;
  let left = original.x;
  let top = original.y;
  let right = original.x + original.width;
  let bottom = original.y + original.height;
  if (handle.includes("w")) left = Math.min(right - 40, left + dx);
  if (handle.includes("e")) right = Math.max(left + 40, right + dx);
  if (handle.includes("n")) top = Math.min(bottom - 32, top + dy);
  if (handle.includes("s")) bottom = Math.max(top + 32, bottom + dy);
  return {
    ...element,
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

export function hitTestElement(
  elements: BoardElement[],
  point: Point,
): BoardElement | null {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.type === "freehand") {
      const threshold = Math.max(10, element.width * 1.4 + 4);
      if (element.points.length === 1) {
        const [only] = element.points;
        if (Math.hypot(only.x - point.x, only.y - point.y) <= threshold) {
          return element;
        }
        continue;
      }
      for (let segment = 1; segment < element.points.length; segment += 1) {
        const start = element.points[segment - 1];
        const end = element.points[segment];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const lengthSquared = dx * dx + dy * dy || 1;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((point.x - start.x) * dx + (point.y - start.y) * dy) /
              lengthSquared,
          ),
        );
        const distance = Math.hypot(
          start.x + dx * t - point.x,
          start.y + dy * t - point.y,
        );
        if (distance <= threshold) return element;
      }
      continue;
    }
    if (element.type === "arrow") {
      const labelBounds = getArrowLabelBounds(element);
      if (
        labelBounds &&
        point.x >= labelBounds.x &&
        point.x <= labelBounds.x + labelBounds.width &&
        point.y >= labelBounds.y &&
        point.y <= labelBounds.y + labelBounds.height
      ) {
        return element;
      }
      const nearest = findNearestPointOnArrow(element, point);
      const distance = Math.hypot(
        nearest.point.x - point.x,
        nearest.point.y - point.y,
      );
      if (distance <= Math.max(9, element.width * 3)) return element;
      continue;
    }
    const bounds = getElementBounds(element);
    if (
      point.x >= bounds.x &&
      point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y <= bounds.y + bounds.height
    ) {
      return element;
    }
  }
  return null;
}

export interface MindmapLayoutNode extends Bounds {
  id: string;
  parentId: string | null;
  text: string;
  depth: number;
  branch: number;
  side: -1 | 1;
}

export type MindmapLayout = Map<string, MindmapLayoutNode>;

function collectChildren(nodes: MindmapNode[]) {
  const children = new Map<string, MindmapNode[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const list = children.get(node.parentId) ?? [];
    list.push(node);
    children.set(node.parentId, list);
  }
  return children;
}

function measureNodeText(text: string) {
  const lines = text.split(/\r?\n/);
  const longest = lines.reduce((max, line) => {
    let width = 0;
    for (const char of line) {
      width += /[\u3400-\u9fff]/.test(char) ? 15.5 : 8.6;
    }
    return Math.max(max, width);
  }, 0);
  return Math.min(244, Math.max(96, longest + 44));
}

export function layoutMindmap(mindmap: MindmapData): MindmapLayout {
  const layout: MindmapLayout = new Map();
  const nodes = mindmap.nodes;
  const root = nodes.find((node) => node.id === mindmap.rootId) ?? nodes[0];
  if (!root) return layout;
  const children = collectChildren(nodes);
  const rootWidth = Math.min(240, Math.max(132, measureNodeText(root.text) + 28));
  const rootHeight = 46;
  layout.set(root.id, {
    id: root.id,
    parentId: null,
    text: root.text,
    depth: 0,
    branch: 0,
    side: 1,
    x: -rootWidth / 2,
    y: -rootHeight / 2,
    width: rootWidth,
    height: rootHeight,
  });

  const topLevel = children.get(root.id) ?? [];
  if (!topLevel.length) return layout;

  const branchIndex = new Map<string, number>();
  topLevel.forEach((node, index) => branchIndex.set(node.id, index));

  const gapX = 46;
  const gapY = 18;
  const nodeHeight = 40;

  function subtreeHeight(node: MindmapNode): number {
    const ownHeight = nodeHeight;
    const nodeChildren = children.get(node.id) ?? [];
    if (!nodeChildren.length) return ownHeight + gapY;
    const total = nodeChildren.reduce(
      (sum, child) => sum + subtreeHeight(child),
      0,
    );
    return Math.max(ownHeight + gapY, total);
  }

  function placeBranch(
    node: MindmapNode,
    parentLayout: MindmapLayoutNode,
    depth: number,
    side: -1 | 1,
    branch: number,
    verticalStart: number,
  ) {
    const height = subtreeHeight(node);
    const width = Math.min(250, Math.max(92, measureNodeText(node.text)));
    const centerY = verticalStart + height / 2;
    const x =
      side === 1
        ? parentLayout.x + parentLayout.width + gapX
        : parentLayout.x - gapX - width;
    const y = centerY - nodeHeight / 2;
    layout.set(node.id, {
      id: node.id,
      parentId: node.parentId,
      text: node.text,
      depth,
      branch,
      side,
      x,
      y,
      width,
      height: nodeHeight,
    });
    const nodeChildren = children.get(node.id) ?? [];
    let cursor = verticalStart;
    for (const child of nodeChildren) {
      const childHeight = subtreeHeight(child);
      placeBranch(
        child,
        layout.get(node.id)!,
        depth + 1,
        side,
        branch,
        cursor,
      );
      cursor += childHeight;
    }
  }

  const placeSide = (list: MindmapNode[], side: -1 | 1) => {
    if (!list.length) return;
    const total = list.reduce((sum, node) => sum + subtreeHeight(node), 0);
    let cursor = -total / 2;
    for (const node of list) {
      placeBranch(
        node,
        layout.get(root.id)!,
        1,
        side,
        branchIndex.get(node.id) ?? 0,
        cursor,
      );
      cursor += subtreeHeight(node);
    }
  };

  placeSide(topLevel, 1);
  return layout;
}

export function hitTestMindmap(
  layout: MindmapLayout,
  point: Point,
): MindmapLayoutNode | null {
  let result: MindmapLayoutNode | null = null;
  let bestDepth = -1;
  for (const node of layout.values()) {
    if (
      point.x >= node.x &&
      point.x <= node.x + node.width &&
      point.y >= node.y &&
      point.y <= node.y + node.height &&
      node.depth >= bestDepth
    ) {
      result = node;
      bestDepth = node.depth;
    }
  }
  return result;
}

export function sceneIncludesMindmap(scene: BoardScene) {
  return scene.kind === "mindmap" || scene.mindmap.nodes.length > 1;
}

export function getSceneBounds(scene: BoardScene): Bounds | null {
  const boxes: Bounds[] = [];
  for (const element of scene.elements) {
    boxes.push(getElementBounds(element));
  }
  if (sceneIncludesMindmap(scene)) {
    const layout = layoutMindmap(scene.mindmap);
    for (const node of layout.values()) {
      boxes.push({
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      });
    }
  }
  if (!boxes.length) return null;
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...boxes.map((box) => box.y + box.height));
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function exportSceneSvg(
  svg: SVGSVGElement | null,
  scene: BoardScene,
  theme: "light" | "dark",
  backgroundOverride?: string,
): string {
  if (!svg) return "";
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll("[data-live-only]").forEach((node) => node.remove());
  const bounds = getSceneBounds(scene) ?? {
    x: -400,
    y: -260,
    width: 800,
    height: 520,
  };
  const padding = 30;
  const width = Math.ceil(bounds.width + padding * 2);
  const height = Math.ceil(bounds.height + padding * 2);
  const content = clone.querySelector<SVGGElement>("[data-board-content]");
  content?.setAttribute(
    "transform",
    `translate(${padding - bounds.x} ${padding - bounds.y})`,
  );

  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  clone.removeAttribute("class");
  clone.removeAttribute("style");

  const background = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "rect",
  );
  background.setAttribute("x", "0");
  background.setAttribute("y", "0");
  background.setAttribute("width", String(width));
  background.setAttribute("height", String(height));
  background.setAttribute("rx", "18");
  background.setAttribute(
    "fill",
    backgroundOverride ?? (theme === "dark" ? "#1d201f" : "#ffffff"),
  );
  clone.insertBefore(background, clone.firstChild);

  return new XMLSerializer().serializeToString(clone);
}
