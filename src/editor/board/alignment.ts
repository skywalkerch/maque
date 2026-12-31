import {
  getConnectionPorts,
  getElementBounds,
  type BoardElement,
  type Bounds,
  type ConnectionPort,
  type Point,
} from "./model";

export type SnapSide = "start" | "center" | "end";

export interface SnapGuide {
  axis: "x" | "y";
  position: number;
  start: number;
  end: number;
  kind: "edge" | "center" | "canvas";
}

export interface CanvasSnapArea {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
}

export interface SnapBoundsOptions {
  threshold: number;
  xSides?: SnapSide[];
  ySides?: SnapSide[];
  excludeIds?: ReadonlySet<string>;
  canvas?: CanvasSnapArea;
}

export interface SnapBoundsResult {
  xOffset: number;
  yOffset: number;
  guides: SnapGuide[];
}

export interface ConnectionHint {
  elementId: string;
  port: ConnectionPort | null;
}

export interface ConnectionTarget {
  elementId: string;
  port: ConnectionPort;
  point: Point;
}

interface SnapTarget {
  bounds: Bounds;
}

interface AxisMatch {
  correction: number;
  position: number;
  start: number;
  end: number;
  kind: SnapGuide["kind"];
  priority: number;
}

interface AxisSelection {
  correction: number;
  guides: SnapGuide[];
}

function getSideValue(bounds: Bounds, axis: "x" | "y", side: SnapSide) {
  if (axis === "x") {
    if (side === "start") return bounds.x;
    if (side === "center") return bounds.x + bounds.width / 2;
    return bounds.x + bounds.width;
  }
  if (side === "start") return bounds.y;
  if (side === "center") return bounds.y + bounds.height / 2;
  return bounds.y + bounds.height;
}

function getTargetAxisValues(bounds: Bounds, axis: "x" | "y") {
  return [
    { side: "start" as const, value: getSideValue(bounds, axis, "start") },
    { side: "center" as const, value: getSideValue(bounds, axis, "center") },
    { side: "end" as const, value: getSideValue(bounds, axis, "end") },
  ];
}

function collectSnapTargets(
  elements: BoardElement[],
  excludeIds?: ReadonlySet<string>,
): SnapTarget[] {
  const targets: SnapTarget[] = [];
  for (const element of elements) {
    if (element.type === "arrow") continue;
    if (excludeIds?.has(element.id)) continue;
    targets.push({ bounds: getElementBounds(element) });
  }
  return targets;
}

function collectAxisMatches(
  axis: "x" | "y",
  bounds: Bounds,
  targets: SnapTarget[],
  sides: SnapSide[],
  canvas: CanvasSnapArea | undefined,
  threshold: number,
): AxisMatch[] {
  const matches: AxisMatch[] = [];
  const pad = threshold * 1.4;

  for (const side of sides) {
    const sourceValue = getSideValue(bounds, axis, side);
    for (const target of targets) {
      for (const targetValue of getTargetAxisValues(target.bounds, axis)) {
        const correction = targetValue.value - sourceValue;
        if (Math.abs(correction) > threshold) continue;

        let start: number;
        let end: number;
        if (axis === "x") {
          start = Math.min(bounds.y, target.bounds.y);
          end = Math.max(
            bounds.y + bounds.height,
            target.bounds.y + target.bounds.height,
          );
        } else {
          start = Math.min(bounds.x, target.bounds.x);
          end = Math.max(
            bounds.x + bounds.width,
            target.bounds.x + target.bounds.width,
          );
        }

        const centerAligned =
          side === "center" && targetValue.side === "center";
        const sameSide = side === targetValue.side;
        matches.push({
          correction,
          position: targetValue.value,
          start: start - pad,
          end: end + pad,
          kind: centerAligned ? "center" : "edge",
          priority: centerAligned ? 0 : sameSide ? 1 : 2,
        });
      }
    }
  }

  if (canvas && sides.includes("center")) {
    const sourceValue = getSideValue(bounds, axis, "center");
    const position = axis === "x" ? canvas.centerX : canvas.centerY;
    const correction = position - sourceValue;
    if (Math.abs(correction) <= threshold) {
      matches.push({
        correction,
        position,
        start: axis === "x" ? canvas.minY : canvas.minX,
        end: axis === "x" ? canvas.maxY : canvas.maxX,
        kind: "canvas",
        priority: 3,
      });
    }
  }

  return matches;
}

function selectAxisMatches(
  axis: "x" | "y",
  matches: AxisMatch[],
): AxisSelection {
  if (!matches.length) return { correction: 0, guides: [] };
  const sorted = [...matches].sort((left, right) => {
    const distance = Math.abs(left.correction) - Math.abs(right.correction);
    if (Math.abs(distance) > 1e-6) return distance;
    return left.priority - right.priority;
  });
  const best = sorted[0];
  const relevant = matches.filter(
    (match) => Math.abs(match.correction - best.correction) <= 0.05,
  );
  const merged = new Map<
    string,
    { position: number; start: number; end: number; kind: SnapGuide["kind"] }
  >();

  for (const match of relevant) {
    const key = match.position.toFixed(2);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        position: match.position,
        start: match.start,
        end: match.end,
        kind: match.kind,
      });
      continue;
    }
    existing.start = Math.min(existing.start, match.start);
    existing.end = Math.max(existing.end, match.end);
    if (match.kind === "canvas") {
      existing.kind = "canvas";
    } else if (match.kind === "center" && existing.kind !== "canvas") {
      existing.kind = "center";
    }
  }

  return {
    correction: best.correction,
    guides: [...merged.values()].map((guide) => ({
      axis,
      ...guide,
    })),
  };
}

