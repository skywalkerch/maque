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
import { getStroke } from "perfect-freehand";
import {
  ArrowUpRight,
  Check,
  GitBranch,
  Hand,
  Maximize2,
  MousePointer2,
  Network,
  PenTool,
  Plus,
  Redo2,
  Shapes,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "../components/ui/icons";
import { uid } from "../lib/utils";
import { useActiveThemePalette } from "../theme/runtime";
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
  ARROW_LINE_STYLES,
  ARROW_MARKERS,
  BOARD_SHAPE_KINDS,
  BOARD_FILL_COLORS,
  BOARD_STROKE_COLORS,
  MINDMAP_PALETTES,
  STICKY_COLORS,
  cloneScene,
  exportSceneSvg,
  findArrowLabelAt,
  findNearestPointOnArrow,
  getArrowBendHandleInfo,
  getArrowBendHandlePoint,
  getArrowCurve,
  getArrowLabelBounds,
  getArrowLabelPoint,
  getArrowPointAt,
  getConnectionPorts,
  getElementBounds,
  getSceneBounds,
  hitTestElement,
  hitTestMindmap,
  layoutMindmap,
  parseBoardScene,
  reconcileArrowBindings,
  resizeElement,
  sceneIncludesMindmap,
  translateElement,
  type ArrowBinding,
  type ArrowElement,
  type ArrowLineStyle,
  type ArrowMarker,
  type BoardElement,
  type BoardScene,
  type BoardShapeKind,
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

function isBoardShapeTool(tool: BoardTool): tool is BoardShapeKind {
  return (BOARD_SHAPE_KINDS as readonly string[]).includes(tool);
}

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
      kind: "move-label";
      pointerId: number;
      id: string;
      start: Point;
      snapshot: BoardScene;
      changed: boolean;
    }
  | {
      kind: "bend-arrow";
      pointerId: number;
      id: string;
      start: Point;
      originalBend: number;
      bendFactor: number;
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
  variant?: "modal" | "inline";
  onCancel: () => void;
  onSave: (result: DrawingCanvasResult) => void;
  onChange?: (result: DrawingCanvasResult) => void;
  resultGetterRef?: { current: (() => DrawingCanvasResult) | null };
}

