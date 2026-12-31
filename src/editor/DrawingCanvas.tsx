import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Segmented } from "antd";
import { getStroke } from "perfect-freehand";
import {
  ArrowUpRight,
  Check,
  Circle,
  Diamond,
  GitBranch,
  Hand,
  Maximize2,
  MousePointer2,
  Network,
  PenTool,
  Plus,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { uid } from "../lib/utils";
import type { DrawingKind } from "./bridge";
import {
  findArrowTargetPort,
  findConnectionHint,
  findConnectionPortAt,
  getCanvasSnapArea,
  snapBounds,
  type ConnectionHint,
  type SnapGuide,
} from "./board/alignment";
import {
  BOARD_FILL_COLORS,
  BOARD_STROKE_COLORS,
  MINDMAP_PALETTES,
  STICKY_COLORS,
  cloneScene,
  createMindmapData,
  exportSceneSvg,
  getConnectionPorts,
  getElementBounds,
  getSceneBounds,
  hitTestElement,
  hitTestMindmap,
  layoutMindmap,
  parseBoardScene,
  reconcileArrowBindings,
  resizeElement,
  translateElement,
  type ArrowBinding,
  type BoardElement,
  type BoardScene,
  type BoardTool,
  type Bounds,
  type FreehandElement,
  type MindmapLayoutNode,
  type MindmapNode,
  type MindmapPaletteId,
  type Point,
  type ShapeElement,
  type TextElement,
} from "./board/model";

const BOARD_FONT =
  '"Outfit Variable", "Noto Sans SC Variable", "PingFang SC", "Hiragino Sans GB", sans-serif';

type Selection =
  | { type: "element"; id: string }
  | { type: "node"; id: string }
  | null;

interface EditingState {
  type: "element" | "node";
  id: string;
  draft: string;
  historySnapshot: BoardScene | null;
}

type Interaction =
  | {
      kind: "pan";
      pointerId: number;
      startClient: Point;
      startViewport: { x: number; y: number; zoom: number };
    }
  | {
      kind: "freehand";
      pointerId: number;
      id: string;
      snapshot: BoardScene;
    }
  | {
      kind: "draw-shape";
      pointerId: number;
      shape: ShapeElement["shape"];
      start: Point;
      snapshot: BoardScene;
      elementId: string;
    }
  | {
      kind: "draw-arrow";
      pointerId: number;
      start: Point;
      startBinding?: ArrowBinding;
      snapshot: BoardScene;
      elementId: string;
    }
  | {
      kind: "move";
      pointerId: number;
      id: string;
      start: Point;
      original: BoardElement;
      snapshot: BoardScene;
      changed: boolean;
    }
  | {
      kind: "resize";
      pointerId: number;
      id: string;
      handle: "nw" | "ne" | "sw" | "se";
      start: Point;
      original: Bounds;
      originalElement: ShapeElement | TextElement;
      snapshot: BoardScene;
      changed: boolean;
    };

interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface DrawingCanvasProps {
  scene: string;
  svg: string;
  title: string;
  kind: DrawingKind;
  theme: "light" | "dark";
  onCancel: () => void;
  onSave: (result: {
    kind: DrawingKind;
    scene: string;
    svg: string;
    title: string;
  }) => void;
}

function getFreehandPath(points: Point[], width: number) {
  if (!points.length) return "";
  const outline = getStroke(
    points.map((point) => [point.x, point.y, point.pressure ?? 0.5]),
    {
      size: width,
      thinning: 0.58,
      smoothing: 0.64,
      streamline: 0.46,
      simulatePressure: false,
      last: true,
    },
  );
  if (!outline.length) return "";
  const segments = outline.reduce<Array<string | number>>(
    (accumulator, [x0, y0], index, source) => {
      const [x1, y1] = source[(index + 1) % source.length];
      accumulator.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return accumulator;
    },
    ["M", outline[0][0], outline[0][1], "Q"],
  );
  segments.push("Z");
  return segments.join(" ");
}

function getArrowHeadPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  strokeWidth: number,
) {
  const angle = Math.atan2(endY - startY, endX - startX);
  const size = Math.max(15, strokeWidth * 5.2);
  const spread = Math.PI / 6.8;
  const x1 = endX - size * Math.cos(angle - spread);
  const y1 = endY - size * Math.sin(angle - spread);
  const x2 = endX - size * Math.cos(angle + spread);
  const y2 = endY - size * Math.sin(angle + spread);
  return {
    line: `M ${startX} ${startY} L ${
      endX - (endX - startX) * 0.08
    } ${endY - (endY - startY) * 0.08}`,
    head: `M ${endX} ${endY} L ${x1} ${y1} L ${x2} ${y2} Z`,
  };
}

function FreehandElementView({ element }: { element: FreehandElement }) {
  const d = useMemo(
    () => getFreehandPath(element.points, element.width),
    [element.points, element.width],
  );
  if (element.points.length === 1) {
    const point = element.points[0];
    return (
      <circle
        cx={point.x}
        cy={point.y}
        r={Math.max(2.4, element.width * 0.56)}
        fill={element.color}
      />
    );
  }
  return <path d={d} fill={element.color} stroke="none" />;
}

function NodeText({
  text,
  color,
  fontSize,
  fontWeight = 500,
  align = "center",
  vertical = "center",
  padding = 14,
}: {
  text: string;
  color: string;
  fontSize: number;
  fontWeight?: number;
  align?: "left" | "center";
  vertical?: "top" | "center";
  padding?: number;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        padding,
        display: "flex",
        alignItems: vertical === "top" ? "flex-start" : "center",
        justifyContent: align === "left" ? "flex-start" : "center",
        textAlign: align,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        fontFamily: BOARD_FONT,
        fontSize,
        fontWeight,
        lineHeight: 1.42,
        color,
      }}
    >
      {text || " "}
    </div>
  );
}