export function snapBounds(
  bounds: Bounds,
  elements: BoardElement[],
  options: SnapBoundsOptions,
): SnapBoundsResult {
  const targets = collectSnapTargets(elements, options.excludeIds);
  const xMatches = collectAxisMatches(
    "x",
    bounds,
    targets,
    options.xSides ?? ["start", "center", "end"],
    options.canvas,
    options.threshold,
  );
  const yMatches = collectAxisMatches(
    "y",
    bounds,
    targets,
    options.ySides ?? ["start", "center", "end"],
    options.canvas,
    options.threshold,
  );
  const xSelection = selectAxisMatches("x", xMatches);
  const ySelection = selectAxisMatches("y", yMatches);

  return {
    xOffset: xSelection.correction,
    yOffset: ySelection.correction,
    guides: [...xSelection.guides, ...ySelection.guides],
  };
}

export function getCanvasSnapArea(
  viewport: { x: number; y: number; zoom: number },
  width: number,
  height: number,
): CanvasSnapArea {
  const minX = -viewport.x / viewport.zoom;
  const maxX = (width - viewport.x) / viewport.zoom;
  const minY = -viewport.y / viewport.zoom;
  const maxY = (height - viewport.y) / viewport.zoom;
  return {
    minX,
    minY,
    maxX,
    maxY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

function distanceToSegment(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
    ),
  );
  return Math.hypot(
    start.x + dx * t - point.x,
    start.y + dy * t - point.y,
  );
}

function distanceToElementEdge(
  element: BoardElement,
  bounds: Bounds,
  point: Point,
) {
  if (element.type === "shape" && element.shape === "ellipse") {
    const rx = bounds.width / 2;
    const ry = bounds.height / 2;
    const cx = bounds.x + rx;
    const cy = bounds.y + ry;
    if (rx <= 0 || ry <= 0) return Infinity;
    const dx = point.x - cx;
    const dy = point.y - cy;
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-6) return Math.min(rx, ry);
    const angle = Math.atan2(dy, dx);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ray =
      1 / Math.sqrt((cos / rx) ** 2 + (sin / ry) ** 2);
    return Math.abs(distance - ray);
  }

  if (element.type === "shape" && element.shape === "diamond") {
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    const vertices: Point[] = [
      { x: cx, y: bounds.y },
      { x: bounds.x + bounds.width, y: cy },
      { x: cx, y: bounds.y + bounds.height },
      { x: bounds.x, y: cy },
    ];
    let best = Infinity;
    for (let index = 0; index < vertices.length; index += 1) {
      best = Math.min(
        best,
        distanceToSegment(
          point,
          vertices[index],
          vertices[(index + 1) % vertices.length],
        ),
      );
    }
    return best;
  }

  const dx = Math.max(
    bounds.x - point.x,
    0,
    point.x - (bounds.x + bounds.width),
  );
  const dy = Math.max(
    bounds.y - point.y,
    0,
    point.y - (bounds.y + bounds.height),
  );
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(
    point.x - bounds.x,
    bounds.x + bounds.width - point.x,
    point.y - bounds.y,
    bounds.y + bounds.height - point.y,
  );
}

function getNearestPort(
  element: BoardElement,
  point: Point,
): ConnectionTarget | null {
  const ports = getConnectionPorts(element);
  if (!ports.length) return null;
  let best = ports[0];
  let bestDistance = Infinity;
  for (const port of ports) {
    const distance = Math.hypot(
      port.point.x - point.x,
      port.point.y - point.y,
    );
    if (distance < bestDistance) {
      best = port;
      bestDistance = distance;
    }
  }
  return {
    elementId: element.id,
    port: best.port,
    point: best.point,
  };
}

export function findConnectionPortAt(
  elements: BoardElement[],
  point: Point,
  zoom: number,
  radiusPx = 12,
): ConnectionTarget | null {
  const radius = radiusPx / zoom;
  let best: ConnectionTarget | null = null;
  let bestDistance = Infinity;
  for (const element of elements) {
    if (element.type === "arrow") continue;
    for (const port of getConnectionPorts(element)) {
      const distance = Math.hypot(
        port.point.x - point.x,
        port.point.y - point.y,
      );
      if (distance <= radius && distance < bestDistance) {
        best = {
          elementId: element.id,
          port: port.port,
          point: port.point,
        };
        bestDistance = distance;
      }
    }
  }
  return best;
}

export function findConnectionHint(
  elements: BoardElement[],
  point: Point,
  zoom: number,
): ConnectionHint | null {
  const port = findConnectionPortAt(elements, point, zoom, 12);
  if (port) return { elementId: port.elementId, port: port.port };

  const edgeRadius = 18 / zoom;
  let bestElementId: string | null = null;
  let bestDistance = Infinity;
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.type === "arrow") continue;
    const distance = distanceToElementEdge(
      element,
      getElementBounds(element),
      point,
    );
    if (distance <= edgeRadius && distance < bestDistance) {
      bestElementId = element.id;
      bestDistance = distance;
    }
  }
  return bestElementId ? { elementId: bestElementId, port: null } : null;
}

export function findArrowTargetPort(
  elements: BoardElement[],
  point: Point,
  zoom: number,
): ConnectionTarget | null {
  const nearbyPort = findConnectionPortAt(elements, point, zoom, 22);
  if (nearbyPort) return nearbyPort;

  const edgeRadius = 18 / zoom;
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.type === "arrow") continue;
    const bounds = getElementBounds(element);
    const inside =
      point.x >= bounds.x &&
      point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y <= bounds.y + bounds.height;
    if (!inside && distanceToElementEdge(element, bounds, point) > edgeRadius) {
      continue;
    }
    return getNearestPort(element, point);
  }
  return null;
}