export interface DrawingCanvasResult {
    kind: DrawingKind;
    scene: string;
    svg: string;
    title: string;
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

const ARROW_MARKER_LABELS: Record<ArrowMarker, string> = {
  none: "无箭头",
  triangle: "实心箭头",
  open: "开口箭头",
  circle: "圆点",
  diamond: "菱形",
};

const ARROW_LINE_STYLE_LABELS: Record<ArrowLineStyle, string> = {
  solid: "实线",
  dashed: "虚线",
  dotted: "点线",
};

const ARROW_HEAD_SPREAD = Math.PI / 6.8;
const ARROW_HEAD_COS = Math.cos(ARROW_HEAD_SPREAD);
const ARROW_HEAD_SIN = Math.sin(ARROW_HEAD_SPREAD);

interface ArrowMarkerGeometry {
  key: "start" | "end";
  d: string;
  filled: boolean;
  strokeWidth?: number;
}

interface ArrowEndpointFrame {
  point: Point;
  outward: Point;
  perpendicular: Point;
}

function getArrowArcLength(element: ArrowElement) {
  let length = 0;
  let previous = getArrowPointAt(element, 0);
  for (let index = 1; index <= 24; index += 1) {
    const point = getArrowPointAt(element, index / 24);
    length += Math.hypot(point.x - previous.x, point.y - previous.y);
    previous = point;
  }
  return length;
}

function findArrowTrimParameter(
  element: ArrowElement,
  fromStart: boolean,
  distance: number,
) {
  if (distance <= 0.001) return fromStart ? 0 : 1;
  const curve = getArrowCurve(element);
  if (Math.abs(curve.bend) < 0.001) {
    const chordLength = Math.hypot(
      curve.end.x - curve.start.x,
      curve.end.y - curve.start.y,
    );
    if (chordLength <= 0.001) return fromStart ? 0 : 1;
    const fraction = Math.min(0.38, distance / chordLength);
    return fromStart ? fraction : 1 - fraction;
  }
  const target = Math.min(distance, getArrowArcLength(element) * 0.38);
  if (target <= 0.001) return fromStart ? 0 : 1;
  const endpoint = fromStart ? curve.start : curve.end;
  const steps = 36;
  let previousT = fromStart ? 0 : 1;
  let previousDistance = 0;
  for (let index = 1; index <= steps; index += 1) {
    const t = fromStart ? index / steps : 1 - index / steps;
    const point = getArrowPointAt(element, t);
    const distanceFromEnd = Math.hypot(
      point.x - endpoint.x,
      point.y - endpoint.y,
    );
    if (distanceFromEnd >= target) {
      const span = distanceFromEnd - previousDistance;
      const ratio = span > 0.001 ? (target - previousDistance) / span : 1;
      return previousT + (t - previousT) * Math.min(1, Math.max(0, ratio));
    }
    previousT = t;
    previousDistance = distanceFromEnd;
  }
  return fromStart ? 0.38 : 0.62;
}

function getArrowEndpointFrame(
  element: ArrowElement,
  at: "start" | "end",
): ArrowEndpointFrame {
  const curve = getArrowCurve(element);
  const chordX = curve.end.x - curve.start.x;
  const chordY = curve.end.y - curve.start.y;
  const chordLength = Math.hypot(chordX, chordY);
  const fallbackX = chordLength > 0.001 ? chordX / chordLength : 1;
  const fallbackY = chordLength > 0.001 ? chordY / chordLength : 0;
  const rawX =
    at === "start"
      ? curve.control.x - curve.start.x
      : curve.end.x - curve.control.x;
  const rawY =
    at === "start"
      ? curve.control.y - curve.start.y
      : curve.end.y - curve.control.y;
  const rawLength = Math.hypot(rawX, rawY);
  let outwardX = rawLength > 0.001 ? rawX / rawLength : fallbackX;
  let outwardY = rawLength > 0.001 ? rawY / rawLength : fallbackY;
  if (at === "start") {
    outwardX = -outwardX;
    outwardY = -outwardY;
  }
  return {
    point: at === "start" ? curve.start : curve.end,
    outward: { x: outwardX, y: outwardY },
    perpendicular: { x: -outwardY, y: outwardX },
  };
}

function getArrowMarkerGeometry(
  marker: ArrowMarker,
  frame: ArrowEndpointFrame,
  size: number,
  width: number,
): Omit<ArrowMarkerGeometry, "key"> | null {
  if (marker === "none") return null;
  const { point, outward, perpendicular } = frame;
  const baseCenter = {
    x: point.x - outward.x * size * ARROW_HEAD_COS,
    y: point.y - outward.y * size * ARROW_HEAD_COS,
  };
  const wing = size * ARROW_HEAD_SIN;
  const wingA = {
    x: baseCenter.x + perpendicular.x * wing,
    y: baseCenter.y + perpendicular.y * wing,
  };
  const wingB = {
    x: baseCenter.x - perpendicular.x * wing,
    y: baseCenter.y - perpendicular.y * wing,
  };
  if (marker === "triangle") {
    return {
      d: `M ${point.x} ${point.y} L ${wingA.x} ${wingA.y} L ${wingB.x} ${wingB.y} Z`,
      filled: true,
    };
  }
  if (marker === "open") {
    return {
      d: `M ${wingA.x} ${wingA.y} L ${point.x} ${point.y} L ${wingB.x} ${wingB.y}`,
      filled: false,
      strokeWidth: Math.max(1.6, width * 0.9),
    };
  }
  if (marker === "circle") {
    const radius = Math.max(3.2, width * 1.35, size * 0.24);
    const cx = point.x - outward.x * radius;
    const cy = point.y - outward.y * radius;
    return {
      d: `M ${cx - radius} ${cy} A ${radius} ${radius} 0 1 0 ${
        cx + radius
      } ${cy} A ${radius} ${radius} 0 1 0 ${cx - radius} ${cy} Z`,
      filled: true,
    };
  }
  const along = size * 0.34;
  const across = size * 0.26;
  const center = {
    x: point.x - outward.x * along,
    y: point.y - outward.y * along,
  };
  const back = {
    x: point.x - outward.x * along * 2,
    y: point.y - outward.y * along * 2,
  };
  const sideA = {
    x: center.x + perpendicular.x * across,
    y: center.y + perpendicular.y * across,
  };
  const sideB = {
    x: center.x - perpendicular.x * across,
    y: center.y - perpendicular.y * across,
  };
  return {
    d: `M ${point.x} ${point.y} L ${sideA.x} ${sideA.y} L ${back.x} ${back.y} L ${sideB.x} ${sideB.y} Z`,
    filled: true,
  };
}

function getArrowMarkerTrimDistance(
  marker: ArrowMarker,
  size: number,
  width: number,
) {
  if (marker === "none") return 0;
  if (marker === "open") return width * 0.45;
  if (marker === "triangle") return size * ARROW_HEAD_COS * 0.96;
  if (marker === "circle") {
    return Math.max(3.2, width * 1.35, size * 0.24) * 1.5;
  }
  return size * 0.68;
}

function getArrowDashArray(
  lineStyle: ArrowLineStyle | undefined,
  width: number,
) {
  if (lineStyle === "dashed") {
    const dash = Number(Math.max(8, width * 3.2).toFixed(2));
    const gap = Number(Math.max(5, width * 2.1).toFixed(2));
    return `${dash} ${gap}`;
  }
  if (lineStyle === "dotted") {
    const dash = Number(Math.max(0.6, width * 0.45).toFixed(2));
    const gap = Number(Math.max(4.5, width * 1.8).toFixed(2));
    return `${dash} ${gap}`;
  }
  return undefined;
}

function getArrowRenderPath(element: ArrowElement) {
  const curve = getArrowCurve(element);
  const { start, control, end, bend } = curve;
  const size = Math.max(15, element.width * 5.2);
  const startMarker = element.startMarker ?? "none";
  const endMarker = element.endMarker ?? "triangle";
  const startDistance = getArrowMarkerTrimDistance(
    startMarker,
    size,
    element.width,
  );
  const endDistance = getArrowMarkerTrimDistance(
    endMarker,
    size,
    element.width,
  );
  let startT = findArrowTrimParameter(element, true, startDistance);
  let endT = findArrowTrimParameter(element, false, endDistance);
  if (endT - startT < 0.02) {
    startT = 0;
    endT = 1;
  }
  const lineStart = getArrowPointAt(element, startT);
  const lineEnd = getArrowPointAt(element, endT);
  let line: string;
  if (Math.abs(bend) < 0.001) {
    line = `M ${lineStart.x} ${lineStart.y} L ${lineEnd.x} ${lineEnd.y}`;
  } else {
    const span = endT - startT;
    const secondX = start.x - 2 * control.x + end.x;
    const secondY = start.y - 2 * control.y + end.y;
    const lineControlX =
      (lineStart.x + lineEnd.x - span * span * secondX) / 2;
    const lineControlY =
      (lineStart.y + lineEnd.y - span * span * secondY) / 2;
    line = `M ${lineStart.x} ${lineStart.y} Q ${lineControlX} ${lineControlY} ${lineEnd.x} ${lineEnd.y}`;
  }
  const markers: ArrowMarkerGeometry[] = [];
  const startShape = getArrowMarkerGeometry(
    startMarker,
    getArrowEndpointFrame(element, "start"),
    size,
    element.width,
  );
  if (startShape) markers.push({ key: "start", ...startShape });
  const endShape = getArrowMarkerGeometry(
    endMarker,
    getArrowEndpointFrame(element, "end"),
    size,
    element.width,
  );
  if (endShape) markers.push({ key: "end", ...endShape });
  return {
    line,
    dashArray: getArrowDashArray(element.lineStyle, element.width),
    markers,
  };
}

function ArrowMarkerPreview({
  marker,
  side,
}: {
  marker: ArrowMarker;
  side: "start" | "end";
}) {
  const lineEnd =
    marker === "none"
      ? 24
      : marker === "open"
        ? 23
        : marker === "triangle"
          ? 17.5
          : marker === "circle"
            ? 17
            : 16;
  return (
    <svg viewBox="0 0 28 18" aria-hidden="true">
      <g transform={side === "start" ? "translate(28 0) scale(-1 1)" : undefined}>
        <line
          x1="3"
          y1="9"
          x2={lineEnd}
          y2="9"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {marker === "triangle" ? (
          <path d="M 25 9 L 17.5 4 L 17.5 14 Z" fill="currentColor" />
        ) : null}
        {marker === "open" ? (
          <path
            d="M 18 4 L 25 9 L 18 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {marker === "circle" ? (
          <circle cx="20.5" cy="9" r="3.5" fill="currentColor" />
        ) : null}
        {marker === "diamond" ? (
          <path d="M 25 9 L 21 4.8 L 16 9 L 21 13.2 Z" fill="currentColor" />
        ) : null}
      </g>
    </svg>
  );
}

function ArrowLineStylePreview({ lineStyle }: { lineStyle: ArrowLineStyle }) {
  const dashArray =
    lineStyle === "dashed" ? "5 3.6" : lineStyle === "dotted" ? "0.6 3.2" : undefined;
  return (
    <svg viewBox="0 0 40 16" aria-hidden="true">
      <line
        x1="4"
        y1="8"
        x2="36"
        y2="8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={dashArray}
      />
    </svg>
  );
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

function ShapeGeometry({ element }: { element: ShapeElement }) {
  const { x, y, width, height, shape, fill, stroke, strokeWidth } = element;
  if (shape === "ellipse") {
    return (
      <ellipse
        cx={x + width / 2}
        cy={y + height / 2}
        rx={width / 2}
        ry={height / 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }
  if (shape === "diamond") {
    return (
      <polygon
        points={`${x + width / 2},${y} ${x + width},${y + height / 2} ${
          x + width / 2
        },${y + height} ${x},${y + height / 2}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    );
  }
  if (shape === "parallelogram") {
    const offset = Math.min(28, width * 0.18);
    return (
      <polygon
        points={`${x + offset},${y} ${x + width},${y} ${
          x + width - offset
        },${y + height} ${x},${y + height}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    );
  }
  if (shape === "hexagon") {
    const inset = Math.min(26, width * 0.2);
    return (
      <polygon
        points={`${x + inset},${y} ${x + width - inset},${y} ${
          x + width
        },${y + height / 2} ${x + width - inset},${y + height} ${
          x + inset
        },${y + height} ${x},${y + height / 2}`}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    );
  }
  if (shape === "cylinder") {
    const ry = Math.min(14, height * 0.18);
    const body = `M ${x} ${y + ry} A ${width / 2} ${ry} 0 0 1 ${
      x + width
    } ${y + ry} L ${x + width} ${y + height - ry} A ${width / 2} ${ry} 0 0 1 ${
      x
    } ${y + height - ry} Z`;
    return (
      <g>
        <path
          d={body}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <ellipse
          cx={x + width / 2}
          cy={y + ry}
          rx={width / 2}
          ry={ry}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </g>
    );
  }
  if (shape === "document") {
    const wave = Math.min(14, height * 0.16);
    const d = `M ${x} ${y} H ${x + width} V ${y + height - wave} C ${
      x + width * 0.76
    } ${y + height + wave * 0.5}, ${x + width * 0.58} ${
      y + height - wave * 1.2
    }, ${x + width * 0.4} ${y + height - wave * 0.35} C ${
      x + width * 0.26
    } ${y + height + wave * 0.25}, ${x + width * 0.12} ${
      y + height - wave * 0.2
    }, ${x} ${y + height} Z`;
    return (
      <path
        d={d}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    );
  }
  const rx =
    shape === "sticky" ? 6 : shape === "roundRect" ? Math.min(20, height * 0.3) : 4;
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={rx}
      fill={fill}
      stroke={stroke}
      strokeWidth={shape === "sticky" ? 1.2 : strokeWidth}
    />
  );
}

function BoardElementView({
  element,
  dark = false,
  selected = false,
}: {
  element: BoardElement;
  dark?: boolean;
  selected?: boolean;
}) {
  if (element.type === "freehand") {
    return <FreehandElementView element={element} />;
  }
  if (element.type === "arrow") {
    const arrow = getArrowRenderPath(element);
    const labelBounds = getArrowLabelBounds(element);
    return (
      <g>
        {selected ? (
          <>
            <path
              data-live-only
              d={arrow.line}
              fill="none"
              stroke="#3975e8"
              strokeOpacity="0.22"
              strokeWidth={element.width + 7}
              strokeLinecap="round"
            />
            {arrow.markers.map((marker) => (
              <path
                key={`halo-${marker.key}`}
                data-live-only
                d={marker.d}
                fill="none"
                stroke="#3975e8"
                strokeOpacity="0.22"
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </>
        ) : null}
        <path
          d={arrow.line}
          fill="none"
          stroke={element.color}
          strokeWidth={element.width}
          strokeLinecap="round"
          strokeDasharray={arrow.dashArray}
        />
        {arrow.markers.map((marker) =>
          marker.filled ? (
            <path
              key={`marker-${marker.key}`}
              d={marker.d}
              fill={element.color}
              stroke="none"
            />
          ) : (
            <path
              key={`marker-${marker.key}`}
              d={marker.d}
              fill="none"
              stroke={element.color}
              strokeWidth={marker.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
        )}
        {labelBounds ? (
          <foreignObject
            x={labelBounds.x}
            y={labelBounds.y}
            width={labelBounds.width}
            height={labelBounds.height}
          >
            <div
              className="board-arrow-label"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: "100%",
                boxSizing: "border-box",
                padding: "0 6px",
                borderRadius: 6,
                background: dark ? "#1d201f" : "#ffffff",
                color: dark ? "#eef2f0" : "#2f353c",
                fontFamily: BOARD_FONT,
                fontSize: 12.5,
                fontWeight: 520,
                lineHeight: 1.2,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {element.text}
            </div>
          </foreignObject>
        ) : null}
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
          fontWeight={500}
          align="left"
          padding={4}
        />
      </foreignObject>
    );
  }

  const { x, y, width, height, shape } = element;
  const sticky = shape === "sticky";
  const textPadding =
    sticky
      ? 16
      : shape === "diamond"
        ? 28
        : shape === "parallelogram" || shape === "hexagon"
          ? 24
          : shape === "cylinder"
            ? 18
            : shape === "document"
              ? 16
              : 12;

  return (
    <g>
      <ShapeGeometry element={element} />
      {element.text ? (
        <foreignObject x={x} y={y} width={width} height={height}>
          <NodeText
            text={element.text}
            color={sticky ? "#3c3827" : dark ? "#e8ecea" : "#30343b"}
            fontSize={sticky ? 15.5 : 15.5}
            fontWeight={500}
            align={sticky ? "left" : "center"}
            vertical={sticky ? "top" : "center"}
            padding={textPadding}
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
  const startX = parent.x + parent.width;
  const startY =
    parent.depth === 0
      ? parent.y + parent.height / 2
      : parent.y + parent.height - 4;
  const endX = child.x;
  const endY = child.y + child.height - 4;
  const distance = Math.max(28, Math.abs(endX - startX) * 0.5);
  const c1x = startX + distance;
  const c2x = endX - distance;
  return (
    <path
      d={`M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`}
      fill="none"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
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
  if (isRoot) {
    return (
      <g>
        <rect
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          rx={12}
          fill={dark ? "#2b3030" : palette.root}
          stroke={dark ? "rgba(255, 255, 255, 0.08)" : "transparent"}
          strokeWidth={1}
        />
        <foreignObject
          x={node.x + 10}
          y={node.y}
          width={node.width - 20}
          height={node.height}
        >
          <NodeText
            text={node.text}
            color={dark ? "#f1f3f5" : palette.rootText}
            fontSize={15.5}
            fontWeight={620}
            padding={6}
          />
        </foreignObject>
      </g>
    );
  }
  const underlineY = node.y + node.height - 4;
  return (
    <g>
      <line
        x1={node.x}
        y1={underlineY}
        x2={node.x + node.width}
        y2={underlineY}
        stroke={branchColor}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <foreignObject
        x={node.x + 2}
        y={node.y}
        width={node.width - 4}
        height={node.height - 6}
      >
        <NodeText
          text={node.text}
          color={dark ? "#eef2f0" : "#2f353c"}
          fontSize={14.5}
          fontWeight={500}
          padding={4}
        />
      </foreignObject>
    </g>
  );
}

const SHAPE_PICKER_GROUPS: Record<
  "basic" | "flow",
  Array<{ shape: BoardShapeKind; label: string }>
> = {
  basic: [
    { shape: "rect", label: "矩形" },
    { shape: "roundRect", label: "圆角矩形" },
    { shape: "ellipse", label: "椭圆" },
    { shape: "diamond", label: "菱形" },
    { shape: "parallelogram", label: "平行四边形" },
    { shape: "hexagon", label: "六边形" },
    { shape: "sticky", label: "便签" },
  ],
  flow: [
    { shape: "roundRect", label: "开始 / 结束" },
    { shape: "rect", label: "处理" },
    { shape: "diamond", label: "判断" },
    { shape: "parallelogram", label: "输入 / 输出" },
    { shape: "hexagon", label: "准备" },
    { shape: "cylinder", label: "数据存储" },
    { shape: "document", label: "文档" },
  ],
};

function ShapeGlyph({
  shape,
  size = 22,
}: {
  shape: BoardShapeKind;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shape === "rect" && (
        <rect x="4" y="6" width="16" height="12" rx="1.2" />
      )}
      {shape === "roundRect" && (
        <rect x="4" y="6" width="16" height="12" rx="4" />
      )}
      {shape === "ellipse" && <ellipse cx="12" cy="12" rx="8" ry="6" />}
      {shape === "diamond" && <polygon points="12,3.5 20.5,12 12,20.5 3.5,12" />}
      {shape === "parallelogram" && (
        <polygon points="7,6 21,6 17,18 3,18" />
      )}
      {shape === "hexagon" && (
        <polygon points="7,5 17,5 21,12 17,19 7,19 3,12" />
      )}
      {shape === "cylinder" && (
        <>
          <ellipse cx="12" cy="6.6" rx="6.4" ry="2.6" />
          <path d="M5.6 6.6v10.2c0 1.4 2.9 2.6 6.4 2.6s6.4-1.2 6.4-2.6V6.6" />
        </>
      )}
      {shape === "document" && (
        <path d="M5 4.5h14v13.2c-1.5.4-2.7-.9-4.3-.4-1.7.5-2.6 1.8-4.2 1.1-1.9-.8-3.1.4-5.5-.3z" />
      )}
      {shape === "sticky" && (
        <>
          <path d="M5 4.5h14v9.5l-4.5 5H5z" />
          <path d="M14.5 19v-5H19" />
        </>
      )}
    </svg>
  );
}

function ShapePicker({
  activeShape,
  tab,
  onTabChange,
  onPick,
}: {
  activeShape: BoardShapeKind | null;
  tab: "basic" | "flow";
  onTabChange: (tab: "basic" | "flow") => void;
  onPick: (shape: BoardShapeKind) => void;
}) {
  const items = SHAPE_PICKER_GROUPS[tab];
  return (
    <div
      className="shape-picker"
      role="dialog"
      aria-label="选择图形"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="shape-picker-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "basic"}
          className={tab === "basic" ? "active" : ""}
          onClick={() => onTabChange("basic")}
        >
          基础图形
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "flow"}
          className={tab === "flow" ? "active" : ""}
          onClick={() => onTabChange("flow")}
        >
          流程图
        </button>
      </div>
      <div className="shape-picker-grid">
        {items.map(({ shape, label }) => (
          <button
            key={`${tab}-${shape}`}
            type="button"
            className={activeShape === shape ? "active" : ""}
            title={label}
            aria-label={label}
            onClick={() => onPick(shape)}
          >
            <ShapeGlyph shape={shape} />
          </button>
        ))}
      </div>
    </div>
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
  const elements = reconcileArrowBindings(scene.elements);
  return elements === scene.elements ? scene : { ...scene, elements };
}

export default function DrawingCanvas({
  scene: initialSceneRaw,
  title: initialTitle,
  kind: initialKind,
  theme,
  variant = "modal",
  onCancel,
  onSave,
  onChange,
  resultGetterRef,
}: DrawingCanvasProps) {
  const activeTheme = useActiveThemePalette();
  const [scene, setScene] = useState<BoardScene>(() =>
    parseBoardScene(initialSceneRaw, initialKind, initialTitle),
  );
  const [title, setTitle] = useState(initialTitle || "未命名画布");
  const [tool, setTool] = useState<BoardTool>("select");
  const [strokeColor, setStrokeColor] = useState(() =>
    theme === "dark"
      ? activeTheme.tokens.textPrimary
      : BOARD_STROKE_COLORS[0],
  );
  const [fillColor, setFillColor] = useState(BOARD_FILL_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [arrowStartMarker, setArrowStartMarker] =
    useState<ArrowMarker>("none");
  const [arrowEndMarker, setArrowEndMarker] =
    useState<ArrowMarker>("triangle");
  const [arrowLineStyle, setArrowLineStyle] =
    useState<ArrowLineStyle>("solid");
  const [selection, setSelection] = useState<Selection>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [draftElement, setDraftElement] = useState<BoardElement | null>(null);
  const [shapePickerOpen, setShapePickerOpen] = useState(false);
  const [shapePickerTab, setShapePickerTab] = useState<"basic" | "flow">(
    "basic",
  );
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
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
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
  const lastChangeSignatureRef = useRef<string | null>(null);
  const lastEmittedSceneRef = useRef<string | null>(null);

  sceneRef.current = scene;
  viewportRef.current = viewport;
  draftRef.current = draftElement;
  editingRef.current = editing;
  spaceHeldRef.current = spaceHeld;

  const isDark = theme === "dark";
  const inline = variant === "inline";
  const showMindmap = sceneIncludesMindmap(scene);
  const activeShape = isBoardShapeTool(tool) ? tool : null;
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

  const applyArrowMarker = useCallback(
    (side: "start" | "end", marker: ArrowMarker) => {
      if (side === "start") setArrowStartMarker(marker);
      else setArrowEndMarker(marker);
      if (!selection || selection.type !== "element") return;
      updateSelectedElement((element) => {
        if (element.type !== "arrow") return element;
        const next: ArrowElement = { ...element };
        if (side === "start") {
          if (marker === "none") delete next.startMarker;
          else next.startMarker = marker;
        } else if (marker === "triangle") {
          delete next.endMarker;
        } else {
          next.endMarker = marker;
        }
        return next;
      });
    },
    [selection, updateSelectedElement],
  );

  const applyArrowLineStyle = useCallback(
    (lineStyle: ArrowLineStyle) => {
      setArrowLineStyle(lineStyle);
      if (!selection || selection.type !== "element") return;
      updateSelectedElement((element) => {
        if (element.type !== "arrow") return element;
        const next: ArrowElement = { ...element };
        if (lineStyle === "solid") delete next.lineStyle;
        else next.lineStyle = lineStyle;
        return next;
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
          if (
            element &&
            (element.type === "shape" ||
              element.type === "text" ||
              element.type === "arrow")
          ) {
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
            (element.type === "shape" ||
              element.type === "text" ||
              element.type === "arrow")
              ? { ...element, text: draft }
              : element,
          ),
        };
        changed = current.elements.some(
          (element) =>
            element.id === currentEditing.id &&
            (element.type === "shape" ||
              element.type === "text" ||
              element.type === "arrow") &&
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
      const text = "新建节点";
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

  const activateMindmap = useCallback(() => {
    const current = sceneRef.current;
    setShapePickerOpen(false);
    if (!sceneIncludesMindmap(current)) {
      setSceneWithHistory((previous) => ({
        ...previous,
        kind: "mindmap",
      }));
      setSelection({ type: "node", id: current.mindmap.rootId });
      setTool("select");
      setSnapGuides([]);
      setConnectionHint(null);
      setEditing(null);
      return;
    }
    addMindNode("child");
  }, [addMindNode, setSceneWithHistory]);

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
    const exported = exportSceneSvg(
      svgRef.current,
      current,
      theme,
      activeTheme.tokens.boardBg,
    );
    onSave({
      kind: sceneIncludesMindmap(current) ? "mindmap" : "board",
      scene: JSON.stringify(current),
      svg: exported,
      title: title.trim() || "未命名画布",
    });
  }, [activeTheme, onSave, saving, theme, title]);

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
          text: "",
          labelT: 0.5,
          ...(arrowStartMarker !== "none"
            ? { startMarker: arrowStartMarker }
            : {}),
          ...(arrowEndMarker !== "triangle"
            ? { endMarker: arrowEndMarker }
            : {}),
          ...(arrowLineStyle !== "solid"
            ? { lineStyle: arrowLineStyle }
            : {}),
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
      if (interaction.kind === "bend-arrow") {
        const currentArrow = currentElements.find(
          (element): element is ArrowElement =>
            element.id === interaction.id && element.type === "arrow",
        );
        if (!currentArrow) return;
        const { normal } = getArrowCurve(currentArrow);
        const delta =
          (world.x - interaction.start.x) * normal.x +
          (world.y - interaction.start.y) * normal.y;
        const bend = Math.max(
          -4000,
          Math.min(
            4000,
            interaction.originalBend + delta / interaction.bendFactor,
          ),
        );
        if (
          !interaction.changed &&
          Math.abs(bend - interaction.originalBend) * zoom < 1.2
        ) {
          return;
        }
        interaction.changed = true;
        updateSceneLive((previous) => ({
          ...previous,
          elements: previous.elements.map((element) =>
            element.id === interaction.id && element.type === "arrow"
              ? { ...element, bend: Math.abs(bend) < 0.001 ? undefined : bend }
              : element,
          ),
        }));
        return;
      }
      if (interaction.kind === "move-label") {
        const currentArrow = sceneRef.current.elements.find(
          (element): element is ArrowElement =>
            element.id === interaction.id && element.type === "arrow",
        );
        if (!currentArrow) return;
        const dx = currentArrow.endX - currentArrow.startX;
        const dy = currentArrow.endY - currentArrow.startY;
        const lengthSquared = dx * dx + dy * dy || 1;
        const nearest = findNearestPointOnArrow(currentArrow, world);
        const labelT = Math.min(0.96, Math.max(0.04, nearest.t));
        if (
          !interaction.changed &&
          Math.abs(labelT - currentArrow.labelT) *
            Math.sqrt(lengthSquared) *
            zoom <
            2
        ) {
          return;
        }
        interaction.changed = true;
        updateSceneLive((previous) => ({
          ...previous,
          elements: previous.elements.map((element) =>
            element.id === interaction.id && element.type === "arrow"
              ? { ...element, labelT }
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
      arrowEndMarker,
      arrowLineStyle,
      arrowStartMarker,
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
        (interaction.kind === "move" ||
          interaction.kind === "resize" ||
          interaction.kind === "move-label" ||
          interaction.kind === "bend-arrow") &&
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
    if (inline) {
      event.stopPropagation();
      stageRef.current?.focus({ preventScroll: true });
    }
    if (shapePickerOpen) setShapePickerOpen(false);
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
    if (tool === "select") {
      const labelArrow = findArrowLabelAt(current.elements, world);
      if (labelArrow) {
        setSelection({ type: "element", id: labelArrow.id });
        beginInteraction({
          kind: "move-label",
          pointerId: event.pointerId,
          id: labelArrow.id,
          start: world,
          snapshot: cloneScene(current),
          changed: false,
        });
        return;
      }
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
    if (isBoardShapeTool(tool)) {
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
    if (hit) {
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
      return;
    }
    if (showMindmap) {
      const nodeHit = hitTestMindmap(mindmapLayout, world);
      if (nodeHit) {
        setSelection({ type: "node", id: nodeHit.id });
        return;
      }
    }
    setSelection(null);
  };

  const handleStagePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if (interactionRef.current || editingRef.current) return;
    if (tool === "hand" || spaceHeld || (tool !== "select" && tool !== "arrow")) {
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

  const resetArrowBend = (id: string) => {
    const arrow = sceneRef.current.elements.find(
      (element): element is ArrowElement =>
        element.id === id && element.type === "arrow",
    );
    if (!arrow || arrow.bend === undefined) return;
    setSceneWithHistory((previous) => ({
      ...previous,
      elements: previous.elements.map((element) => {
        if (element.id !== id || element.type !== "arrow") return element;
        const next: ArrowElement = { ...element };
        delete next.bend;
        return next;
      }),
    }));
  };

  const handleStageDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (inline) event.stopPropagation();
    const world = toWorld(event.clientX, event.clientY);
    if (tool === "select" && selection?.type === "element") {
      const selectedArrow = sceneRef.current.elements.find(
        (element): element is ArrowElement =>
          element.id === selection.id && element.type === "arrow",
      );
      if (selectedArrow) {
        const handlePoint = getArrowBendHandlePoint(selectedArrow);
        if (
          Math.hypot(world.x - handlePoint.x, world.y - handlePoint.y) *
            viewportRef.current.zoom <=
          12
        ) {
          resetArrowBend(selectedArrow.id);
          return;
        }
      }
    }
    const hit = hitTestElement(sceneRef.current.elements, world);
    if (
      hit &&
      (hit.type === "shape" ||
        hit.type === "text" ||
        hit.type === "arrow")
    ) {
      startEditing("element", hit.id, cloneScene(sceneRef.current));
      return;
    }
    if (showMindmap) {
      const nodeHit = hitTestMindmap(mindmapLayout, world);
      if (nodeHit) {
        startEditing("node", nodeHit.id, cloneScene(sceneRef.current));
      }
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

  const startArrowBend = (
    event: ReactPointerEvent<HTMLButtonElement>,
    arrow: ArrowElement,
  ) => {
    event.stopPropagation();
    event.preventDefault();
    updateSnapGuides([]);
    updateConnectionHint(null);
    const { t } = getArrowBendHandleInfo(arrow);
    beginInteraction({
      kind: "bend-arrow",
      pointerId: event.pointerId,
      id: arrow.id,
      start: toWorld(event.clientX, event.clientY),
      originalBend: arrow.bend ?? 0,
      bendFactor: Math.max(0.12, 4 * t * (1 - t)),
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
      setStageSize((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
      if (width < 10 || height < 10 || initializedViewportRef.current) return;
      initializedViewportRef.current = true;
      if (getSceneBounds(sceneRef.current)) {
        fitView();
      } else {
        setViewportState({ x: width / 2, y: height / 2, zoom: 1 });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [fitView, inline, setViewportState]);

  useEffect(() => {
    if (!inline) return;
    if (initialSceneRaw === lastEmittedSceneRef.current) return;
    const parsed = parseBoardScene(initialSceneRaw, initialKind, initialTitle);
    if (JSON.stringify(parsed) === JSON.stringify(sceneRef.current)) return;
    sceneRef.current = parsed;
    setScene(parsed);
    restoreSelectionForScene(parsed);
    editingRef.current = null;
    setEditing(null);
  }, [
    initialKind,
    initialSceneRaw,
    initialTitle,
    inline,
    restoreSelectionForScene,
  ]);

  useEffect(() => {
    if (!onChange) return;
    const signature = `${title}\u0000${JSON.stringify(scene)}`;
    if (lastChangeSignatureRef.current === null) {
      lastChangeSignatureRef.current = signature;
      return;
    }
    if (lastChangeSignatureRef.current === signature) return;
    const timer = window.setTimeout(() => {
      lastChangeSignatureRef.current = signature;
      const current = syncSceneBindings(sceneRef.current);
      const sceneString = JSON.stringify(current);
      lastEmittedSceneRef.current = sceneString;
      onChange({
        kind: sceneIncludesMindmap(current) ? "mindmap" : "board",
        scene: sceneString,
        svg: exportSceneSvg(
          svgRef.current,
          current,
          theme,
          activeTheme.tokens.boardBg,
        ),
        title: title.trim() || "未命名画布",
      });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [activeTheme, onChange, scene, theme, title]);

  useEffect(() => {
    if (!resultGetterRef) return;
    resultGetterRef.current = () => {
      const current = syncSceneBindings(sceneRef.current);
      const sceneString = JSON.stringify(current);
      lastEmittedSceneRef.current = sceneString;
      return {
        kind: sceneIncludesMindmap(current) ? "mindmap" : "board",
        scene: sceneString,
        svg: exportSceneSvg(
          svgRef.current,
          current,
          theme,
          activeTheme.tokens.boardBg,
        ),
        title: title.trim() || "未命名画布",
      };
    };
    return () => {
      resultGetterRef.current = null;
    };
  }, [activeTheme, resultGetterRef, theme, title]);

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
    if (
      editing.draft === "" ||
      editing.draft === "新建节点" ||
      editing.draft === "中心主题"
    ) {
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
      if (inline) {
        const active = document.activeElement;
        if (!active || !shellRef.current?.contains(active)) return;
      }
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
      if (
        !inline &&
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "s"
      ) {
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
        if (shapePickerOpen) {
          setShapePickerOpen(false);
        } else if (interactionRef.current) {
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
      if (showMindmap && selection?.type === "node") {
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
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        const nextTool = boardShortcuts[event.key.toLowerCase()];
        if (nextTool) {
          event.preventDefault();
          setShapePickerOpen(false);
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
  }, [inline, selection, shapePickerOpen, showMindmap, tool]);

  const selectedBoardElement = useMemo(() => {
    if (!selection || selection.type !== "element") return null;
    return scene.elements.find((element) => element.id === selection.id) ?? null;
  }, [scene.elements, selection]);

  const selectedBoardBounds = useMemo(
    () => (selectedBoardElement ? getElementBounds(selectedBoardElement) : null),
    [selectedBoardElement],
  );
  const selectedArrow =
    selectedBoardElement?.type === "arrow" ? selectedBoardElement : null;
  const showArrowStyleOptions =
    Boolean(selectedArrow) || (!selectedBoardElement && tool === "arrow");
  const activeArrowStartMarker = selectedArrow?.startMarker ?? arrowStartMarker;
  const activeArrowEndMarker = selectedArrow?.endMarker ?? arrowEndMarker;
  const activeArrowLineStyle = selectedArrow?.lineStyle ?? arrowLineStyle;
  const activeStrokeColor =
    selectedBoardElement?.type === "shape"
      ? selectedBoardElement.stroke
      : selectedBoardElement?.type === "arrow" ||
          selectedBoardElement?.type === "freehand" ||
          selectedBoardElement?.type === "text"
        ? selectedBoardElement.color
        : strokeColor;
  const activeStrokeWidth =
    selectedBoardElement?.type === "shape"
      ? selectedBoardElement.strokeWidth
      : selectedBoardElement?.type === "arrow" ||
          selectedBoardElement?.type === "freehand"
        ? selectedBoardElement.width
        : strokeWidth;
  const arrowBendHandlePoint = useMemo(
    () => (selectedArrow ? getArrowBendHandlePoint(selectedArrow) : null),
    [selectedArrow],
  );

  const visiblePortElements = useMemo(() => {
    if (editing) return [];
    const connectionTool = tool === "select" || tool === "arrow";
    if (!connectionTool && !connectionHint && draftElement?.type !== "arrow") {
      return [];
    }
    const ids = new Set<string>();
    if (connectionTool && selection?.type === "element") ids.add(selection.id);
    if (connectionHint) ids.add(connectionHint.elementId);
    if (draftElement?.type === "arrow" && draftElement.startBinding) {
      ids.add(draftElement.startBinding.elementId);
    }
    return scene.elements.filter(
      (element) => element.type !== "arrow" && ids.has(element.id),
    );
  }, [
    connectionHint,
    draftElement,
    editing,
    scene.elements,
    selection,
    tool,
  ]);

  const selectedMindNode = useMemo(() => {
    if (!selection || selection.type !== "node") return null;
    return mindmapLayout.get(selection.id) ?? null;
  }, [mindmapLayout, selection]);

  const getStylePanelPlacement = useCallback(
    (
      bounds: Bounds | null,
      panelWidth: number,
      panelHeight: number,
      belowOffset = 0,
    ) => {
      if (!bounds || stageSize.width < 10 || stageSize.height < 10) {
        return null;
      }
      const margin = 10;
      const gap = 10;
      const minLeft = 68;
      const screen = {
        left: bounds.x * viewport.zoom + viewport.x,
        top: bounds.y * viewport.zoom + viewport.y,
        width: bounds.width * viewport.zoom,
        height: bounds.height * viewport.zoom,
      };
      const maxLeft = Math.max(
        minLeft,
        stageSize.width - panelWidth - margin,
      );
      const left = Math.min(
        Math.max(minLeft, screen.left + screen.width / 2 - panelWidth / 2),
        maxLeft,
      );
      let top = screen.top + screen.height + gap + belowOffset;
      if (top + panelHeight > stageSize.height - margin) {
        top = screen.top - panelHeight - gap;
      }
      const maxTop = Math.max(margin, stageSize.height - panelHeight - margin);
      top = Math.min(Math.max(margin, top), maxTop);
      return { left, top };
    },
    [stageSize.height, stageSize.width, viewport.x, viewport.y, viewport.zoom],
  );

  const elementStylePanelPlacement = useMemo(
    () =>
      getStylePanelPlacement(
        selectedBoardBounds,
        showArrowStyleOptions ? 286 : 256,
        showArrowStyleOptions ? 206 : 110,
      ),
    [getStylePanelPlacement, selectedBoardBounds, showArrowStyleOptions],
  );
  const mindmapStylePanelPlacement = useMemo(
    () =>
      selectedMindNode
        ? getStylePanelPlacement(
            {
              x: selectedMindNode.x,
              y: selectedMindNode.y,
              width: selectedMindNode.width,
              height: selectedMindNode.height,
            },
            252,
            104,
            46,
          )
        : null,
    [getStylePanelPlacement, selectedMindNode],
  );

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
        fontSize: `${Math.max(12, 14.5 * viewport.zoom)}px`,
        fontWeight: 520,
        padding: "5px 8px",
        textAlign: "center",
      };
    }
    if (
      editing.type === "element" &&
      activeEditingElement?.type === "arrow"
    ) {
      const bounds = getArrowLabelBounds(activeEditingElement);
      if (!bounds) {
        const point = getArrowLabelPoint(activeEditingElement);
        return {
          left: point.x * viewport.zoom + viewport.x - 60,
          top: point.y * viewport.zoom + viewport.y - 16,
          width: 120,
          height: 32,
          fontSize: `${Math.max(12, 12.5 * viewport.zoom)}px`,
          fontWeight: 520,
          padding: "4px 8px",
          textAlign: "center",
        };
      }
      const box = toScreenBounds(bounds);
      return {
        left: box.left,
        top: box.top,
        width: Math.max(84, box.width),
        height: Math.max(30, box.height),
        fontSize: `${Math.max(12, 12.5 * viewport.zoom)}px`,
        fontWeight: 520,
        padding: "4px 8px",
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
            : 15.5;
      return {
        left: box.left,
        top: box.top,
        width: Math.max(120, box.width),
        height: Math.max(42, box.height),
        fontSize: `${Math.max(12, fontSize * viewport.zoom)}px`,
        fontWeight: 500,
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
    const step = 22 * viewport.zoom;
    return {
      backgroundColor: activeTheme.tokens.boardBg,
      backgroundImage: `radial-gradient(circle, ${activeTheme.tokens.boardDot} 1.1px, transparent 1.3px)`,
      backgroundSize: `${step}px ${step}px`,
      backgroundPosition: `${viewport.x}px ${viewport.y}px`,
    };
  }, [activeTheme, viewport.x, viewport.y, viewport.zoom]);

  const cursorClass =
    panning
      ? "is-panning"
      : tool === "hand" || spaceHeld
        ? "is-hand"
        : connectionHint?.port && (tool === "select" || tool === "arrow")
          ? "is-port"
          : `tool-${tool}`;
  const showElementStylePanel = Boolean(
    tool === "pen" ||
      isBoardShapeTool(tool) ||
      tool === "text" ||
      tool === "arrow" ||
      selectedBoardElement,
  );

  return (
    <div
      ref={shellRef}
      className={`drawing-canvas-shell board-editor${inline ? " is-inline" : ""}`}
      onPointerDown={
        inline ? (event) => event.stopPropagation() : undefined
      }
    >
      {!inline && (
        <header className="drawing-canvas-bar">
        <div className="drawing-title-field">
          <span className="drawing-kind-badge">
            <Shapes size={16} />
          </span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="未命名画布"
            aria-label="绘图标题"
            spellCheck={false}
          />
        </div>
        <div className="drawing-canvas-actions">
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
          <button
            type="button"
            className="drawing-text-button"
            onClick={onCancel}
          >
            <X size={15} />
            取消
          </button>
          <button
            type="button"
            className="drawing-text-button primary"
            onClick={saveDrawing}
            disabled={saving}
          >
            <Check size={15} />
            {saving ? "正在保存…" : "完成"}
          </button>
        </div>
        </header>
      )}

      <div className="drawing-body">
        <div
          ref={stageRef}
          className={`drawing-stage ${cursorClass}`}
          style={patternStyle}
          tabIndex={-1}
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
              {showMindmap && (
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
              {scene.elements.map((element) => (
                <BoardElementView
                  key={element.id}
                  element={element}
                  dark={isDark}
                  selected={selectedBoardElement?.id === element.id}
                />
              ))}
              {draftElement && (
                <BoardElementView
                  key={draftElement.id}
                  element={draftElement}
                  dark={isDark}
                />
              )}
            </g>
          </svg>

          {selectedBoardElement &&
            selectedBoardBounds &&
            (selectedBoardElement.type === "shape" ||
              selectedBoardElement.type === "text") && (
              <div
                className="board-selection-frame is-resizable"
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

          {selectedArrow &&
            arrowBendHandlePoint &&
            tool === "select" &&
            !editing && (
              <button
                type="button"
                className="board-arrow-bend-handle"
                style={{
                  left: arrowBendHandlePoint.x * viewport.zoom + viewport.x,
                  top: arrowBendHandlePoint.y * viewport.zoom + viewport.y,
                }}
                aria-label="拖动弯曲箭头"
                title="拖动弯曲箭头，双击恢复直线"
                onPointerDown={(event) =>
                  startArrowBend(event, selectedArrow)
                }
              />
            )}

          {(snapGuides.length > 0 || visiblePortElements.length > 0) && (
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

          {showMindmap && selectedMindNode && (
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
                  stageRef.current?.focus({ preventScroll: true });
                  return;
                }
                const singleLine =
                  editing.type === "node" ||
                  (editing.type === "element" &&
                    activeEditingElement?.type === "arrow");
                if (
                  event.key === "Enter" &&
                  (singleLine
                    ? !event.shiftKey
                    : event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  commitEditing(event.currentTarget.value);
                  stageRef.current?.focus({ preventScroll: true });
                }
              }}
            />
          )}
        </div>

        <div
          className="drawing-tool-rail board-tool-rail"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <ToolButton
            title="选择"
            shortcut="V"
            active={tool === "select"}
            onClick={() => {
              setShapePickerOpen(false);
              setTool("select");
            }}
          >
            <MousePointer2 size={18} />
          </ToolButton>
          <ToolButton
            title="自由画笔"
            shortcut="P"
            active={tool === "pen"}
            onClick={() => {
              setShapePickerOpen(false);
              setTool("pen");
            }}
          >
            <PenTool size={18} />
          </ToolButton>
          <ToolButton
            title="图形"
            active={Boolean(activeShape) || shapePickerOpen}
            onClick={() => setShapePickerOpen((open) => !open)}
          >
            {activeShape ? (
              <ShapeGlyph shape={activeShape} size={19} />
            ) : (
              <Shapes size={18} />
            )}
          </ToolButton>
          <ToolButton
            title="便签"
            shortcut="N"
            active={tool === "sticky"}
            onClick={() => {
              setShapePickerOpen(false);
              setTool("sticky");
            }}
          >
            <StickyNote size={18} />
          </ToolButton>
          <ToolButton
            title="文本"
            shortcut="T"
            active={tool === "text"}
            onClick={() => {
              setShapePickerOpen(false);
              setTool("text");
            }}
          >
            <Type size={18} />
          </ToolButton>
          <ToolButton
            title="箭头连线"
            shortcut="L"
            active={tool === "arrow"}
            onClick={() => {
              setShapePickerOpen(false);
              setTool("arrow");
            }}
          >
            <ArrowUpRight size={18} />
          </ToolButton>
          <span className="drawing-tool-divider" />
          <ToolButton
            title="思维导图"
            shortcut="Tab / Enter"
            active={showMindmap && selection?.type === "node"}
            onClick={activateMindmap}
          >
            <Network size={18} />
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

        {shapePickerOpen && (
          <ShapePicker
            activeShape={activeShape}
            tab={shapePickerTab}
            onTabChange={setShapePickerTab}
            onPick={(shape) => {
              setTool(shape);
              setShapePickerOpen(false);
            }}
          />
        )}

        {showMindmap && selectedMindNode ? (
          <div
            className="drawing-style-panel mindmap-style-panel"
            style={
              mindmapStylePanelPlacement ?? { left: 68, bottom: 14 }
            }
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span className="drawing-style-label">配色</span>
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
            <p className="mindmap-hint">Tab 子主题 · Enter 同级主题</p>
          </div>
        ) : showElementStylePanel ? (
          <div
            className="drawing-style-panel"
            style={
              elementStylePanelPlacement ?? { left: 68, bottom: 14 }
            }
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
                      activeStrokeColor === color ? "active" : ""
                    }`}
                    style={{ background: color }}
                    aria-label={`描边颜色 ${color}`}
                    title={color}
                    onClick={() => applyStrokeColor(color)}
                  />
                ))}
              </div>
            </div>
            {!showArrowStyleOptions ? (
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
                        background: index === 0 ? "var(--bg-elevated)" : color,
                      }}
                      aria-label={index === 0 ? "无填充" : `填充颜色 ${index}`}
                      title={index === 0 ? "无填充" : color}
                      onClick={() => applyFillColor(color)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            <div className="drawing-style-section">
              <span className="drawing-style-label">粗细</span>
              <div className="drawing-widths">
                {[1.8, 3, 5].map((width) => (
                  <button
                    key={width}
                    type="button"
                    className={`drawing-width-button ${
                      activeStrokeWidth === width ? "active" : ""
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
            {showArrowStyleOptions ? (
              <>
                <div className="drawing-style-section">
                  <span className="drawing-style-label">线型</span>
                  <div className="drawing-arrow-options">
                    {ARROW_LINE_STYLES.map((lineStyle) => (
                      <button
                        key={lineStyle}
                        type="button"
                        className={`drawing-arrow-option is-wide ${
                          activeArrowLineStyle === lineStyle ? "active" : ""
                        }`}
                        onClick={() => applyArrowLineStyle(lineStyle)}
                        aria-label={`线型：${ARROW_LINE_STYLE_LABELS[lineStyle]}`}
                        title={ARROW_LINE_STYLE_LABELS[lineStyle]}
                      >
                        <ArrowLineStylePreview lineStyle={lineStyle} />
                      </button>
                    ))}
                  </div>
                </div>
                {(["start", "end"] as const).map((side) => (
                  <div key={side} className="drawing-style-section">
                    <span className="drawing-style-label">
                      {side === "start" ? "起点" : "终点"}
                    </span>
                    <div className="drawing-arrow-options">
                      {ARROW_MARKERS.map((marker) => {
                        const active =
                          side === "start"
                            ? activeArrowStartMarker === marker
                            : activeArrowEndMarker === marker;
                        return (
                          <button
                            key={marker}
                            type="button"
                            className={`drawing-arrow-option ${
                              active ? "active" : ""
                            }`}
                            onClick={() => applyArrowMarker(side, marker)}
                            aria-label={`${
                              side === "start" ? "起点" : "终点"
                            }：${ARROW_MARKER_LABELS[marker]}`}
                            title={ARROW_MARKER_LABELS[marker]}
                          >
                            <ArrowMarkerPreview marker={marker} side={side} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </>
            ) : null}
          </div>
        ) : null}

        <div
          className="drawing-zoom-pill drawing-view-pill"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={tool === "hand" ? "active" : ""}
            onClick={() => {
              setShapePickerOpen(false);
              setTool(tool === "hand" ? "select" : "hand");
            }}
            aria-label="抓手"
            title="抓手 (H)"
          >
            <Hand size={15} />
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
          <span className="drawing-zoom-divider" />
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
        </div>
      </div>
    </div>
  );
}