function BoardElementView({ element }: { element: BoardElement }) {
  if (element.type === "freehand") {
    return <FreehandElementView element={element} />;
  }
  if (element.type === "arrow") {
    const arrow = getArrowHeadPath(
      element.startX,
      element.startY,
      element.endX,
      element.endY,
      element.width,
    );
    return (
      <g>
        <path
          d={arrow.line}
          fill="none"
          stroke={element.color}
          strokeWidth={element.width}
          strokeLinecap="round"
        />
        <path d={arrow.head} fill={element.color} stroke="none" />
      </g>
    );
  }
  if (element.type === "text") {
    return (
      <foreignObject
        x={element.x}
        y={element.y}
        width={element.width}
        height={element.height}
      >
        <NodeText
          text={element.text}
          color={element.color}
          fontSize={element.fontSize}
          fontWeight={520}
          align="left"
          padding={4}
        />
      </foreignObject>
    );
  }

  const { x, y, width, height, shape, fill, stroke, strokeWidth } = element;
  const shapeNode =
    shape === "ellipse" ? (
      <ellipse
        cx={x + width / 2}
        cy={y + height / 2}
        rx={width / 2}
        ry={height / 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    ) : shape === "diamond" ? (
      <polygon
        points={`${x + width / 2},${y} ${x + width},${y + height / 2} ${
          x + width / 2
        },${y + height} ${x},${y + height / 2}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    ) : (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={shape === "sticky" ? 16 : 18}
        fill={fill}
        stroke={stroke}
        strokeWidth={shape === "sticky" ? 1.4 : strokeWidth}
      />
    );

  return (
    <g>
      {shapeNode}
      {element.text ? (
        <foreignObject x={x} y={y} width={width} height={height}>
          <NodeText
            text={element.text}
            color={shape === "sticky" ? "#3c3827" : stroke}
            fontSize={shape === "sticky" ? 15.5 : 16}
            fontWeight={520}
            align={shape === "sticky" ? "left" : "center"}
            vertical={shape === "sticky" ? "top" : "center"}
            padding={shape === "sticky" ? 16 : shape === "diamond" ? 26 : 14}
          />
        </foreignObject>
      ) : null}
    </g>
  );
}

function MindmapConnector({
  parent,
  child,
  color,
}: {
  parent: MindmapLayoutNode;
  child: MindmapLayoutNode;
  color: string;
}) {
  const startX = child.side === 1 ? parent.x + parent.width : parent.x;
  const startY = parent.y + parent.height / 2;
  const endX = child.side === 1 ? child.x : child.x + child.width;
  const endY = child.y + child.height / 2;
  const distance = Math.max(42, Math.abs(endX - startX) * 0.48);
  const c1x = startX + child.side * distance;
  const c2x = endX - child.side * distance;
  return (
    <path
      d={`M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`}
      fill="none"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      opacity={0.72}
    />
  );
}

function MindmapNodeView({
  node,
  palette,
  dark,
}: {
  node: MindmapLayoutNode;
  palette: (typeof MINDMAP_PALETTES)[MindmapPaletteId];
  dark: boolean;
}) {
  const branchColor = palette.branches[node.branch % palette.branches.length];
  const isRoot = node.depth === 0;
  const fill = isRoot ? palette.root : dark ? "#252928" : "#ffffff";
  const textColor = isRoot
    ? palette.rootText
    : dark
      ? "#eef2f0"
      : "#27322e";
  const accentX = node.side === 1 ? node.x : node.x + node.width - 4;

  return (
    <g>
      <rect
        x={node.x}
        y={node.y}
        width={node.width}
        height={node.height}
        rx={isRoot ? 16 : 13}
        fill={fill}
        stroke={isRoot ? palette.root : branchColor}
        strokeWidth={isRoot ? 0 : 2}
      />
      {!isRoot && (
        <rect
          x={accentX}
          y={node.y + 8}
          width={4}
          height={node.height - 16}
          rx={2}
          fill={branchColor}
        />
      )}
      <foreignObject
        x={node.x + (isRoot ? 12 : 15)}
        y={node.y}
        width={node.width - (isRoot ? 24 : 30)}
        height={node.height}
      >
        <NodeText
          text={node.text}
          color={textColor}
          fontSize={isRoot ? 17 : 15.5}
          fontWeight={isRoot ? 660 : 540}
          padding={6}
        />
      </foreignObject>
    </g>
  );
}

function ToolButton({
  active,
  disabled,
  title,
  shortcut,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  shortcut?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`board-tool-button${active ? " active" : ""}`}
      disabled={disabled}
      aria-label={title}
      aria-pressed={active}
      title={shortcut ? `${title} (${shortcut})` : title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function getPercentWidth(value: number) {
  return `${Math.round(value * 100)}%`;
}

function syncSceneBindings(scene: BoardScene): BoardScene {
  if (scene.kind !== "board") return scene;
  const elements = reconcileArrowBindings(scene.elements);
  return elements === scene.elements ? scene : { ...scene, elements };
}

export default function DrawingCanvas({
  scene: initialSceneRaw,
  title: initialTitle,
  kind: initialKind,
  theme,
  onCancel,
  onSave,
}: DrawingCanvasProps) {
  const [scene, setScene] = useState<BoardScene>(() =>
    parseBoardScene(initialSceneRaw, initialKind, initialTitle),
  );
  const [title, setTitle] = useState(
    initialTitle || (initialKind === "mindmap" ? "未命名脑图" : "未命名画板"),
  );
  const [tool, setTool] = useState<BoardTool>("select");
  const [strokeColor, setStrokeColor] = useState(BOARD_STROKE_COLORS[0]);
  const [fillColor, setFillColor] = useState(BOARD_FILL_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [selection, setSelection] = useState<Selection>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [draftElement, setDraftElement] = useState<BoardElement | null>(null);
  const [viewport, setViewport] = useState<Viewport>({
    x: 0,
    y: 0,
    zoom: 1,
  });
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [connectionHint, setConnectionHint] =
    useState<ConnectionHint | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sceneRef = useRef(scene);
  const viewportRef = useRef(viewport);
  const draftRef = useRef<BoardElement | null>(null);
  const editingRef = useRef<EditingState | null>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const spaceHeldRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const pendingEditCommitRef = useRef(false);
  const initializedViewportRef = useRef(false);
  const pastRef = useRef<BoardScene[]>([]);
  const futureRef = useRef<BoardScene[]>([]);

  sceneRef.current = scene;
  viewportRef.current = viewport;
  draftRef.current = draftElement;
  editingRef.current = editing;
  spaceHeldRef.current = spaceHeld;

  const isDark = theme === "dark";
  const activeKind = scene.kind;
  const mindmapLayout = useMemo(
    () => layoutMindmap(scene.mindmap),
    [scene.mindmap],
  );
  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;
  void historyVersion;

  const bumpHistory = useCallback(() => {
    setHistoryVersion((version) => version + 1);
  }, []);

  const setViewportState = useCallback((next: Viewport) => {
    viewportRef.current = next;
    setViewport(next);
  }, []);

  const commitSnapshot = useCallback(
    (snapshot: BoardScene) => {
      pastRef.current.push(snapshot);
      if (pastRef.current.length > 80) pastRef.current.shift();
      futureRef.current = [];
      bumpHistory();
    },
    [bumpHistory],
  );

  const updateSceneLive = useCallback(
    (updater: (previous: BoardScene) => BoardScene) => {
      const next = syncSceneBindings(updater(sceneRef.current));
      if (next === sceneRef.current) return;
      sceneRef.current = next;
      setScene(next);
    },
    [],
  );

  const setSceneWithHistory = useCallback(
    (
      updater: (previous: BoardScene) => BoardScene,
      recordHistory = true,
    ) => {
      const previous = sceneRef.current;
      const next = syncSceneBindings(updater(previous));
      if (next === previous) return;
      if (recordHistory) commitSnapshot(cloneScene(previous));
      sceneRef.current = next;
      setScene(next);
    },
    [commitSnapshot],
  );

  const updateDraft = useCallback((element: BoardElement | null) => {
    draftRef.current = element;
    setDraftElement(element);
  }, []);

  const updateSnapGuides = useCallback((next: SnapGuide[]) => {
    setSnapGuides((current) => {
      if (!current.length && !next.length) return current;
      if (
        current.length === next.length &&
        current.every((guide, index) => {
          const candidate = next[index];
          return (
            guide.axis === candidate.axis &&
            guide.position === candidate.position &&
            guide.start === candidate.start &&
            guide.end === candidate.end &&
            guide.kind === candidate.kind
          );
        })
      ) {
        return current;
      }
      return next;
    });
  }, []);

  const updateConnectionHint = useCallback((next: ConnectionHint | null) => {
    setConnectionHint((current) => {
      if (!current && !next) return current;
      if (
        current &&
        next &&
        current.elementId === next.elementId &&
        current.port === next.port
      ) {
        return current;
      }
      return next;
    });
  }, []);

  const restoreSelectionForScene = useCallback((nextScene: BoardScene) => {
    setSelection((current) => {
      if (!current) return null;
      if (current.type === "element") {
        return nextScene.elements.some((element) => element.id === current.id)
          ? current
          : null;
      }
      return nextScene.mindmap.nodes.some((node) => node.id === current.id)
        ? current
        : null;
    });
  }, []);

  const undo = useCallback(() => {
    const previous = pastRef.current.pop();
    if (!previous) return;
    futureRef.current.push(cloneScene(sceneRef.current));
    sceneRef.current = previous;
    setScene(previous);
    restoreSelectionForScene(previous);
    setEditing(null);
    bumpHistory();
  }, [bumpHistory, restoreSelectionForScene]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(cloneScene(sceneRef.current));
    sceneRef.current = next;
    setScene(next);
    restoreSelectionForScene(next);
    setEditing(null);
    bumpHistory();
  }, [bumpHistory, restoreSelectionForScene]);

  const updateSelectedElement = useCallback(
    (updater: (element: BoardElement) => BoardElement) => {
      if (!selection || selection.type !== "element") return;
      const selectedId = selection.id;
      setSceneWithHistory((previous) => ({
        ...previous,
        elements: previous.elements.map((element) =>
          element.id === selectedId ? updater(element) : element,
        ),
      }));
    },
    [selection, setSceneWithHistory],
  );

  const applyStrokeColor = useCallback(
    (color: string) => {
      setStrokeColor(color);
      if (!selection || selection.type !== "element") return;
      updateSelectedElement((element) => {
        if (element.type === "shape") return { ...element, stroke: color };
        return { ...element, color };
      });
    },
    [selection, updateSelectedElement],
  );

  const applyFillColor = useCallback(
    (color: string) => {
      setFillColor(color);
      if (!selection || selection.type !== "element") return;
      updateSelectedElement((element) =>
        element.type === "shape" ? { ...element, fill: color } : element,
      );
    },
    [selection, updateSelectedElement],
  );

  const applyStrokeWidth = useCallback(
    (width: number) => {
      setStrokeWidth(width);
      if (!selection || selection.type !== "element") return;
      updateSelectedElement((element) => {
        if (element.type === "shape") {
          return { ...element, strokeWidth: width };
        }
        if (element.type === "freehand" || element.type === "arrow") {
          return { ...element, width };
        }
        return element;
      });
    },
    [selection, updateSelectedElement],
  );

  const startEditing = useCallback(
    (
      type: "element" | "node",
      id: string,
      historySnapshot: BoardScene | null,
      initialDraft?: string,
    ) => {
      const current = sceneRef.current;
      let text = initialDraft ?? "";
      if (initialDraft === undefined) {
        if (type === "node") {
          text =
            current.mindmap.nodes.find((node) => node.id === id)?.text ?? "";
        } else {
          const element = current.elements.find((item) => item.id === id);
          if (element && (element.type === "shape" || element.type === "text")) {
            text = element.text;
          }
        }
      }
      setSelection({ type, id });
      const editingState: EditingState = {
        type,
        id,
        draft: text,
        historySnapshot,
      };
      editingRef.current = editingState;
      setEditing(editingState);
    },
    [],
  );

  const commitEditing = useCallback(
    (draftOverride?: string) => {
      const currentEditing = editingRef.current;
      if (!currentEditing) return;
      const draft =
        draftOverride !== undefined ? draftOverride : currentEditing.draft;
      const current = sceneRef.current;
      let next = current;
      let changed = false;
      if (currentEditing.type === "node") {
        const value = draft.trim() || "未命名主题";
        next = {
          ...current,
          mindmap: {
            ...current.mindmap,
            nodes: current.mindmap.nodes.map((node) =>
              node.id === currentEditing.id
                ? { ...node, text: value }
                : node,
            ),
          },
        };
        changed = current.mindmap.nodes.some(
          (node) =>
            node.id === currentEditing.id && node.text !== value,
        );
      } else {
        next = {
          ...current,
          elements: current.elements.map((element) =>
            element.id === currentEditing.id &&
            (element.type === "shape" || element.type === "text")
              ? { ...element, text: draft }
              : element,
          ),
        };
        changed = current.elements.some(
          (element) =>
            element.id === currentEditing.id &&
            (element.type === "shape" || element.type === "text") &&
            element.text !== draft,
        );
      }
      if (changed) {
        if (currentEditing.historySnapshot) {
          commitSnapshot(currentEditing.historySnapshot);
        }
        sceneRef.current = next;
        setScene(next);
      }
      editingRef.current = null;
      setEditing(null);
    },
    [commitSnapshot],
  );

  const cancelEditing = useCallback(() => {
    editingRef.current = null;
    setEditing(null);
    pendingEditCommitRef.current = false;
    composingRef.current = false;
  }, []);

  const deleteSelection = useCallback(() => {
    const currentSelection = selection;
    if (!currentSelection) return;
    const current = sceneRef.current;
    if (currentSelection.type === "element") {
      if (!current.elements.some((element) => element.id === currentSelection.id)) {
        return;
      }
      setSceneWithHistory((previous) => ({
        ...previous,
        elements: previous.elements.filter(
          (element) => element.id !== currentSelection.id,
        ),
      }));
      setSelection(null);
      return;
    }
    if (current.mindmap.rootId === currentSelection.id) return;
    const removedIds = new Set<string>([currentSelection.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const node of current.mindmap.nodes) {
        if (node.parentId && removedIds.has(node.parentId) && !removedIds.has(node.id)) {
          removedIds.add(node.id);
          changed = true;
        }
      }
    }
    const selectedNode = current.mindmap.nodes.find(
      (node) => node.id === currentSelection.id,
    );
    const parentId = selectedNode?.parentId ?? current.mindmap.rootId;
    setSceneWithHistory((previous) => ({
      ...previous,
      mindmap: {
        ...previous.mindmap,
        nodes: previous.mindmap.nodes.filter((node) => !removedIds.has(node.id)),
      },
    }));
    setSelection({ type: "node", id: parentId });
  }, [selection, setSceneWithHistory]);

  const addMindNode = useCallback(
    (mode: "child" | "sibling") => {
      const current = sceneRef.current;
      const mindmap = current.mindmap;
      const selectedId =
        selection?.type === "node" ? selection.id : mindmap.rootId;
      const selectedNode = mindmap.nodes.find((node) => node.id === selectedId);
      const parentId =
        mode === "sibling" &&
        selectedNode &&
        selectedNode.id !== mindmap.rootId
          ? selectedNode.parentId ?? mindmap.rootId
          : selectedId;
      const id = uid();
      const text = mode === "sibling" ? "新主题" : "子主题";
      const nextNode: MindmapNode = { id, parentId, text };
      setSceneWithHistory((previous) => ({
        ...previous,
        kind: "mindmap",
        mindmap: {
          ...previous.mindmap,
          nodes: [...previous.mindmap.nodes, nextNode],
        },
      }));
      startEditing("node", id, null, text);
      setTool("select");
    },
    [selection, setSceneWithHistory, startEditing],
  );

  const setMindmapPalette = useCallback(
    (palette: MindmapPaletteId) => {
      setSceneWithHistory((previous) => ({
        ...previous,
        mindmap: { ...previous.mindmap, palette },
      }));
    },
    [setSceneWithHistory],
  );

  const switchKind = useCallback(
    (nextKind: DrawingKind) => {
      if (nextKind === sceneRef.current.kind) return;
      setSceneWithHistory((previous) => ({
        ...previous,
        kind: nextKind,
        mindmap:
          nextKind === "mindmap" && !previous.mindmap
            ? createMindmapData()
            : previous.mindmap,
      }));
      setSnapGuides([]);
      setConnectionHint(null);
      setSelection(null);
      setEditing(null);
      setTool("select");
    },
    [setSceneWithHistory],
  );

  const fitView = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const bounds = getSceneBounds(sceneRef.current);
    if (!bounds) {
      setViewportState({ x: width / 2, y: height / 2, zoom: 1 });
      return;
    }
    const padding = 76;
    const zoom = Math.min(
      1.35,
      Math.max(
        0.35,
        Math.min(
          (width - padding * 2) / Math.max(1, bounds.width),
          (height - padding * 2) / Math.max(1, bounds.height),
          1.35,
        ),
      ),
    );
    setViewportState({
      x: width / 2 - (bounds.x + bounds.width / 2) * zoom,
      y: height / 2 - (bounds.y + bounds.height / 2) * zoom,
      zoom,
    });
  }, [setViewportState]);

  const zoomBy = useCallback(
    (factor: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const centerX = stage.clientWidth / 2;
      const centerY = stage.clientHeight / 2;
      const current = viewportRef.current;
      const worldX = (centerX - current.x) / current.zoom;
      const worldY = (centerY - current.y) / current.zoom;
      const zoom = Math.min(3.2, Math.max(0.28, current.zoom * factor));
      setViewportState({
        x: centerX - worldX * zoom,
        y: centerY - worldY * zoom,
        zoom,
      });
    },
    [setViewportState],
  );

  const saveDrawing = useCallback(() => {
    if (saving) return;
    setSaving(true);
    const current = syncSceneBindings(sceneRef.current);
    const exported = exportSceneSvg(svgRef.current, current, theme);
    onSave({
      kind: current.kind,
      scene: JSON.stringify(current),
      svg: exported,
      title:
        title.trim() ||
        (current.kind === "mindmap" ? "未命名脑图" : "未命名画板"),
    });
  }, [onSave, saving, theme, title]);

  const toWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current;
      const stage = stageRef.current;
      const rect = (svg ?? stage)?.getBoundingClientRect();
      const current = viewportRef.current;
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - current.x) / current.zoom,
        y: (clientY - rect.top - current.y) / current.zoom,
      };
    },
    [],
  );

  const getCanvasArea = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const rect = stage.getBoundingClientRect();
    return getCanvasSnapArea(viewportRef.current, rect.width, rect.height);
  }, []);

  const handleInteractionMove = useCallback(
    (event: PointerEvent, interaction: Interaction) => {
      if (interaction.kind === "pan") {
        setViewportState({
          x:
            interaction.startViewport.x +
            (event.clientX - interaction.startClient.x),
          y:
            interaction.startViewport.y +
            (event.clientY - interaction.startClient.y),
          zoom: interaction.startViewport.zoom,
        });
        return;
      }
      const world = toWorld(event.clientX, event.clientY);
      const currentElements = sceneRef.current.elements;
      const zoom = viewportRef.current.zoom;
      const snapThreshold = 7 / zoom;
      if (interaction.kind === "freehand") {
        updateSnapGuides([]);
        const { id } = interaction;
        const current = sceneRef.current;
        const existing = current.elements.find(
          (element): element is FreehandElement =>
            element.id === id && element.type === "freehand",
        );
        if (!existing) return;
        const last = existing.points[existing.points.length - 1];
        if (
          last &&
          Math.hypot(world.x - last.x, world.y - last.y) <
            1.5 / viewportRef.current.zoom
        ) {
          return;
        }
        const point: Point = {
          x: world.x,
          y: world.y,
          pressure: event.pressure > 0 ? event.pressure : 0.5,
        };
        updateSceneLive((previous) => ({
          ...previous,
          elements: previous.elements.map((element) =>
            element.id === id && element.type === "freehand"
              ? { ...element, points: [...element.points, point] }
              : element,
          ),
        }));
        return;
      }
      if (interaction.kind === "draw-shape") {
        let pointerX = world.x;
        let pointerY = world.y;
        if (!event.shiftKey) {
          const tentativeWidth = Math.abs(world.x - interaction.start.x);
          const tentativeHeight = Math.abs(world.y - interaction.start.y);
          const snap = snapBounds(
            {
              x:
                world.x < interaction.start.x
                  ? interaction.start.x - tentativeWidth
                  : interaction.start.x,
              y:
                world.y < interaction.start.y
                  ? interaction.start.y - tentativeHeight
                  : interaction.start.y,
              width: tentativeWidth,
              height: tentativeHeight,
            },
            currentElements,
            {
              threshold: snapThreshold,
              xSides: [world.x < interaction.start.x ? "start" : "end"],
              ySides: [world.y < interaction.start.y ? "start" : "end"],
              canvas: getCanvasArea(),
            },
          );
          pointerX += snap.xOffset;
          pointerY += snap.yOffset;
          updateSnapGuides(snap.guides);
        } else {
          updateSnapGuides([]);
        }
        let width = Math.abs(pointerX - interaction.start.x);
        let height = Math.abs(pointerY - interaction.start.y);
        if (event.shiftKey) {
          const size = Math.max(width, height);
          width = size;
          height = size;
        }
        const x =
          pointerX < interaction.start.x
            ? interaction.start.x - width
            : interaction.start.x;
        const y =
          pointerY < interaction.start.y
            ? interaction.start.y - height
            : interaction.start.y;
        const fill =
          interaction.shape === "sticky"
            ? fillColor === "transparent"
              ? STICKY_COLORS[0]
              : fillColor
            : fillColor;
        updateDraft({
          id: interaction.elementId,
          type: "shape",
          shape: interaction.shape,
          x,
          y,
          width: Math.max(1, width),
          height: Math.max(1, height),
          text: "",
          fill,
          stroke:
            interaction.shape === "sticky"
              ? "rgba(115, 93, 27, 0.20)"
              : strokeColor,
          strokeWidth,
        });
        return;
      }
      if (interaction.kind === "draw-arrow") {
        const target = findArrowTargetPort(currentElements, world, zoom);
        const end = target?.point ?? world;
        const endBinding = target
          ? { elementId: target.elementId, port: target.port }
          : undefined;
        updateDraft({
          id: interaction.elementId,
          type: "arrow",
          startX: interaction.start.x,
          startY: interaction.start.y,
          endX: end.x,
          endY: end.y,
          color: strokeColor,
          width: strokeWidth,
          ...(interaction.startBinding
            ? { startBinding: interaction.startBinding }
            : {}),
          ...(endBinding ? { endBinding } : {}),
        });
        if (target) {
          updateConnectionHint({
            elementId: target.elementId,
            port: target.port,
          });
        } else {
          updateConnectionHint(findConnectionHint(currentElements, world, zoom));
        }
        updateSnapGuides([]);
        return;
      }
      if (interaction.kind === "move") {
        const rawDx = world.x - interaction.start.x;
        const rawDy = world.y - interaction.start.y;
        if (
          !interaction.changed &&
          Math.hypot(rawDx, rawDy) * zoom < 2.2
        ) {
          return;
        }
        interaction.changed = true;
        let dx = rawDx;
        let dy = rawDy;
        if (interaction.original.type === "arrow") {
          updateSnapGuides([]);
          updateConnectionHint(null);
        } else {
          const originalBounds = getElementBounds(interaction.original);
          const snap = snapBounds(
            {
              x: originalBounds.x + rawDx,
              y: originalBounds.y + rawDy,
              width: originalBounds.width,
              height: originalBounds.height,
            },
            currentElements,
            {
              threshold: snapThreshold,
              excludeIds: new Set([interaction.id]),
              canvas: getCanvasArea(),
            },
          );
          dx += snap.xOffset;
          dy += snap.yOffset;
          updateSnapGuides(snap.guides);
        }
        updateSceneLive((previous) => ({
          ...previous,
          elements: previous.elements.map((element) =>
            element.id === interaction.id
              ? translateElement(interaction.original, dx, dy)
              : element,
          ),
        }));
        return;
      }
      if (interaction.kind === "resize") {
        const rawDx = world.x - interaction.start.x;
        const rawDy = world.y - interaction.start.y;
        if (
          !interaction.changed &&
          Math.hypot(rawDx, rawDy) * zoom < 1.4
        ) {
          return;
        }
        interaction.changed = true;
        const raw = resizeElement(
          interaction.originalElement,
          interaction.original,
          interaction.handle,
          rawDx,
          rawDy,
        );
        const snap = snapBounds(
          getElementBounds(raw),
          currentElements,
          {
            threshold: snapThreshold,
            xSides: [interaction.handle.includes("e") ? "end" : "start"],
            ySides: [interaction.handle.includes("s") ? "end" : "start"],
            excludeIds: new Set([interaction.id]),
          },
        );
        const dx = rawDx + snap.xOffset;
        const dy = rawDy + snap.yOffset;
        updateSnapGuides(snap.guides);
        updateSceneLive((previous) => ({
          ...previous,
          elements: previous.elements.map((element) =>
            element.id === interaction.id
              ? resizeElement(
                  interaction.originalElement,
                  interaction.original,
                  interaction.handle,
                  dx,
                  dy,
                )
              : element,
          ),
        }));
      }
    },
    [
      fillColor,
      getCanvasArea,
      setViewportState,
      strokeColor,
      strokeWidth,
      toWorld,
      updateConnectionHint,
      updateDraft,
      updateSceneLive,
      updateSnapGuides,
    ],
  );

  const handleInteractionEnd = useCallback(
    (interaction: Interaction) => {
      if (interaction.kind === "freehand") {
        commitSnapshot(interaction.snapshot);
      } else if (interaction.kind === "draw-shape") {
        const draft = draftRef.current;
        if (draft && draft.type === "shape") {
          const defaultSize =
            draft.shape === "sticky"
              ? { width: 176, height: 122 }
              : { width: 152, height: 92 };
          const finalShape: ShapeElement = {
            ...draft,
            x: draft.width < 8 ? interaction.start.x : draft.x,
            y: draft.height < 8 ? interaction.start.y : draft.y,
            width: draft.width < 8 ? defaultSize.width : draft.width,
            height: draft.height < 8 ? defaultSize.height : draft.height,
          };
          commitSnapshot(interaction.snapshot);
          updateSceneLive((previous) => ({
            ...previous,
            elements: [...previous.elements, finalShape],
          }));
          setSelection({ type: "element", id: finalShape.id });
          if (finalShape.shape === "sticky") {
            startEditing(
              "element",
              finalShape.id,
              cloneScene(sceneRef.current),
            );
          }
        }
        updateDraft(null);
        setTool("select");
      } else if (interaction.kind === "draw-arrow") {
        const draft = draftRef.current;
        if (
          draft &&
          draft.type === "arrow" &&
          Math.hypot(draft.endX - draft.startX, draft.endY - draft.startY) >= 8
        ) {
          commitSnapshot(interaction.snapshot);
          updateSceneLive((previous) => ({
            ...previous,
            elements: [...previous.elements, draft],
          }));
          setSelection({ type: "element", id: draft.id });
          setTool("select");
        }
        updateDraft(null);
      } else if (
        (interaction.kind === "move" || interaction.kind === "resize") &&
        interaction.changed
      ) {
        commitSnapshot(interaction.snapshot);
      }
      updateConnectionHint(null);
      updateSnapGuides([]);
      setPanning(false);
      interactionRef.current = null;
    },
    [
      commitSnapshot,
      startEditing,
      updateConnectionHint,
      updateDraft,
      updateSceneLive,
      updateSnapGuides,
    ],
  );

  const beginInteraction = useCallback(
    (interaction: Interaction) => {
      interactionRef.current = interaction;
      if (interaction.kind === "pan") setPanning(true);
      const pointerId = interaction.pointerId;
      try {
        stageRef.current?.setPointerCapture(pointerId);
      } catch {
        // Window listeners still keep drag interactions alive.
      }
      const onMove = (event: PointerEvent) => {
        if (event.pointerId !== pointerId || !interactionRef.current) return;
        handleInteractionMove(event, interactionRef.current);
      };
      const finish = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        const active = interactionRef.current;
        if (active) handleInteractionEnd(active);
        try {
          if (stageRef.current?.hasPointerCapture(pointerId)) {
            stageRef.current.releasePointerCapture(pointerId);
          }
        } catch {
          // Pointer capture may already be released by the WebView.
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    },
    [handleInteractionEnd, handleInteractionMove],
  );

  const handleStagePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (event.button !== 0 && event.button !== 1) return;
    if (editingRef.current) {
      commitEditing();
    }
    updateSnapGuides([]);
    updateConnectionHint(null);
    const currentViewport = viewportRef.current;
    const shouldPan =
      event.button === 1 ||
      tool === "hand" ||
      spaceHeldRef.current;
    const world = toWorld(event.clientX, event.clientY);
    if (shouldPan) {
      event.preventDefault();
      beginInteraction({
        kind: "pan",
        pointerId: event.pointerId,
        startClient: { x: event.clientX, y: event.clientY },
        startViewport: currentViewport,
      });
      return;
    }
    if (activeKind === "mindmap") {
      const hit = hitTestMindmap(mindmapLayout, world);
      if (hit) {
        setSelection({ type: "node", id: hit.id });
      } else {
        setSelection(null);
      }
      return;
    }

    const current = sceneRef.current;
    const portTarget =
      tool === "select" || tool === "arrow"
        ? findConnectionPortAt(
            current.elements,
            world,
            currentViewport.zoom,
          )
        : null;
    if (portTarget) {
      setSelection({ type: "element", id: portTarget.elementId });
      updateConnectionHint({
        elementId: portTarget.elementId,
        port: portTarget.port,
      });
      beginInteraction({
        kind: "draw-arrow",
        pointerId: event.pointerId,
        start: portTarget.point,
        startBinding: {
          elementId: portTarget.elementId,
          port: portTarget.port,
        },
        snapshot: cloneScene(current),
        elementId: uid(),
      });
      return;
    }
    if (tool === "pen") {
      const id = uid();
      const point: Point = {
        x: world.x,
        y: world.y,
        pressure: event.pressure > 0 ? event.pressure : 0.5,
      };
      const snapshot = cloneScene(current);
      const element: FreehandElement = {
        id,
        type: "freehand",
        points: [point],
        color: strokeColor,
        width: strokeWidth,
      };
      commitSnapshot(snapshot);
      updateSceneLive((previous) => ({
        ...previous,
        elements: [...previous.elements, element],
      }));
      setSelection({ type: "element", id });
      beginInteraction({
        kind: "freehand",
        pointerId: event.pointerId,
        id,
        snapshot,
      });
      return;
    }
    if (tool === "rect" || tool === "ellipse" || tool === "diamond" || tool === "sticky") {
      const elementId = uid();
      beginInteraction({
        kind: "draw-shape",
        pointerId: event.pointerId,
        shape: tool,
        start: world,
        snapshot: cloneScene(current),
        elementId,
      });
      return;
    }
    if (tool === "text") {
      const id = uid();
      const element: TextElement = {
        id,
        type: "text",
        x: world.x,
        y: world.y,
        width: 230,
        height: 52,
        text: "",
        color: strokeColor,
        fontSize: 18,
      };
      setSceneWithHistory((previous) => ({
        ...previous,
        elements: [...previous.elements, element],
      }));
      startEditing("element", id, null, "");
      setTool("select");
      return;
    }
    if (tool === "arrow") {
      const elementId = uid();
      beginInteraction({
        kind: "draw-arrow",
        pointerId: event.pointerId,
        start: world,
        snapshot: cloneScene(current),
        elementId,
      });
      return;
    }

    const hit = hitTestElement(current.elements, world);
    if (!hit) {
      setSelection(null);
      return;
    }
    setSelection({ type: "element", id: hit.id });
    beginInteraction({
      kind: "move",
      pointerId: event.pointerId,
      id: hit.id,
      start: world,
      original: hit,
      snapshot: cloneScene(current),
      changed: false,
    });
  };

  const handleStagePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (interactionRef.current || editingRef.current) return;
    if (sceneRef.current.kind !== "board") return;
    if (tool === "hand" || spaceHeld) {
      updateConnectionHint(null);
      return;
    }
    const world = toWorld(event.clientX, event.clientY);
    updateConnectionHint(
      findConnectionHint(
        sceneRef.current.elements,
        world,
        viewportRef.current.zoom,
      ),
    );
  };

  const handleStagePointerLeave = () => {
    if (interactionRef.current || editingRef.current) return;
    updateConnectionHint(null);
  };

  const handleStageDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const world = toWorld(event.clientX, event.clientY);
    if (activeKind === "mindmap") {
      const hit = hitTestMindmap(mindmapLayout, world);
      if (hit) {
        startEditing("node", hit.id, cloneScene(sceneRef.current));
      }
      return;
    }
    const hit = hitTestElement(sceneRef.current.elements, world);
    if (
      hit &&
      (hit.type === "shape" || hit.type === "text")
    ) {
      startEditing("element", hit.id, cloneScene(sceneRef.current));
    }
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    handle: "nw" | "ne" | "sw" | "se",
  ) => {
    event.stopPropagation();
    event.preventDefault();
    updateSnapGuides([]);
    updateConnectionHint(null);
    if (!selection || selection.type !== "element") return;
    const element = sceneRef.current.elements.find(
      (item) => item.id === selection.id,
    );
    if (!element || (element.type !== "shape" && element.type !== "text")) {
      return;
    }
    beginInteraction({
      kind: "resize",
      pointerId: event.pointerId,
      id: element.id,
      handle,
      start: toWorld(event.clientX, event.clientY),
      original: {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      },
      originalElement: element,
      snapshot: cloneScene(sceneRef.current),
      changed: false,
    });
  };

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width < 10 || height < 10 || initializedViewportRef.current) return;
      initializedViewportRef.current = true;
      setViewportState({ x: width / 2, y: height / 2, zoom: 1 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [setViewportState]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handleWheel = (event: WheelEvent) => {
      if (editingRef.current) return;
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      const current = viewportRef.current;
      if (event.ctrlKey || event.metaKey) {
        const cursorX = event.clientX - rect.left;
        const cursorY = event.clientY - rect.top;
        const worldX = (cursorX - current.x) / current.zoom;
        const worldY = (cursorY - current.y) / current.zoom;
        const zoom = Math.min(
          3.2,
          Math.max(0.28, current.zoom * Math.exp(-event.deltaY * 0.0015)),
        );
        setViewportState({
          x: cursorX - worldX * zoom,
          y: cursorY - worldY * zoom,
          zoom,
        });
      } else {
        const horizontal = event.shiftKey ? event.deltaY : event.deltaX;
        const vertical = event.shiftKey ? 0 : event.deltaY;
        setViewportState({
          x: current.x - horizontal,
          y: current.y - vertical,
          zoom: current.zoom,
        });
      }
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [setViewportState]);

  useLayoutEffect(() => {
    if (!editing) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    if (editing.draft === "" || editing.draft === "新主题" || editing.draft === "子主题") {
      textarea.select();
    }
  }, [editing?.id, editing?.type]);

  const actionsRef = useRef({
    undo,
    redo,
    deleteSelection,
    addMindNode,
    saveDrawing,
    cancelEditing,
    startEditing,
    fitView,
  });
  actionsRef.current = {
    undo,
    redo,
    deleteSelection,
    addMindNode,
    saveDrawing,
    cancelEditing,
    startEditing,
    fitView,
  };

  useEffect(() => {
    const boardShortcuts: Record<string, BoardTool> = {
      v: "select",
      h: "hand",
      p: "pen",
      r: "rect",
      o: "ellipse",
      d: "diamond",
      n: "sticky",
      t: "text",
      l: "arrow",
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const target = event.target as HTMLElement | null;
      const inField = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable),
      );
      const inControl = Boolean(
        target?.closest(
          "button, a, select, [role='button'], [role='tab'], [role='radio'], [role='menuitem']",
        ),
      );
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        event.stopPropagation();
        actionsRef.current.saveDrawing();
        return;
      }
      if (editingRef.current || inField) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) actionsRef.current.redo();
        else actionsRef.current.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        actionsRef.current.redo();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        actionsRef.current.deleteSelection();
        return;
      }
      if (event.key === "Escape") {
        if (interactionRef.current) {
          interactionRef.current = null;
          updateDraft(null);
        } else if (selection) {
          setSelection(null);
        } else if (tool !== "select") {
          setTool("select");
        }
        updateConnectionHint(null);
        updateSnapGuides([]);
        return;
      }
      if (sceneRef.current.kind === "mindmap") {
        if (
          inControl &&
          (event.key === "Tab" || event.key === "Enter" || event.key === "F2")
        ) {
          return;
        }
        if (event.key === "Tab") {
          event.preventDefault();
          actionsRef.current.addMindNode("child");
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          actionsRef.current.addMindNode("sibling");
          return;
        }
        if (event.key === "F2" && selection?.type === "node") {
          event.preventDefault();
          actionsRef.current.startEditing(
            "node",
            selection.id,
            cloneScene(sceneRef.current),
          );
          return;
        }
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const nextTool = boardShortcuts[event.key.toLowerCase()];
        if (nextTool) {
          event.preventDefault();
          setTool(nextTool);
          return;
        }
      }
      if (event.code === "Space" && !event.repeat && !inControl) {
        event.preventDefault();
        setSpaceHeld(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setSpaceHeld(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [selection, tool]);

  const selectedBoardElement = useMemo(() => {
    if (!selection || selection.type !== "element") return null;
    return scene.elements.find((element) => element.id === selection.id) ?? null;
  }, [scene.elements, selection]);

  const selectedBoardBounds = useMemo(
    () => (selectedBoardElement ? getElementBounds(selectedBoardElement) : null),
    [selectedBoardElement],
  );

  const visiblePortElements = useMemo(() => {
    if (activeKind !== "board" || editing) return [];
    const ids = new Set<string>();
    if (selection?.type === "element") ids.add(selection.id);
    if (connectionHint) ids.add(connectionHint.elementId);
    if (draftElement?.type === "arrow" && draftElement.startBinding) {
      ids.add(draftElement.startBinding.elementId);
    }
    return scene.elements.filter(
      (element) => element.type !== "arrow" && ids.has(element.id),
    );
  }, [
    activeKind,
    connectionHint,
    draftElement,
    editing,
    scene.elements,
    selection,
  ]);

  const selectedMindNode = useMemo(() => {
    if (!selection || selection.type !== "node") return null;
    return mindmapLayout.get(selection.id) ?? null;
  }, [mindmapLayout, selection]);

  const toScreenBounds = useCallback(
    (bounds: Bounds) => ({
      left: bounds.x * viewport.zoom + viewport.x,
      top: bounds.y * viewport.zoom + viewport.y,
      width: bounds.width * viewport.zoom,
      height: bounds.height * viewport.zoom,
    }),
    [viewport],
  );

  const activeEditingElement =
    editing?.type === "element"
      ? scene.elements.find((element) => element.id === editing.id) ?? null
      : null;
  const activeEditingNode =
    editing?.type === "node" ? mindmapLayout.get(editing.id) ?? null : null;

  const editingStyle = useMemo<CSSProperties | null>(() => {
    if (!editing) return null;
    if (editing.type === "node" && activeEditingNode) {
      const box = toScreenBounds(activeEditingNode);
      return {
        left: box.left,
        top: box.top,
        width: Math.max(86, box.width),
        height: Math.max(42, box.height),
        fontSize: `${Math.max(12, 15.5 * viewport.zoom)}px`,
        fontWeight: 560,
        padding: "7px 10px",
        textAlign: "center",
      };
    }
    if (
      editing.type === "element" &&
      activeEditingElement &&
      (activeEditingElement.type === "shape" ||
        activeEditingElement.type === "text")
    ) {
      const box = toScreenBounds(getElementBounds(activeEditingElement));
      const isSticky =
        activeEditingElement.type === "shape" &&
        activeEditingElement.shape === "sticky";
      const fontSize =
        activeEditingElement.type === "text"
          ? activeEditingElement.fontSize
          : isSticky
            ? 15.5
            : 16;
      return {
        left: box.left,
        top: box.top,
        width: Math.max(120, box.width),
        height: Math.max(42, box.height),
        fontSize: `${Math.max(12, fontSize * viewport.zoom)}px`,
        fontWeight: 520,
        padding: isSticky ? `${12 * viewport.zoom}px` : `${8 * viewport.zoom}px`,
        textAlign:
          activeEditingElement.type === "text" || isSticky
            ? "left"
            : "center",
      };
    }
    return null;
  }, [activeEditingElement, activeEditingNode, editing, toScreenBounds, viewport.zoom]);

  const palette =
    MINDMAP_PALETTES[scene.mindmap.palette] ?? MINDMAP_PALETTES.fresh;

  const connectors = useMemo(() => {
    const list: Array<{
      id: string;
      parent: MindmapLayoutNode;
      child: MindmapLayoutNode;
    }> = [];
    for (const node of scene.mindmap.nodes) {
      if (!node.parentId) continue;
      const parent = mindmapLayout.get(node.parentId);
      const child = mindmapLayout.get(node.id);
      if (parent && child) {
        list.push({ id: node.id, parent, child });
      }
    }
    return list;
  }, [mindmapLayout, scene.mindmap.nodes]);

  const patternStyle = useMemo<CSSProperties>(() => {
    const dotColor = isDark ? "rgba(185, 198, 191, 0.18)" : "rgba(63, 88, 75, 0.18)";
    const step = 24 * viewport.zoom;
    return {
      backgroundColor: isDark ? "#1d201f" : "#ffffff",
      backgroundImage: `radial-gradient(circle, ${dotColor} 1.1px, transparent 1.3px)`,
      backgroundSize: `${step}px ${step}px`,
      backgroundPosition: `${viewport.x}px ${viewport.y}px`,
    };
  }, [isDark, viewport.x, viewport.y, viewport.zoom]);

  const cursorClass =
    panning
      ? "is-panning"
      : tool === "hand" || spaceHeld
        ? "is-hand"
        : activeKind === "mindmap"
          ? "is-select"
          : connectionHint?.port && tool === "select"
            ? "is-port"
            : `tool-${tool}`;

  return (
    <div className="drawing-canvas-shell board-editor">
      <header className="drawing-canvas-bar">
        <div className="drawing-title-field">
          <span className="drawing-kind-badge">
            {activeKind === "mindmap" ? (
              <Network size={16} />
            ) : (
              <PenTool size={16} />
            )}
          </span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={activeKind === "mindmap" ? "未命名脑图" : "未命名画板"}
            aria-label="绘图标题"
            spellCheck={false}
          />
        </div>
        <div className="drawing-canvas-actions">
          <Segmented
            className="drawing-kind-switch"
            value={activeKind}
            onChange={(value) => switchKind(value as DrawingKind)}
            options={[
              {
                value: "board",
                label: (
                  <span className="drawing-kind-option">
                    <PenTool size={14} />
                    画板
                  </span>
                ),
              },
              {
                value: "mindmap",
                label: (
                  <span className="drawing-kind-option">
                    <Network size={14} />
                    脑图
                  </span>
                ),
              },
            ]}
          />
          <span className="drawing-bar-divider" />
          <button
            type="button"
            className="drawing-icon-button"
            disabled={!canUndo}
            onClick={undo}
            aria-label="撤销"
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="drawing-icon-button"
            disabled={!canRedo}
            onClick={redo}
            aria-label="重做"
            title="重做 (Ctrl+Shift+Z)"
          >
            <Redo2 size={16} />
          </button>
          <span className="drawing-bar-divider" />
          <button type="button" className="button" onClick={onCancel}>
            <X size={15} />
            取消
          </button>
          <button
            type="button"
            className="button primary"
            onClick={saveDrawing}
            disabled={saving}
          >
            <Check size={15} />
            {saving ? "正在保存…" : "完成"}
          </button>
        </div>
      </header>

      <div className="drawing-body">
        <div
          ref={stageRef}
          className={`drawing-stage ${cursorClass}`}
          style={patternStyle}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={handleStagePointerLeave}
          onDoubleClick={handleStageDoubleClick}
        >
          <svg ref={svgRef} className="drawing-svg">
            <g
              data-board-content
              transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}
              style={{ pointerEvents: "none" }}
            >
              {activeKind === "board" ? (
                <>
                  {scene.elements.map((element) => (
                    <BoardElementView key={element.id} element={element} />
                  ))}
                  {draftElement && (
                    <BoardElementView
                      key={draftElement.id}
                      element={draftElement}
                    />
                  )}
                </>
              ) : (
                <>
                  {connectors.map(({ id, parent, child }) => (
                    <MindmapConnector
                      key={`connector-${id}`}
                      parent={parent}
                      child={child}
                      color={
                        palette.branches[
                          child.branch % palette.branches.length
                        ]
                      }
                    />
                  ))}
                  {[...mindmapLayout.values()]
                    .sort((a, b) => a.depth - b.depth)
                    .map((node) => (
                      <MindmapNodeView
                        key={node.id}
                        node={node}
                        palette={palette}
                        dark={isDark}
                      />
                    ))}
                </>
              )}
            </g>
          </svg>

          {activeKind === "board" &&
            selectedBoardElement &&
            selectedBoardBounds && (
              <div
                className={`board-selection-frame ${
                  selectedBoardElement.type === "shape" ||
                  selectedBoardElement.type === "text"
                    ? "is-resizable"
                    : ""
                }`}
                style={toScreenBounds(selectedBoardBounds)}
              >
                {["nw", "ne", "sw", "se"].map((handle) => (
                  <button
                    key={handle}
                    type="button"
                    className={`board-resize-handle handle-${handle}`}
                    aria-label={`缩放 ${handle}`}
                    onPointerDown={(event) =>
                      startResize(
                        event as unknown as ReactPointerEvent<HTMLButtonElement>,
                        handle as "nw" | "ne" | "sw" | "se",
                      )
                    }
                  />
                ))}
              </div>
            )}

          {activeKind === "board" &&
            (snapGuides.length > 0 || visiblePortElements.length > 0) && (
              <div
                className="board-live-overlay"
                data-live-only
                aria-hidden="true"
              >
                {snapGuides.map((guide, index) => {
                  const style: CSSProperties =
                    guide.axis === "x"
                      ? {
                          left: guide.position * viewport.zoom + viewport.x,
                          top: guide.start * viewport.zoom + viewport.y,
                          height: Math.max(
                            1,
                            (guide.end - guide.start) * viewport.zoom,
                          ),
                        }
                      : {
                          top: guide.position * viewport.zoom + viewport.y,
                          left: guide.start * viewport.zoom + viewport.x,
                          width: Math.max(
                            1,
                            (guide.end - guide.start) * viewport.zoom,
                          ),
                        };
                  return (
                    <span
                      key={`guide-${guide.axis}-${guide.position}-${index}`}
                      className={`board-guide-line ${
                        guide.axis === "x" ? "is-vertical" : "is-horizontal"
                      } ${guide.kind === "canvas" ? "is-canvas" : ""}`}
                      style={style}
                    />
                  );
                })}
                {visiblePortElements.flatMap((element) =>
                  getConnectionPorts(element).map(({ port, point }) => {
                    const active =
                      connectionHint?.elementId === element.id &&
                      connectionHint.port === port;
                    const anchored =
                      draftElement?.type === "arrow" &&
                      draftElement.startBinding?.elementId === element.id &&
                      draftElement.startBinding.port === port;
                    return (
                      <span
                        key={`${element.id}-${port}`}
                        className={`board-connection-port ${
                          active ? "is-active" : ""
                        } ${anchored && !active ? "is-anchored" : ""}`}
                        style={{
                          left: point.x * viewport.zoom + viewport.x,
                          top: point.y * viewport.zoom + viewport.y,
                        }}
                      />
                    );
                  }),
                )}
              </div>
            )}

          {activeKind === "mindmap" && selectedMindNode && (
            <>
              <div
                className="mindmap-selection-ring"
                style={toScreenBounds(selectedMindNode)}
              />
              <div
                className="mindmap-quick-actions"
                style={{
                  left:
                    (selectedMindNode.x + selectedMindNode.width / 2) *
                      viewport.zoom +
                    viewport.x,
                  top:
                    (selectedMindNode.y + selectedMindNode.height) *
                      viewport.zoom +
                    viewport.y +
                    10,
                }}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => addMindNode("child")}
                  aria-label="添加子主题"
                  title="添加子主题 (Tab)"
                >
                  <Plus size={14} />
                </button>
                {selectedMindNode.depth > 0 && (
                  <button
                    type="button"
                    onClick={() => addMindNode("sibling")}
                    aria-label="添加同级主题"
                    title="添加同级主题 (Enter)"
                  >
                    <GitBranch size={14} />
                  </button>
                )}
                {selectedMindNode.depth > 0 && (
                  <button
                    type="button"
                    className="danger"
                    onClick={deleteSelection}
                    aria-label="删除主题"
                    title="删除主题 (Delete)"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </>
          )}

          {editing && editingStyle && (
            <textarea
              ref={textareaRef}
              className="board-inline-editor"
              style={editingStyle}
              value={editing.draft}
              spellCheck={false}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const next = {
                  ...editing,
                  draft: event.target.value,
                };
                editingRef.current = next;
                setEditing(next);
              }}
              onCompositionStart={() => {
                composingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                composingRef.current = false;
                const value = event.currentTarget.value;
                const next = editingRef.current
                  ? { ...editingRef.current, draft: value }
                  : null;
                if (next) {
                  editingRef.current = next;
                  setEditing(next);
                }
                if (pendingEditCommitRef.current) {
                  pendingEditCommitRef.current = false;
                  commitEditing(value);
                }
              }}
              onBlur={(event) => {
                if (composingRef.current) {
                  pendingEditCommitRef.current = true;
                  return;
                }
                commitEditing(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.nativeEvent.isComposing || event.keyCode === 229) {
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelEditing();
                  return;
                }
                const singleLine = editing.type === "node";
                if (
                  event.key === "Enter" &&
                  (singleLine
                    ? !event.shiftKey
                    : event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  commitEditing(event.currentTarget.value);
                }
              }}
            />
          )}
        </div>

        {activeKind === "board" ? (
          <>
            <div
              className="drawing-tool-rail board-tool-rail"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <ToolButton
                title="选择"
                shortcut="V"
                active={tool === "select"}
                onClick={() => setTool("select")}
              >
                <MousePointer2 size={18} />
              </ToolButton>
              <ToolButton
                title="抓手"
                shortcut="H"
                active={tool === "hand"}
                onClick={() => setTool("hand")}
              >
                <Hand size={18} />
              </ToolButton>
              <span className="drawing-tool-divider" />
              <ToolButton
                title="自由画笔"
                shortcut="P"
                active={tool === "pen"}
                onClick={() => setTool("pen")}
              >
                <PenTool size={18} />
              </ToolButton>
              <ToolButton
                title="矩形"
                shortcut="R"
                active={tool === "rect"}
                onClick={() => setTool("rect")}
              >
                <Square size={18} />
              </ToolButton>
              <ToolButton
                title="椭圆"
                shortcut="O"
                active={tool === "ellipse"}
                onClick={() => setTool("ellipse")}
              >
                <Circle size={18} />
              </ToolButton>
              <ToolButton
                title="菱形"
                shortcut="D"
                active={tool === "diamond"}
                onClick={() => setTool("diamond")}
              >
                <Diamond size={18} />
              </ToolButton>
              <ToolButton
                title="便签"
                shortcut="N"
                active={tool === "sticky"}
                onClick={() => setTool("sticky")}
              >
                <StickyNote size={18} />
              </ToolButton>
              <ToolButton
                title="文本"
                shortcut="T"
                active={tool === "text"}
                onClick={() => setTool("text")}
              >
                <Type size={18} />
              </ToolButton>
              <ToolButton
                title="箭头连线"
                shortcut="L"
                active={tool === "arrow"}
                onClick={() => setTool("arrow")}
              >
                <ArrowUpRight size={18} />
              </ToolButton>
              <span className="drawing-tool-divider" />
              <ToolButton
                title="删除所选"
                shortcut="Delete"
                disabled={!selection}
                onClick={deleteSelection}
              >
                <Trash2 size={18} />
              </ToolButton>
            </div>

            <div
              className="drawing-style-panel"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="drawing-style-section">
                <span className="drawing-style-label">描边</span>
                <div className="drawing-swatches">
                  {BOARD_STROKE_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`drawing-swatch ${
                        strokeColor === color ? "active" : ""
                      }`}
                      style={{ background: color }}
                      aria-label={`描边颜色 ${color}`}
                      title={color}
                      onClick={() => applyStrokeColor(color)}
                    />
                  ))}
                </div>
              </div>
              <div className="drawing-style-section">
                <span className="drawing-style-label">填充</span>
                <div className="drawing-swatches fill">
                  {BOARD_FILL_COLORS.map((color, index) => (
                    <button
                      key={color}
                      type="button"
                      className={`drawing-swatch ${
                        fillColor === color ? "active" : ""
                      } ${index === 0 ? "clear" : ""}`}
                      style={{
                        background:
                          index === 0 ? "var(--bg-elevated)" : color,
                      }}
                      aria-label={index === 0 ? "无填充" : `填充颜色 ${index}`}
                      title={index === 0 ? "无填充" : color}
                      onClick={() => applyFillColor(color)}
                    />
                  ))}
                </div>
              </div>
              <div className="drawing-style-section">
                <span className="drawing-style-label">粗细</span>
                <div className="drawing-widths">
                  {[1.8, 3, 5].map((width) => (
                    <button
                      key={width}
                      type="button"
                      className={`drawing-width-button ${
                        strokeWidth === width ? "active" : ""
                      }`}
                      onClick={() => applyStrokeWidth(width)}
                      aria-label={`线条粗细 ${width}`}
                      title={`${width}px`}
                    >
                      <span style={{ height: width }} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div
              className="drawing-tool-rail mindmap-tool-rail"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <ToolButton
                title="选择主题"
                shortcut="V"
                active={tool === "select"}
                onClick={() => setTool("select")}
              >
                <MousePointer2 size={18} />
              </ToolButton>
              <ToolButton
                title="抓手"
                shortcut="H"
                active={tool === "hand"}
                onClick={() => setTool("hand")}
              >
                <Hand size={18} />
              </ToolButton>
              <span className="drawing-tool-divider" />
              <ToolButton
                title="添加子主题"
                shortcut="Tab"
                onClick={() => addMindNode("child")}
              >
                <Plus size={18} />
              </ToolButton>
              <ToolButton
                title="添加同级主题"
                shortcut="Enter"
                onClick={() => addMindNode("sibling")}
              >
                <GitBranch size={18} />
              </ToolButton>
              <ToolButton
                title="删除所选"
                shortcut="Delete"
                disabled={!selection || (selection.type === "node" && selection.id === scene.mindmap.rootId)}
                onClick={deleteSelection}
              >
                <Trash2 size={18} />
              </ToolButton>
            </div>

            <div
              className="drawing-style-panel mindmap-style-panel"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="drawing-style-label">脑图配色</span>
              <div className="mindmap-palettes">
                {(Object.keys(MINDMAP_PALETTES) as MindmapPaletteId[]).map(
                  (paletteId) => {
                    const option = MINDMAP_PALETTES[paletteId];
                    return (
                      <button
                        key={paletteId}
                        type="button"
                        className={`mindmap-palette-card ${
                          scene.mindmap.palette === paletteId ? "active" : ""
                        }`}
                        onClick={() => setMindmapPalette(paletteId)}
                        aria-label={option.label}
                        title={option.label}
                      >
                        <span
                          style={{ background: option.root }}
                          className="mindmap-palette-root"
                        />
                        <span
                          style={{ background: option.branches[0] }}
                          className="mindmap-palette-branch first"
                        />
                        <span
                          style={{ background: option.branches[1] }}
                          className="mindmap-palette-branch second"
                        />
                      </button>
                    );
                  },
                )}
              </div>
              <p className="mindmap-hint">
                双击节点编辑 · Tab 子主题 · Enter 同级主题
              </p>
            </div>
          </>
        )}

        <div className="drawing-zoom-pill" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => zoomBy(0.86)}
            aria-label="缩小"
            title="缩小"
          >
            <ZoomOut size={15} />
          </button>
          <span>{getPercentWidth(viewport.zoom)}</span>
          <button
            type="button"
            onClick={() => zoomBy(1.16)}
            aria-label="放大"
            title="放大"
          >
            <ZoomIn size={15} />
          </button>
          <span className="drawing-zoom-divider" />
          <button
            type="button"
            onClick={fitView}
            aria-label="适应画布"
            title="适应画布"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
