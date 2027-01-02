import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button, Input, Segmented } from "antd";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { AnimatePresence, motion } from "motion/react";
import EmojiPickerReact, {
  EmojiStyle,
  type EmojiClickData,
} from "emoji-picker-react";
import zhEmojiData from "emoji-picker-react/data/emojis-zh";
import {
  ArrowUpToLine,
  Copy,
  Plus,
  Smile,
  Trash2,
  X,
} from "../../components/ui/icons";
import { useResolvedTheme } from "../../editor/theme";
import { cn, uid } from "../../lib/utils";
import { panelSlideVariants } from "../../lib/motion";
import { useAppStore } from "../../store/useAppStore";
import { usePluginEnabled } from "../hooks";
import {
  MAX_STICKER_EMOJIS,
  STICKER_PATTERNS,
  createStickerItem,
  decodeStickerBoard,
  encodeStickerBoard,
  normalizeStickerBoardData,
  toggleStickerEmoji,
  type StickerBoardData,
  type StickerColorId,
  type StickerItem,
} from "./model";
import { StickerDesignPicker } from "./StickerDesignPicker";

type EditorTab = "text" | "emoji";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function StickerBoardNodeView({
  node,
  updateAttributes,
}: NodeViewProps) {
  const pluginEnabled = usePluginEnabled("stickers");
  const resolvedTheme = useResolvedTheme();
  const [board, setBoard] = useState<StickerBoardData>(() =>
    decodeStickerBoard(node.attrs.stickers),
  );
  const [preview, setPreview] = useState<StickerBoardData | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>("text");
  const boardRef = useRef(board);
  const previewRef = useRef<StickerBoardData | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const commitTimerRef = useRef<number | null>(null);

  boardRef.current = board;
  previewRef.current = preview;

  useEffect(() => {
    const incoming = decodeStickerBoard(node.attrs.stickers);
    if (JSON.stringify(incoming) === JSON.stringify(boardRef.current)) return;
    boardRef.current = incoming;
    setBoard(incoming);
  }, [node.attrs.stickers]);

  useEffect(() => {
    if (activeId && !board.stickers.some((item) => item.id === activeId)) {
      setActiveId(null);
      setEditorOpen(false);
    }
  }, [activeId, board.stickers]);

  useEffect(
    () => () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
    },
    [],
  );

  const commitBoard = useCallback(
    (next: StickerBoardData) => {
      const normalized = normalizeStickerBoardData(next);
      boardRef.current = normalized;
      setBoard(normalized);
      setPreview(null);
      previewRef.current = null;
      updateAttributes({ stickers: encodeStickerBoard(normalized) });
    },
    [updateAttributes],
  );

  const applyBoard = useCallback(
    (next: StickerBoardData, defer = false) => {
      const normalized = normalizeStickerBoardData(next);
      boardRef.current = normalized;
      setBoard(normalized);
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      if (defer) {
        commitTimerRef.current = window.setTimeout(() => {
          commitTimerRef.current = null;
          commitBoard(normalized);
        }, 380);
      } else {
        commitBoard(normalized);
      }
    },
    [commitBoard],
  );

  const displayBoard = preview ?? board;
  const activeSticker =
    displayBoard.stickers.find((item) => item.id === activeId) ?? null;

  const updateSticker = (
    id: string,
    patch: Partial<StickerItem>,
    defer = false,
  ) => {
    const current = boardRef.current;
    applyBoard(
      {
        ...current,
        stickers: current.stickers.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      },
      defer,
    );
  };

  const addSticker = (emoji = "✨", text = "") => {
    const current = boardRef.current;
    const next = createStickerItem(current.stickers.length, {
      emojis: emoji ? [emoji] : [],
      text,
      pattern:
        STICKER_PATTERNS[current.stickers.length % STICKER_PATTERNS.length].id,
    });
    applyBoard({ ...current, stickers: [...current.stickers, next] });
    setActiveId(next.id);
    setEditorOpen(true);
    setEditorTab("text");
  };

  const duplicateSticker = (sticker: StickerItem) => {
    const current = boardRef.current;
    const copy: StickerItem = {
      ...sticker,
      id: uid(),
      x: clamp(sticker.x + 0.045, 0.08, 0.92),
      y: clamp(sticker.y + 0.06, 0.1, 0.9),
    };
    applyBoard({ ...current, stickers: [...current.stickers, copy] });
    setActiveId(copy.id);
  };

  const deleteSticker = (id: string) => {
    const current = boardRef.current;
    applyBoard({
      ...current,
      stickers: current.stickers.filter((item) => item.id !== id),
    });
    setActiveId(null);
    setEditorOpen(false);
  };

  const bringToFront = (id: string) => {
    const current = boardRef.current;
    const target = current.stickers.find((item) => item.id === id);
    if (!target) return;
    applyBoard({
      ...current,
      stickers: [
        ...current.stickers.filter((item) => item.id !== id),
        target,
      ],
    });
  };

  const startDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    sticker: StickerItem,
  ) => {
    if (!pluginEnabled) return;
    if ((event.target as HTMLElement).closest("[data-sticker-action]")) return;
    if (event.button !== 0) return;
    event.stopPropagation();
    setActiveId(sticker.id);
    setEditorOpen(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const startBoard = boardRef.current;
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    let latest: StickerBoardData | null = null;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events may not support capture.
    }

    const handleMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;
      if (!moved && Math.abs(deltaX) + Math.abs(deltaY) < 3) return;
      moved = true;
      const halfWidth = sticker.width / 2;
      const halfHeight = sticker.height / 2;
      const centerX = clamp(
        sticker.x * rect.width + deltaX,
        halfWidth + 4,
        Math.max(halfWidth + 4, rect.width - halfWidth - 4),
      );
      const centerY = clamp(
        sticker.y * rect.height + deltaY,
        halfHeight + 4,
        Math.max(halfHeight + 4, rect.height - halfHeight - 4),
      );
      const next = normalizeStickerBoardData({
        ...startBoard,
        stickers: startBoard.stickers.map((item) =>
          item.id === sticker.id
            ? {
                ...item,
                x: centerX / rect.width,
                y: centerY / rect.height,
              }
            : item,
        ),
      });
      latest = next;
      setPreview(next);
      previewRef.current = next;
      moveEvent.preventDefault();
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      const finalBoard = latest ?? previewRef.current;
      if (moved && finalBoard) {
        commitBoard(finalBoard);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const startResize = (
    event: ReactPointerEvent<HTMLSpanElement>,
    sticker: StickerItem,
  ) => {
    if (!pluginEnabled) return;
    event.preventDefault();
    event.stopPropagation();
    const startBoard = boardRef.current;
    const startX = event.clientX;
    const startY = event.clientY;
    const canvasRect = canvasRef.current?.getBoundingClientRect() ?? null;
    let latest: StickerBoardData | null = null;
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      const width = clamp(
        sticker.width + (moveEvent.clientX - startX),
        104,
        320,
      );
      const height = clamp(
        sticker.height + (moveEvent.clientY - startY),
        76,
        240,
      );
      let nextX = sticker.x;
      let nextY = sticker.y;
      if (canvasRect && canvasRect.width > 0 && canvasRect.height > 0) {
        const halfWidth = width / 2;
        const halfHeight = height / 2;
        const centerX = clamp(
          sticker.x * canvasRect.width,
          halfWidth + 4,
          Math.max(halfWidth + 4, canvasRect.width - halfWidth - 4),
        );
        const centerY = clamp(
          sticker.y * canvasRect.height,
          halfHeight + 4,
          Math.max(halfHeight + 4, canvasRect.height - halfHeight - 4),
        );
        nextX = centerX / canvasRect.width;
        nextY = centerY / canvasRect.height;
      }
      moved = true;
      const next = normalizeStickerBoardData({
        ...startBoard,
        stickers: startBoard.stickers.map((item) =>
          item.id === sticker.id
            ? { ...item, x: nextX, y: nextY, width, height }
            : item,
        ),
      });
      latest = next;
      setPreview(next);
      previewRef.current = next;
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      const finalBoard = latest ?? previewRef.current;
      if (moved && finalBoard) commitBoard(finalBoard);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const handleBlankPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    setActiveId(null);
    setEditorOpen(false);
  };

  const renderStickers = () =>
    displayBoard.stickers.map((sticker, index) => (
      <div
        key={sticker.id}
        role="button"
        tabIndex={-1}
        className={cn(
          "sticker-item",
          `sticker-color-${sticker.color}`,
          `sticker-pattern-${sticker.pattern}`,
          sticker.id === activeId && "is-active",
        )}
        style={{
          left: `clamp(calc(${sticker.width / 2}px + 4px), ${
            sticker.x * 100
          }%, calc(100% - ${sticker.width / 2}px - 4px))`,
          top: `clamp(calc(${sticker.height / 2}px + 4px), ${
            sticker.y * 100
          }%, calc(100% - ${sticker.height / 2}px - 4px))`,
          width: sticker.width,
          height: sticker.height,
          zIndex: index + 1,
        }}
        onPointerDown={(event) => startDrag(event, sticker)}
        onDoubleClick={() => {
          if (!pluginEnabled) return;
          setActiveId(sticker.id);
          setEditorOpen(true);
          setEditorTab("text");
        }}
        aria-label={`贴纸 ${sticker.text || sticker.emojis.join("") || "空白"}`}
      >
        <span
          className={cn(
            "sticker-item-text",
            !sticker.text.trim() && "is-placeholder",
          )}
        >
          {sticker.text.trim() || (pluginEnabled ? "输入文字…" : "空白贴纸")}
        </span>
        {sticker.emojis.length > 0 && (
          <span className="sticker-item-emoji-row">
            {sticker.emojis.map((emoji, emojiIndex) => (
              <span
                key={`${emoji}-${emojiIndex}`}
                className="sticker-item-emoji"
              >
                {emoji}
              </span>
            ))}
          </span>
        )}
        {pluginEnabled && sticker.id === activeId && (
          <span
            className="sticker-resize-handle"
            data-sticker-action
            onPointerDown={(event) => startResize(event, sticker)}
            aria-hidden="true"
          />
        )}
      </div>
    ));

  const updateActiveText = (text: string) => {
    if (!activeSticker) return;
    updateSticker(activeSticker.id, { text }, true);
  };

  const toggleActiveEmoji = (emoji: string) => {
    if (!activeSticker) return;
    const next = toggleStickerEmoji(activeSticker.emojis, emoji);
    if (next.limited) {
      useAppStore
        .getState()
        .showToast(`每张贴纸最多固定 ${MAX_STICKER_EMOJIS} 个表情`);
      return;
    }
    if (next.changed) {
      updateSticker(activeSticker.id, { emojis: next.emojis });
    }
  };

  const updateActiveColor = (color: StickerColorId) => {
    if (!activeSticker) return;
    updateSticker(activeSticker.id, { color });
  };

  const updateActivePattern = (pattern: StickerItem["pattern"]) => {
    if (!activeSticker) return;
    updateSticker(activeSticker.id, { pattern });
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    toggleActiveEmoji(emojiData.emoji);
  };

  return (
    <NodeViewWrapper
      className="sticker-board-node"
      data-type="sticker-board"
      contentEditable={false}
    >
      <div className="sticker-board-head" data-drag-handle>
        <div className="sticker-board-heading">
          <span className="sticker-board-mark">
            <Smile size={15} />
          </span>
          <div>
            <strong>自由贴纸</strong>
            <span>{displayBoard.stickers.length} 张贴纸 · 可自由拖动与缩放</span>
          </div>
        </div>
        {pluginEnabled ? (
          <Button
            size="small"
            type="primary"
            ghost
            icon={<Plus size={14} />}
            onClick={() => addSticker("✨")}
          >
            添加贴纸
          </Button>
        ) : (
          <span className="sticker-board-disabled-tag">贴纸插件已关闭</span>
        )}
      </div>

      <div
        className={cn(
          "sticker-board-body",
          pluginEnabled && editorOpen && activeSticker && "has-editor",
        )}
        contentEditable={false}
      >
        <div
          ref={canvasRef}
          className={cn(
            "sticker-board-canvas",
            !pluginEnabled && "is-readonly",
          )}
          onPointerDown={handleBlankPointerDown}
        >
          {displayBoard.stickers.length === 0 ? (
            <div className="sticker-board-empty">
              <span className="sticker-board-empty-icon">
                <Smile size={22} />
              </span>
              <strong>
                {pluginEnabled ? "这张贴纸板还是空的" : "自由贴纸插件尚未启用"}
              </strong>
              <span>
                {pluginEnabled
                  ? "点击右上角“添加贴纸”，再自由摆放文字和表情"
                  : "已有贴纸会继续保留，在设置 → 插件中启用后即可编辑"}
              </span>
              {pluginEnabled && (
                <Button
                  type="primary"
                  icon={<Plus size={15} />}
                  onClick={() => addSticker("✨")}
                >
                  添加第一张贴纸
                </Button>
              )}
            </div>
          ) : (
            renderStickers()
          )}
        </div>

        <AnimatePresence initial={false}>
          {pluginEnabled && editorOpen && activeSticker && (
            <motion.aside
              className="sticker-editor-panel"
              variants={panelSlideVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onPointerDown={(event) => event.stopPropagation()}
            >
            <div className="sticker-editor-head">
              <div>
                <strong>编辑贴纸</strong>
                <span>文字与表情可以自由组合</span>
              </div>
              <Button
                type="text"
                size="small"
                shape="circle"
                icon={<X size={14} />}
                onClick={() => setEditorOpen(false)}
                aria-label="关闭贴纸编辑"
              />
            </div>
            <Segmented<EditorTab>
              block
              value={editorTab}
              onChange={setEditorTab}
              options={[
                { value: "text", label: "文字" },
                { value: "emoji", label: "表情" },
              ]}
            />

            {editorTab === "text" ? (
              <div className="sticker-editor-tab">
                <Input.TextArea
                  value={activeSticker.text}
                  onChange={(event) => updateActiveText(event.target.value)}
                  onBlur={() => {
                    if (commitTimerRef.current !== null) {
                      window.clearTimeout(commitTimerRef.current);
                      commitTimerRef.current = null;
                    }
                    commitBoard(boardRef.current);
                  }}
                  placeholder="输入贴纸文字，支持多行表达"
                  autoSize={{ minRows: 2, maxRows: 6 }}
                  maxLength={200}
                  showCount
                />
                <StickerDesignPicker
                  color={activeSticker.color}
                  pattern={activeSticker.pattern}
                  onColorChange={updateActiveColor}
                  onPatternChange={updateActivePattern}
                />
              </div>
            ) : (
              <div className="sticker-editor-tab sticker-emoji-tab">
                <div className="sticker-pinned-emojis">
                  <div className="sticker-pinned-head">
                    <div>
                      <strong>固定表情</strong>
                      <small>
                        {activeSticker.emojis.length}/{MAX_STICKER_EMOJIS}
                      </small>
                    </div>
                    {activeSticker.emojis.length > 0 && (
                      <Button
                        size="small"
                        type="text"
                        onClick={() =>
                          updateSticker(activeSticker.id, { emojis: [] })
                        }
                      >
                        清空
                      </Button>
                    )}
                  </div>
                  <div className="sticker-pinned-list">
                    {activeSticker.emojis.length ? (
                      activeSticker.emojis.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          className="sticker-pinned-chip"
                          onClick={() => toggleActiveEmoji(emoji)}
                          aria-label={`取消固定 ${emoji}`}
                          title="点击取消固定"
                        >
                          <span>{emoji}</span>
                          <X size={11} />
                        </button>
                      ))
                    ) : (
                      <span className="sticker-pinned-empty">
                        还没有固定表情
                      </span>
                    )}
                  </div>
                </div>
                <p className="sticker-emoji-hint">
                  点击下方表情固定到贴纸底部，再次点击可取消，最多固定{" "}
                  {MAX_STICKER_EMOJIS} 个。
                </p>
                <div className="sticker-emoji-picker-wrap">
                  <EmojiPickerReact
                    className="sticker-emoji-picker"
                    emojiData={zhEmojiData}
                    colorScheme={resolvedTheme}
                    emojiStyle={EmojiStyle.NATIVE}
                    width="100%"
                    height={240}
                    previewConfig={{ showPreview: false }}
                    autoFocusSearch={false}
                    lazyLoadEmojis={false}
                    labels={{
                      searchPlaceholder: "搜索表情，例如：开心、点赞",
                      searchLabel: "搜索贴纸表情",
                      categoryNavigation: "表情分类",
                    }}
                    onEmojiClick={handleEmojiClick}
                  />
                </div>
              </div>
            )}

            <div className="sticker-editor-actions">
              <Button
                size="small"
                icon={<Copy size={14} />}
                onClick={() => duplicateSticker(activeSticker)}
              >
                复制
              </Button>
              <Button
                size="small"
                icon={<ArrowUpToLine size={14} />}
                onClick={() => bringToFront(activeSticker.id)}
              >
                置顶
              </Button>
              <Button
                size="small"
                danger
                type="text"
                icon={<Trash2 size={14} />}
                onClick={() => deleteSticker(activeSticker.id)}
              >
                删除
              </Button>
            </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </NodeViewWrapper>
  );
}
