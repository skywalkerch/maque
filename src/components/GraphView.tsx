import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowUpRight,
  Database,
  FileText,
  Link2,
  LocateFixed,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  StickyNote,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import {
  cn,
  formatRelativeTime,
  getMemoTitle,
  makeExcerpt,
} from "../lib/utils";
import { markdownToPlainText } from "../lib/markdown";

type GraphNodeType = "doc" | "memo" | "database";

interface GraphNode {
  key: string;
  refId: string;
  type: GraphNodeType;
  label: string;
  excerpt: string;
  meta: string;
  updatedAt: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  radius: number;
  degree: number;
}

interface GraphEdge {
  source: string;
  target: string;
}

interface GraphData {
  nodes: Array<Omit<GraphNode, "x" | "y" | "vx" | "vy" | "fx" | "fy">>;
  edges: GraphEdge[];
}

const TYPE_LABELS: Record<GraphNodeType, string> = {
  doc: "文档",
  memo: "小记",
  database: "数据表",
};

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededPosition(key: string) {
  const angle = ((hashString(key) % 3600) / 3600) * Math.PI * 2;
  const radius = 90 + (hashString(`${key}-radius`) % 230);
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
  };
}

function labelHalfWidth(label: string) {
  let width = 0;
  for (const char of label) {
    width += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char)
      ? 12
      : 6.8;
  }
  return Math.min(88, Math.max(26, width / 2 + 8));
}

function truncateLabel(label: string, max = 13) {
  return label.length > max ? `${label.slice(0, max)}…` : label;
}

