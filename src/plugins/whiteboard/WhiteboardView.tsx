import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Input, Tooltip } from "antd";
import DOMPurify from "dompurify";
import { AnimatePresence, motion } from "motion/react";
import {
  Download,
  LoaderCircle,
  PencilRuler,
  Plus,
  Save,
  Search,
  Trash2,
} from "../../components/ui/icons";
import { formatRelativeTime } from "../../lib/utils";
import { saveTextFile } from "../../lib/desktop";
import { useResolvedTheme } from "../../editor/theme";
import {
  countSceneElements,
  useWhiteboardStore,
  type WhiteboardRecord,
} from "./store";
import type { FreeboardEditorHandle } from "./FreeboardCanvas";
import "./whiteboard.css";

const FreeboardCanvas = lazy(() => import("./FreeboardCanvas"));

function sanitizeBoardSvg(svg: string) {
  if (!svg.trim()) return "";
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "iframe", "object", "embed"],
  });
}

function CanvasSkeleton() {
  return (
    <div className="freeboard-skeleton">
      <LoaderCircle size={20} className="spin" />
      <span>正在加载画布引擎…</span>
    </div>
  );
}

export function WhiteboardView() {
  const boards = useWhiteboardStore((state) => state.boards);
  const loaded = useWhiteboardStore((state) => state.loaded);
  const loading = useWhiteboardStore((state) => state.loading);
  const error = useWhiteboardStore((state) => state.error);
  const load = useWhiteboardStore((state) => state.load);
  const create = useWhiteboardStore((state) => state.create);
  const update = useWhiteboardStore((state) => state.update);
  const remove = useWhiteboardStore((state) => state.remove);
  const theme = useResolvedTheme();
  const canvasRef = useRef<FreeboardEditorHandle | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [creating, setCreating] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");

  useEffect(() => {
    void load();
  }, [load]);

  const activeBoard = useMemo(
    () => boards.find((board) => board.id === activeId) ?? null,
    [activeId, boards],
  );

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    if (!loaded) return;
    if (activeId && boards.some((board) => board.id === activeId)) return;
    setActiveId(boards[0]?.id ?? null);
  }, [activeId, boards, loaded]);

  useEffect(() => {
    setTitleDraft(activeBoard?.title ?? "");
  }, [activeBoard?.id, activeBoard?.title]);

  const filteredBoards = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return boards;
    return boards.filter((board) =>
      board.title.toLowerCase().includes(keyword),
    );
  }, [boards, query]);

  const flushCurrent = useCallback(
    async (includeSvg: boolean) => {
      const id = activeIdRef.current;
      if (!id || !canvasRef.current) return;
      try {
        const snapshot = await canvasRef.current.getSnapshot({ includeSvg });
        await update(id, {
          scene: snapshot.scene,
          ...(includeSvg ? { svg: snapshot.svg } : {}),
        });
      } catch {
        // The canvas might not have finished mounting.
      }
    },
    [update],
  );

  useEffect(() => {
    if (!activeId) return;
    return () => {
      window.clearTimeout(saveTimerRef.current);
      void flushCurrent(false);
    };
  }, [activeId, flushCurrent]);

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    try {
      await flushCurrent(false);
      const board = await create({ title: "未命名画板" });
      setActiveId(board.id);
      setSaveState("saved");
    } finally {
      setCreating(false);
    }
  };

  const selectBoard = async (id: string) => {
    if (id === activeIdRef.current) return;
    await flushCurrent(false);
    setActiveId(id);
  };

  const handleSceneChange = useCallback(
    (scene: string) => {
      const id = activeIdRef.current;
      if (!id) return;
      setSaveState("saving");
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        if (activeIdRef.current !== id) return;
        await update(id, { scene });
        setSaveState("saved");
      }, 320);
    },
    [update],
  );

  const handleSave = async () => {
    setSaveState("saving");
    await flushCurrent(true);
    if (titleDraft.trim() && activeIdRef.current) {
      await update(activeIdRef.current, { title: titleDraft.trim() });
    }
    setSaveState("saved");
  };

  const commitTitle = async () => {
    const id = activeIdRef.current;
    if (!id || !titleDraft.trim()) return;
    const current = boards.find((board) => board.id === id);
    if (current && current.title === titleDraft.trim()) return;
    await update(id, { title: titleDraft.trim() });
  };

  const handleDelete = async (board: WhiteboardRecord) => {
    const confirmed = window.confirm(`确定删除画板「${board.title}」吗？`);
    if (!confirmed) return;
    await remove(board.id);
  };

  const handleExport = async () => {
    const board = activeBoard;
    if (!board) return;
    await flushCurrent(true);
    const latest =
      useWhiteboardStore.getState().boards.find((item) => item.id === board.id) ??
      board;
    if (!latest.svg) {
      useWhiteboardStore.setState({ error: "当前画板还没有可导出的内容" });
      return;
    }
    const saved = await saveTextFile(
      `${latest.title.replace(/[\\/:*?"<>|]/g, "_").trim() || "自由画板"}.svg`,
      latest.svg,
      "image/svg+xml;charset=utf-8",
    );
    if (saved) setSaveState("saved");
  };

  return (
    <div className="whiteboard-view">
      <header className="document-topbar whiteboard-topbar">
        <div className="topbar-left whiteboard-topbar-title">
          <PencilRuler size={16} />
          <span>自由画板</span>
          <span className="whiteboard-count-badge">{boards.length} 个画板</span>
        </div>
        <div className="topbar-right whiteboard-topbar-actions">
          {activeBoard && (
            <>
              <span className="whiteboard-save-state">
                {saveState === "saving"
                  ? "正在保存…"
                  : saveState === "saved"
                    ? "已自动保存"
                    : "本地存储"}
              </span>
              <Tooltip title="导出 SVG">
                <Button
                  size="small"
                  icon={<Download size={14} />}
                  onClick={() => void handleExport()}
                >
                  导出
                </Button>
              </Tooltip>
              <Button
                size="small"
                type="primary"
                icon={<Save size={14} />}
                onClick={() => void handleSave()}
              >
                保存
              </Button>
            </>
          )}
        </div>
      </header>

      <div className="whiteboard-body">
        <aside className="whiteboard-sidebar">
          <div className="whiteboard-sidebar-head">
            <Input
              allowClear
              size="small"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              prefix={<Search size={13} />}
              placeholder="搜索画板"
            />
            <Button
              size="small"
              type="primary"
              icon={<Plus size={14} />}
              loading={creating}
              onClick={() => void handleCreate()}
            >
              新建
            </Button>
          </div>
          <div className="whiteboard-list">
            {loading && !loaded ? (
              <div className="whiteboard-side-empty">
                <LoaderCircle size={18} className="spin" />
                读取本地画板…
              </div>
            ) : filteredBoards.length === 0 ? (
              <div className="whiteboard-side-empty">
                {boards.length === 0 ? "还没有画板" : "没有匹配画板"}
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {filteredBoards.map((board) => {
                  const count = countSceneElements(board.scene);
                  const previewSvg = board.svg ? sanitizeBoardSvg(board.svg) : "";
                  return (
                    <motion.div
                      key={board.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className={`whiteboard-list-item${board.id === activeId ? " is-active" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => void selectBoard(board.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          void selectBoard(board.id);
                        }
                      }}
                    >
                      <div className="whiteboard-list-preview">
                        {previewSvg ? (
                          <div
                            className="whiteboard-list-thumb"
                            dangerouslySetInnerHTML={{ __html: previewSvg }}
                          />
                        ) : (
                          <PencilRuler size={18} />
                        )}
                      </div>
                      <div className="whiteboard-list-copy">
                        <strong>{board.title}</strong>
                        <span>
                          {count} 个元素 · {formatRelativeTime(board.updatedAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="whiteboard-list-delete"
                        title="删除画板"
                        aria-label={`删除画板 ${board.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleDelete(board);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
          {error && <div className="whiteboard-error">{error}</div>}
        </aside>

        <section className="whiteboard-stage">
          {activeBoard ? (
            <>
              <div className="whiteboard-stage-head">
                <Input
                  variant="borderless"
                  className="whiteboard-title-input"
                  value={titleDraft}
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onBlur={() => void commitTitle()}
                  onPressEnter={() => void commitTitle()}
                  maxLength={160}
                  placeholder="画板标题"
                />
                <span className="whiteboard-stage-hint">
                  支持形状、连线、文本、自由绘制与图片；本地自动保存
                </span>
              </div>
              <div className="whiteboard-canvas-wrap">
                <Suspense fallback={<CanvasSkeleton />}>
                  <FreeboardCanvas
                    key={activeBoard.id}
                    ref={canvasRef}
                    initialScene={activeBoard.scene}
                    theme={theme}
                    onChange={handleSceneChange}
                  />
                </Suspense>
              </div>
            </>
          ) : (
            <div className="whiteboard-empty">
              <div className="whiteboard-empty-icon">
                <PencilRuler size={28} />
              </div>
              <h2>创建一个自由画板</h2>
              <p>
                像手绘草图一样自由组织形状、连线、文字和图片。画板保存在本地插件数据中，也可以嵌入文档或交给
                Agent 绘制。
              </p>
              <Button
                type="primary"
                icon={<Plus size={15} />}
                loading={creating}
                onClick={() => void handleCreate()}
              >
                新建画板
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