export function GraphView() {
  const documents = useAppStore((state) => state.documents);
  const memos = useAppStore((state) => state.memos);
  const dataTables = useAppStore((state) => state.dataTables);
  const links = useAppStore((state) => state.links);
  const openDocument = useAppStore((state) => state.openDocument);
  const setNavigation = useAppStore((state) => state.setNavigation);
  const setSelectedMemo = useAppStore((state) => state.setSelectedMemo);
  const setSelectedDataTable = useAppStore(
    (state) => state.setSelectedDataTable,
  );

  const [enabled, setEnabled] = useState<Record<GraphNodeType, boolean>>({
    doc: true,
    memo: true,
    database: true,
  });
  const [showIsolated, setShowIsolated] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [, setFrame] = useState(0);
  const [size, setSize] = useState({ width: 960, height: 620 });
  const [viewport, setViewport] = useState({ tx: 0, ty: 0, k: 1 });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastCanvasSizeRef = useRef<{ width: number; height: number } | null>(
    null,
  );
  const nodesRef = useRef<GraphNode[]>([]);
  const edgesRef = useRef<GraphEdge[]>([]);
  const alphaRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const autoFitRef = useRef(true);
  const fitViewRef = useRef<() => void>(() => {});
  const centeredRef = useRef(false);
  const dragRef = useRef<
    | {
        type: "pan";
        startX: number;
        startY: number;
        startTx: number;
        startTy: number;
        moved: boolean;
      }
    | {
        type: "node";
        key: string;
        startX: number;
        startY: number;
        nodeX: number;
        nodeY: number;
        moved: boolean;
      }
    | null
  >(null);

  const applyDomPositions = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const nodeMap = new Map(nodesRef.current.map((node) => [node.key, node]));
    svg
      .querySelectorAll<SVGGElement>(".graph-node-group[data-node-key]")
      .forEach((element) => {
        const key = element.dataset.nodeKey;
        if (!key) return;
        const node = nodeMap.get(key);
        if (!node) return;
        element.setAttribute("transform", `translate(${node.x} ${node.y})`);
      });
    const edges = edgesRef.current;
    svg
      .querySelectorAll<SVGLineElement>(".graph-edge[data-edge-index]")
      .forEach((element) => {
        const edge = edges[Number(element.dataset.edgeIndex)];
        if (!edge) return;
        const source = nodeMap.get(edge.source);
        const target = nodeMap.get(edge.target);
        if (!source || !target) return;
        element.setAttribute("x1", String(source.x));
        element.setAttribute("y1", String(source.y));
        element.setAttribute("x2", String(target.x));
        element.setAttribute("y2", String(target.y));
      });
  }, []);

  const graph = useMemo<GraphData>(() => {
    const keyOf = (type: GraphNodeType, id: string) => `${type}:${id}`;
    const nodeMap = new Map<
      string,
      Omit<GraphNode, "x" | "y" | "vx" | "vy" | "fx" | "fy">
    >();
    const activeDocs = documents.filter((doc) => !doc.isDeleted);
    activeDocs.forEach((doc) => {
      const key = keyOf("doc", doc.id);
      nodeMap.set(key, {
        key,
        refId: doc.id,
        type: "doc",
        label: doc.title || "无标题文档",
        excerpt: doc.excerpt || "暂无正文内容",
        meta: doc.bookName || "知识库",
        updatedAt: doc.updatedAt,
        radius: 7,
        degree: 0,
      });
    });
    memos.forEach((memo) => {
      const key = keyOf("memo", memo.id);
      const plain = markdownToPlainText(memo.content);
      nodeMap.set(key, {
        key,
        refId: memo.id,
        type: "memo",
        label: getMemoTitle(memo),
        excerpt: makeExcerpt(plain, 120) || "空白小记",
        meta: memo.tags.length ? memo.tags.map((tag) => `#${tag}`).join(" ") : "小记",
        updatedAt: memo.updatedAt,
        radius: 7,
        degree: 0,
      });
    });
    dataTables.forEach((table) => {
      const key = keyOf("database", table.id);
      nodeMap.set(key, {
        key,
        refId: table.id,
        type: "database",
        label: table.name || "未命名数据表",
        excerpt:
          table.description ||
          `${table.rows.length} 条记录 · ${table.columns.length} 个字段`,
        meta: `${table.rows.length} 条记录`,
        updatedAt: table.updatedAt,
        radius: 7,
        degree: 0,
      });
    });

    const edgeSeen = new Set<string>();
    const allEdges: GraphEdge[] = [];
    links.forEach((link) => {
      const source = keyOf("doc", link.sourceDocId);
      const targetKey =
        link.targetType === "doc"
          ? keyOf("doc", link.targetId)
          : link.targetType === "memo"
            ? keyOf("memo", link.targetId)
            : keyOf("database", link.targetId);
      if (source === targetKey) return;
      if (!nodeMap.has(source) || !nodeMap.has(targetKey)) return;
      const id = `${source}->${targetKey}`;
      if (edgeSeen.has(id)) return;
      edgeSeen.add(id);
      allEdges.push({ source, target: targetKey });
    });

    const degreeMap = new Map<string, number>();
    allEdges.forEach((edge) => {
      degreeMap.set(edge.source, (degreeMap.get(edge.source) ?? 0) + 1);
      degreeMap.set(edge.target, (degreeMap.get(edge.target) ?? 0) + 1);
    });

    const kept = new Set<string>();
    nodeMap.forEach((node, key) => {
      if (!enabled[node.type]) return;
      const degree = degreeMap.get(key) ?? 0;
      if (!showIsolated && degree === 0) return;
      kept.add(key);
    });

    const nodes = Array.from(nodeMap.values())
      .filter((node) => kept.has(node.key))
      .map((node) => {
        const degree = degreeMap.get(node.key) ?? 0;
        return {
          ...node,
          degree,
          radius: 6.5 + Math.min(10, degree * 1.75) + (node.type === "memo" ? 1 : 0),
        };
      });
    const edges = allEdges.filter(
      (edge) => kept.has(edge.source) && kept.has(edge.target),
    );
    return { nodes, edges };
  }, [dataTables, documents, enabled, links, memos, showIsolated]);

  const startSimulation = useCallback(() => {
    if (rafRef.current !== null) return;
    const step = () => {
      rafRef.current = null;
      const nodes = nodesRef.current;
      const edges = edgesRef.current;
      alphaRef.current *= 0.92;
      const alpha = alphaRef.current;
      let maxStep = 0;
      if (nodes.length) {
        const byKey = new Map(nodes.map((node) => [node.key, node]));
        for (let i = 0; i < nodes.length; i += 1) {
          const first = nodes[i];
          for (let j = i + 1; j < nodes.length; j += 1) {
            const second = nodes[j];
            let dx = second.x - first.x;
            let dy = second.y - first.y;
            let distSq = dx * dx + dy * dy;
            if (distSq < 1) {
              dx = (hashString(`${first.key}${second.key}`) % 11) - 5 || 1;
              dy = (hashString(`${second.key}${first.key}`) % 11) - 5 || 1;
              distSq = dx * dx + dy * dy;
            }
            const force = Math.min(
              1.2,
              (1400 * alpha) / Math.max(distSq, 625),
            );
            const distance = Math.sqrt(distSq) || 1;
            const fx = (dx / distance) * force;
            const fy = (dy / distance) * force;
            first.vx -= fx;
            first.vy -= fy;
            second.vx += fx;
            second.vy += fy;
            const horizontalGap =
              labelHalfWidth(first.label) +
              labelHalfWidth(second.label) +
              14 -
              Math.abs(dx);
            const verticalGap = 46 - Math.abs(dy);
            if (horizontalGap > 0 && verticalGap > 0) {
              const push = 0.85 * alpha;
              if (Math.abs(dx) < 10) {
                const verticalDirection = dy >= 0 ? 1 : -1;
                first.vy -= verticalDirection * push;
                second.vy += verticalDirection * push;
              } else {
                const horizontalDirection = dx >= 0 ? 1 : -1;
                const verticalDirection = dy >= 0 ? 1 : -1;
                first.vx -= horizontalDirection * push;
                second.vx += horizontalDirection * push;
                first.vy -= verticalDirection * push * 0.12;
                second.vy += verticalDirection * push * 0.12;
              }
            }
          }
        }
        edges.forEach((edge) => {
          const first = byKey.get(edge.source);
          const second = byKey.get(edge.target);
          if (!first || !second) return;
          const dx = second.x - first.x;
          const dy = second.y - first.y;
          const distance = Math.hypot(dx, dy) || 1;
          const restLength = Math.min(
            250,
            Math.max(
              136,
              labelHalfWidth(first.label) +
                labelHalfWidth(second.label) +
                28,
            ),
          );
          const force = (distance - restLength) * 0.014 * alpha;
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;
          first.vx += fx;
          first.vy += fy;
          second.vx -= fx;
          second.vy -= fy;
        });
        nodes.forEach((node) => {
          node.vx += -node.x * 0.0038 * alpha;
          node.vy += -node.y * 0.0038 * alpha;
          node.vx *= 0.58;
          node.vy *= 0.58;
          if (node.fx !== null && node.fy !== null) {
            node.x = node.fx;
            node.y = node.fy;
            node.vx = 0;
            node.vy = 0;
          } else {
            const stepX = Math.max(-6, Math.min(6, node.vx));
            const stepY = Math.max(-6, Math.min(6, node.vy));
            node.x += stepX;
            node.y += stepY;
            maxStep = Math.max(maxStep, Math.abs(stepX) + Math.abs(stepY));
          }
        });
      }
      applyDomPositions();
      if (alphaRef.current > 0.05 && maxStep > 0.02 && nodes.length) {
        rafRef.current = window.requestAnimationFrame(step);
      } else if (autoFitRef.current) {
        autoFitRef.current = false;
        fitViewRef.current();
      }
    };
    rafRef.current = window.requestAnimationFrame(step);
  }, [applyDomPositions]);

  useEffect(() => {
    const previous = new Map(nodesRef.current.map((node) => [node.key, node]));
    const nodes: GraphNode[] = graph.nodes.map((node) => {
      const old = previous.get(node.key);
      if (old) {
        return {
          ...node,
          x: old.x,
          y: old.y,
          vx: old.vx,
          vy: old.vy,
          fx: old.fx,
          fy: old.fy,
        };
      }
      const initial = seededPosition(node.key);
      return { ...node, ...initial, vx: 0, vy: 0, fx: null, fy: null };
    });
    nodesRef.current = nodes;
    edgesRef.current = graph.edges;
    alphaRef.current = 1;
    autoFitRef.current = true;
    setFrame((frame) => frame + 1);
    startSimulation();
  }, [graph, startSimulation]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      const width = Math.max(320, rect.width);
      const height = Math.max(280, rect.height);
      const previousSize = lastCanvasSizeRef.current;
      lastCanvasSizeRef.current = { width, height };
      setSize((current) =>
        current.width === width && current.height === height
          ? current
          : { width, height },
      );
      if (!centeredRef.current && rect.width > 0 && rect.height > 0) {
        centeredRef.current = true;
        setViewport({ tx: width / 2, ty: height / 2, k: 1 });
        return;
      }
      if (
        previousSize &&
        (previousSize.width !== width || previousSize.height !== height)
      ) {
        setViewport((current) => ({
          ...current,
          tx: current.tx + (width - previousSize.width) / 2,
          ty: current.ty + (height - previousSize.height) / 2,
        }));
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".graph-detail-panel")
      ) {
        return;
      }
      event.preventDefault();
      autoFitRef.current = false;
      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const current = viewportRef.current;
      const factor = event.deltaY < 0 ? 1.11 : 1 / 1.11;
      const nextK = Math.min(2.8, Math.max(0.32, current.k * factor));
      const worldX = (cursorX - current.tx) / current.k;
      const worldY = (cursorY - current.ty) / current.k;
      setViewport({
        k: nextK,
        tx: cursorX - worldX * nextK,
        ty: cursorY - worldY * nextK,
      });
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, []);

  const zoomBy = (factor: number) => {
    autoFitRef.current = false;
    setViewport((current) => {
      const nextK = Math.min(2.8, Math.max(0.32, current.k * factor));
      const centerX = size.width / 2;
      const centerY = size.height / 2;
      const worldX = (centerX - current.tx) / current.k;
      const worldY = (centerY - current.ty) / current.k;
      return {
        k: nextK,
        tx: centerX - worldX * nextK,
        ty: centerY - worldY * nextK,
      };
    });
  };

  const fitView = () => {
    const nodes = nodesRef.current;
    if (!nodes.length) {
      setViewport({ tx: size.width / 2, ty: size.height / 2, k: 1 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    nodes.forEach((node) => {
      const labelExtent = Math.max(node.radius, labelHalfWidth(node.label));
      minX = Math.min(minX, node.x - labelExtent - 18);
      maxX = Math.max(maxX, node.x + labelExtent + 18);
      minY = Math.min(minY, node.y - node.radius - 28);
      maxY = Math.max(maxY, node.y + node.radius + 46);
    });
    const padding = 56;
    const width = Math.max(120, maxX - minX);
    const height = Math.max(120, maxY - minY);
    const k = Math.min(
      1.5,
      Math.max(
        0.4,
        Math.min(
          (size.width - padding * 2) / width,
          (size.height - padding * 2) / height,
        ),
      ),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setViewport({
      k,
      tx: size.width / 2 - centerX * k,
      ty: size.height / 2 - centerY * k,
    });
  };
  fitViewRef.current = fitView;

  const resetLayout = () => {
    nodesRef.current.forEach((node) => {
      const initial = seededPosition(node.key);
      node.x = initial.x;
      node.y = initial.y;
      node.vx = 0;
      node.vy = 0;
      node.fx = null;
      node.fy = null;
    });
    alphaRef.current = 1;
    autoFitRef.current = true;
    setFrame((frame) => frame + 1);
    applyDomPositions();
    startSimulation();
    fitView();
  };

  const openNode = useCallback(
    (node: { type: GraphNodeType; refId: string }) => {
      if (node.type === "doc") {
        void openDocument(node.refId);
      } else if (node.type === "memo") {
        setSelectedMemo(node.refId);
        setNavigation({ type: "memos" });
      } else {
        setSelectedDataTable(node.refId);
        setNavigation({ type: "databases", tableId: node.refId });
      }
    },
    [openDocument, setNavigation, setSelectedDataTable, setSelectedMemo],
  );

  const handleSvgPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const target = (event.target as Element).closest("[data-node-key]");
    const currentViewport = viewportRef.current;
    if (target) {
      const key = target.getAttribute("data-node-key");
      if (!key) return;
      const node = nodesRef.current.find((item) => item.key === key);
      if (!node) return;
      setSelectedKey(key);
      dragRef.current = {
        type: "node",
        key,
        startX: event.clientX,
        startY: event.clientY,
        nodeX: node.x,
        nodeY: node.y,
        moved: false,
      };
    } else {
      dragRef.current = {
        type: "pan",
        startX: event.clientX,
        startY: event.clientY,
        startTx: currentViewport.tx,
        startTy: currentViewport.ty,
        moved: false,
      };
    }
  };

  const handleSvgPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3 && !drag.moved) {
      drag.moved = true;
      try {
        if (!svgRef.current?.hasPointerCapture(event.pointerId)) {
          svgRef.current?.setPointerCapture(event.pointerId);
        }
      } catch {
        // Synthetic pointer events may not have an active pointer to capture.
      }
    }
    if (!drag.moved) return;
    if (drag.type === "pan") {
      autoFitRef.current = false;
      setViewport((current) => ({
        ...current,
        tx: drag.startTx + dx,
        ty: drag.startTy + dy,
      }));
      return;
    }
    const node = nodesRef.current.find((item) => item.key === drag.key);
    if (!node) return;
    autoFitRef.current = false;
    const k = viewportRef.current.k;
    node.fx = drag.nodeX + dx / k;
    node.fy = drag.nodeY + dy / k;
    node.x = node.fx;
    node.y = node.fy;
    alphaRef.current = Math.max(alphaRef.current, 0.45);
    applyDomPositions();
    startSimulation();
  };

  const handleSvgPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.type === "pan" && !drag.moved) {
      setSelectedKey(null);
    }
    try {
      if (svgRef.current?.hasPointerCapture(event.pointerId)) {
        svgRef.current.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture can already be released by the browser.
    }
  };

  const effectiveSelectedKey =
    selectedKey && graph.nodes.some((node) => node.key === selectedKey)
      ? selectedKey
      : null;
  const effectiveHoverKey =
    hoverKey && graph.nodes.some((node) => node.key === hoverKey)
      ? hoverKey
      : null;
  const focusKey = effectiveHoverKey ?? effectiveSelectedKey;

  useEffect(() => {
    if (selectedKey && !graph.nodes.some((node) => node.key === selectedKey)) {
      setSelectedKey(null);
    }
    if (hoverKey && !graph.nodes.some((node) => node.key === hoverKey)) {
      setHoverKey(null);
    }
  }, [graph.nodes, hoverKey, selectedKey]);

  const neighborKeys = useMemo(() => {
    if (!focusKey) return null;
    const set = new Set<string>([focusKey]);
    graph.edges.forEach((edge) => {
      if (edge.source === focusKey) set.add(edge.target);
      if (edge.target === focusKey) set.add(edge.source);
    });
    return set;
  }, [focusKey, graph.edges]);

  const matchedKeys = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return null;
    return new Set(
      graph.nodes
        .filter((node) =>
          [node.label, node.excerpt, node.meta, TYPE_LABELS[node.type]]
            .join(" ")
            .toLowerCase()
            .includes(keyword),
        )
        .map((node) => node.key),
    );
  }, [graph.nodes, query]);

  const selectedNode = effectiveSelectedKey
    ? graph.nodes.find((node) => node.key === effectiveSelectedKey) ?? null
    : null;

  const selectedConnections = useMemo(() => {
    if (!selectedNode) return [];
    const ids = new Set<string>();
    graph.edges.forEach((edge) => {
      if (edge.source === selectedNode.key) ids.add(edge.target);
      if (edge.target === selectedNode.key) ids.add(edge.source);
    });
    return graph.nodes.filter((node) => ids.has(node.key));
  }, [graph.edges, graph.nodes, selectedNode]);

  const submitSearch = () => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return;
    const matches = nodesRef.current.filter((node) =>
      [node.label, node.excerpt, node.meta, TYPE_LABELS[node.type]]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
    if (!matches.length) return;
    const currentIndex = matches.findIndex(
      (node) => node.key === effectiveSelectedKey,
    );
    const match =
      matches[(currentIndex + 1) % matches.length] ?? matches[0];
    autoFitRef.current = false;
    setSelectedKey(match.key);
    const current = viewportRef.current;
    setViewport({
      ...current,
      tx: size.width / 2 - match.x * current.k,
      ty: size.height / 2 - match.y * current.k,
    });
  };

  const typeCounts = useMemo(() => {
    const counts: Record<GraphNodeType, number> = {
      doc: 0,
      memo: 0,
      database: 0,
    };
    graph.nodes.forEach((node) => {
      counts[node.type] += 1;
    });
    return counts;
  }, [graph.nodes]);

  const nodes = nodesRef.current;

  return (
    <div className="graph-view">
      <header className="document-topbar graph-topbar">
        <div className="topbar-left">
          <Network size={16} />
          <span className="library-topbar-title">知识图谱</span>
          <span className="graph-topbar-sub">可视化内容之间的引用关系</span>
        </div>
        <div className="graph-topbar-actions">
          <div className="graph-filter-chips" role="group" aria-label="节点类型">
            {(
              [
                ["doc", FileText, "文档"],
                ["memo", StickyNote, "小记"],
                ["database", Database, "数据表"],
              ] as const
            ).map(([type, Icon, label]) => (
              <button
                key={type}
                type="button"
                className={cn("graph-chip", enabled[type] && "active", type)}
                onClick={() =>
                  setEnabled((current) => ({
                    ...current,
                    [type]: !current[type],
                  }))
                }
                aria-pressed={enabled[type]}
              >
                <Icon size={13} />
                {label}
                <span>{typeCounts[type]}</span>
              </button>
            ))}
          </div>
          <label className="graph-toggle" title="显示孤立节点">
            <input
              type="checkbox"
              checked={showIsolated}
              onChange={(event) => setShowIsolated(event.target.checked)}
              aria-label="显示孤立节点"
            />
            <span>显示孤立节点</span>
          </label>
          <div className="graph-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) {
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitSearch();
                }
                if (event.key === "Escape") {
                  setQuery("");
                }
              }}
              placeholder="搜索节点，回车定位"
              aria-label="搜索图谱节点"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清空搜索"
              >
                <X size={12} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="icon-button subtle"
            onClick={() => {
              setQuery("");
              setSelectedKey(null);
              fitView();
            }}
            title="适应画布"
            aria-label="适应画布"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </header>

      <div className="graph-body">
        <div className="graph-canvas-shell" ref={containerRef}>
          <svg
            ref={svgRef}
            className="graph-svg"
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            onPointerDown={handleSvgPointerDown}
            onPointerMove={handleSvgPointerMove}
            onPointerUp={handleSvgPointerUp}
            onPointerCancel={handleSvgPointerUp}
            onDoubleClick={(event) => {
              const target = (event.target as Element).closest("[data-node-key]");
              const key = target?.getAttribute("data-node-key");
              if (!key) return;
              const node = graph.nodes.find((item) => item.key === key);
              if (node) openNode(node);
            }}
            role="img"
            aria-label="知识图谱点云"
          >
            <g
              transform={`translate(${viewport.tx} ${viewport.ty}) scale(${viewport.k})`}
            >
              <g className="graph-edges">
                {graph.edges.map((edge, edgeIndex) => {
                  const source = nodes.find((node) => node.key === edge.source);
                  const target = nodes.find((node) => node.key === edge.target);
                  if (!source || !target) return null;
                  const highlighted =
                    focusKey !== null &&
                    (edge.source === focusKey || edge.target === focusKey);
                  const dimmed =
                    (neighborKeys !== null && !highlighted) ||
                    (matchedKeys !== null &&
                      !matchedKeys.has(edge.source) &&
                      !matchedKeys.has(edge.target));
                  return (
                    <line
                      key={`${edge.source}-${edge.target}`}
                      data-edge-index={edgeIndex}
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      className={cn(
                        "graph-edge",
                        highlighted && "highlighted",
                        dimmed && "dimmed",
                      )}
                    />
                  );
                })}
              </g>
              <g className="graph-nodes">
                {nodes.map((node) => {
                  const dimmed =
                    (neighborKeys !== null && !neighborKeys.has(node.key)) ||
                    (matchedKeys !== null && !matchedKeys.has(node.key));
                  const selected = effectiveSelectedKey === node.key;
                  const hovered = effectiveHoverKey === node.key;
                  const showLabel =
                    selected ||
                    hovered ||
                    (neighborKeys !== null && neighborKeys.has(node.key)) ||
                    (matchedKeys !== null && matchedKeys.has(node.key)) ||
                    graph.nodes.length <= 70 ||
                    viewport.k >= 0.85;
                  return (
                    <g
                      key={node.key}
                      data-node-key={node.key}
                      role="button"
                      tabIndex={0}
                      aria-label={`${TYPE_LABELS[node.type]}：${node.label}`}
                      className={cn(
                        "graph-node-group",
                        node.type,
                        selected && "selected",
                        hovered && "hovered",
                        dimmed && "dimmed",
                      )}
                      transform={`translate(${node.x} ${node.y})`}
                      onPointerEnter={() => setHoverKey(node.key)}
                      onPointerLeave={() =>
                        setHoverKey((current) =>
                          current === node.key ? null : current,
                        )
                      }
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        if (event.key === "Enter" && selected) {
                          openNode(node);
                        } else {
                          setSelectedKey(node.key);
                        }
                      }}
                    >
                      <ellipse
                        className="graph-node-hit"
                        cx={0}
                        cy={9}
                        rx={Math.max(node.radius + 10, labelHalfWidth(node.label) + 6)}
                        ry={node.radius + 18}
                      />
                      {(selected || hovered) && (
                        <circle
                          className="graph-node-halo"
                          r={node.radius + 9}
                        />
                      )}
                      <circle
                        className="graph-node-dot"
                        r={node.radius}
                      />
                      {(showLabel || selected) && (
                        <text
                          className="graph-node-label"
                          y={node.radius + 14}
                          textAnchor="middle"
                        >
                          {truncateLabel(node.label)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>

          {!graph.nodes.length && (
            <div className="graph-empty">
              <div className="empty-state-icon">
                <Network size={26} />
              </div>
              <h2>图谱中还没有可显示的节点</h2>
              <p>
                调整上方的类型筛选或开启“显示孤立节点”，也可以先在文档中用 / 引用其他文档、小记或数据表。
              </p>
            </div>
          )}

          <div className="graph-legend">
            <span className="doc">
              <i />
              文档
            </span>
            <span className="memo">
              <i />
              小记
            </span>
            <span className="database">
              <i />
              数据表
            </span>
          </div>

          <div className="graph-stats">
            {graph.nodes.length} 个节点 · {graph.edges.length} 条连接
            {matchedKeys !== null && ` · 匹配 ${matchedKeys.size} 个`}
          </div>

          <div className="graph-zoom-controls">
            <button type="button" onClick={() => zoomBy(1.2)} title="放大">
              <ZoomIn size={16} />
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.2)} title="缩小">
              <ZoomOut size={16} />
            </button>
            <button type="button" onClick={fitView} title="适应画布">
              <LocateFixed size={16} />
            </button>
            <button
              type="button"
              onClick={resetLayout}
              title="重置布局并解除固定"
              aria-label="重置布局并解除固定"
            >
              <RotateCcw size={16} />
            </button>
          </div>

          {selectedNode && (
            <aside className="graph-detail-panel">
              <header className="graph-detail-head">
                <span className={cn("graph-detail-badge", selectedNode.type)}>
                  {selectedNode.type === "doc" ? (
                    <FileText size={13} />
                  ) : selectedNode.type === "memo" ? (
                    <StickyNote size={13} />
                  ) : (
                    <Database size={13} />
                  )}
                  {TYPE_LABELS[selectedNode.type]}
                </span>
                <button
                  type="button"
                  className="icon-button subtle"
                  onClick={() => setSelectedKey(null)}
                  aria-label="关闭节点详情"
                >
                  <X size={15} />
                </button>
              </header>
              <h3>{selectedNode.label}</h3>
              <p className="graph-detail-excerpt">{selectedNode.excerpt}</p>
              <div className="graph-detail-meta">
                <span>{selectedNode.meta}</span>
                {selectedNode.updatedAt > 0 && (
                  <span>更新于 {formatRelativeTime(selectedNode.updatedAt)}</span>
                )}
              </div>
              <button
                type="button"
                className="button primary small graph-open-button"
                onClick={() => openNode(selectedNode)}
              >
                <ArrowUpRight size={14} />
                打开{TYPE_LABELS[selectedNode.type]}
              </button>
              <div className="graph-detail-links">
                <h4>
                  <Link2 size={13} />
                  关联节点
                  <span>{selectedConnections.length}</span>
                </h4>
                {selectedConnections.length ? (
                  <div className="graph-detail-link-list">
                    {selectedConnections.map((node) => (
                      <button
                        key={node.key}
                        type="button"
                        className="graph-detail-link"
                        onClick={() => setSelectedKey(node.key)}
                        onDoubleClick={() => openNode(node)}
                      >
                        <i className={node.type} />
                        <span>
                          <strong>{node.label}</strong>
                          <small>{TYPE_LABELS[node.type]}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="graph-detail-empty">
                    这个节点还没有与其他内容建立引用关系。
                  </p>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
