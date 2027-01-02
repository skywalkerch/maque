import {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button, Input, Popover, Segmented } from "antd";
import EmojiPickerReact, {
  EmojiStyle,
  type EmojiClickData,
} from "emoji-picker-react";
import zhEmojiData from "emoji-picker-react/data/emojis-zh";
import {
  ArrowUpToLine,
  Copy,
  Trash2,
  X,
} from "../../components/ui/icons";
import { useResolvedTheme } from "../../editor/theme";
import { registerPendingFlush } from "../../editor/bridge";
import { api } from "../../lib/api";
import { cn, uid } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import { usePluginEnabled } from "../hooks";
import {
  MAX_STICKER_EMOJIS,
  STICKER_COLORS,
  STICKER_PATTERNS,
  createStickerItem,
  decodeStickerBoard,
  normalizeStickerBoardData,
  toggleStickerEmoji,
  type StickerBoardData,
  type StickerColorId,
  type StickerItem,
  type StickerPatternId,
} from "./model";
import { StickerDesignPicker } from "./StickerDesignPicker";

export interface StickerSeed {
  text?: string;
  emoji?: string;
  emojis?: string[];
  color?: StickerColorId;
  pattern?: StickerPatternId;
}

export interface DocumentStickerLayerHandle {
  addSticker: (
    seeds?: StickerSeed[],
    anchor?: { x: number; y: number },
  ) => { ok: boolean; message: string };
}

type EditorTab = "text" | "emoji";

const PLUGIN_ID = "stickers";
const EMPTY_DATA: StickerBoardData = { version: 1, stickers: [] };
const DATA_KEY_PREFIX = "document:";
const EDGE_GAP = 12;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function stickerKey(documentId: string) {
  return `${DATA_KEY_PREFIX}${documentId}`;
}

export const DocumentStickerLayer = forwardRef<
  DocumentStickerLayerHandle,
  { documentId: string }
>(function DocumentStickerLayer({ documentId }, ref) {
  const pluginEnabled = usePluginEnabled("stickers");
  const resolvedTheme = useResolvedTheme();
  const [data, setData] = useState<StickerBoardData>(EMPTY_DATA);
  const [preview, setPreview] = useState<StickerBoardData | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>("text");
  const [loaded, setLoaded] = useState(false);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef<StickerBoardData>(EMPTY_DATA);
  const previewRef = useRef<StickerBoardData | null>(null);
  const commitTimerRef = useRef<number | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  const persistNow = useCallback(
    (targetDocumentId: string, next: StickerBoardData) => {
      const serialized = JSON.stringify(normalizeStickerBoardData(next));
      writeChainRef.current = writeChainRef.current
        .catch(() => undefined)
        .then(() =>
          api.setPluginData(
            PLUGIN_ID,
            stickerKey(targetDocumentId),
            serialized,
          ),
        )
        .catch((error) => {
          const message =
            error instanceof Error ? error.message : String(error);
          useAppStore
            .getState()
            .showToast(`贴纸保存失败：${message}`, "error");
        });
      return writeChainRef.current;
    },
    [],
  );

  useEffect(() => {
    const targetDocumentId = documentId;
    let cancelled = false;
    setLoaded(false);
    setData(EMPTY_DATA);
    dataRef.current = EMPTY_DATA;
    setPreview(null);
    previewRef.current = null;
    setActiveId(null);
    setEditorOpen(false);
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }

    void api
      .getPluginData(PLUGIN_ID, stickerKey(targetDocumentId))
      .then((raw) => {
        if (cancelled) return;
        const loadedData = raw ? decodeStickerBoard(raw) : EMPTY_DATA;
        dataRef.current = loadedData;
        setData(loadedData);
        setLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoaded(true);
      });

    return () => {
      cancelled = true;
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
        void persistNow(
          targetDocumentId,
          normalizeStickerBoardData(dataRef.current),
        );
      }
    };
  }, [documentId, persistNow]);

  const applyData = useCallback(
    (next: StickerBoardData, defer = false) => {
      const normalized = normalizeStickerBoardData(next);
      dataRef.current = normalized;
      setData(normalized);
      setPreview(null);
      previewRef.current = null;
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      const targetDocumentId = documentId;
      if (defer) {
        commitTimerRef.current = window.setTimeout(() => {
          commitTimerRef.current = null;
          void persistNow(
            targetDocumentId,
            normalizeStickerBoardData(dataRef.current),
          );
        }, 380);
      } else {
        void persistNow(targetDocumentId, normalized);
      }
    },
    [documentId, persistNow],
  );

  const flushPending = useCallback(async () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
      await persistNow(
        documentId,
        normalizeStickerBoardData(dataRef.current),
      );
      return;
    }
    await writeChainRef.current.catch(() => undefined);
  }, [documentId, persistNow]);

  useEffect(
    () => registerPendingFlush(() => flushPending()),
    [flushPending],
  );

  useEffect(() => {
    const hasActive = data.stickers.some((item) => item.id === activeId);
    if (activeId && !hasActive) {
      setActiveId(null);
      setEditorOpen(false);
    }
  }, [activeId, data.stickers]);

  useEffect(() => {
    if (!pluginEnabled) setEditorOpen(false);
  }, [pluginEnabled]);

  useEffect(() => {
    if (!editorOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (
        target.closest(".document-sticker-item") ||
        target.closest(".document-sticker-popover") ||
        target.closest(".document-sticker-editor") ||
        target.closest(".ant-popover")
      ) {
        return;
      }
      setEditorOpen(false);
      setActiveId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        setEditorOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [editorOpen]);

  useImperativeHandle(
    ref,
    () => ({
      addSticker: (seeds, anchor) => {
        if (!pluginEnabled) {
          return {
            ok: false,
            message: "自由贴纸插件已关闭，请先在设置 → 插件中启用。",
          };
        }
        if (!loaded) {
          return { ok: false, message: "贴纸正在加载，请稍后再试。" };
        }
        const layer = layerRef.current;
        const rect = layer?.getBoundingClientRect();
        let baseX = 0.5;
        let baseY = 0.34;
        if (rect && rect.width > 0 && rect.height > 0 && anchor) {
          baseX = clamp(
            (anchor.x - rect.left) / rect.width,
            0.14,
            0.86,
          );
          baseY = clamp(
            (anchor.y - rect.top) / rect.height,
            0.1,
            0.88,
          );
        }
        const seedList = seeds?.length ? seeds.slice(0, 24) : [{}];
        const current = dataRef.current;
        const created = seedList.map((seed, index) => {
          const column = index % 3;
          const row = Math.floor(index / 3);
          const hasEmojiConfig =
            Array.isArray(seed.emojis) || typeof seed.emoji === "string";
          const emojis = Array.isArray(seed.emojis)
            ? seed.emojis
            : seed.emoji
              ? [seed.emoji]
              : ["✨"];
          return createStickerItem(current.stickers.length + index, {
            text: String(seed.text ?? "").slice(0, 300),
            emojis: hasEmojiConfig ? emojis : ["✨"],
            color:
              seed.color ??
              STICKER_COLORS[
                (current.stickers.length + index) % STICKER_COLORS.length
              ].id,
            pattern:
              seed.pattern ??
              STICKER_PATTERNS[
                (current.stickers.length + index) % STICKER_PATTERNS.length
              ].id,
            x: baseX + (column - 1) * 0.075,
            y: baseY + row * 0.16 + (index === 0 ? 0 : 0.045),
          });
        });
        applyData({
          version: 1,
          stickers: [...current.stickers, ...created],
        });
        const newest = created[created.length - 1];
        setActiveId(newest.id);
        setEditorTab("text");
        setEditorOpen(true);
        return {
          ok: true,
          message: `已贴放 ${created.length} 张自由贴纸`,
        };
      },
    }),
    [applyData, loaded, pluginEnabled],
  );

  const displayData = preview ?? data;
  const activeSticker =
    displayData.stickers.find((item) => item.id === activeId) ?? null;

  const updateSticker = (
    id: string,
    patch: Partial<StickerItem>,
    defer = false,
  ) => {
    const current = dataRef.current;
    applyData(
      {
        ...current,
        stickers: current.stickers.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      },
      defer,
    );
  };

  const duplicateSticker = (sticker: StickerItem) => {
    const current = dataRef.current;
    const copy: StickerItem = {
      ...sticker,
      id: uid(),
      x: clamp(sticker.x + 0.045, 0.08, 0.92),
      y: clamp(sticker.y + 0.06, 0.1, 0.9),
    };
    applyData({ ...current, stickers: [...current.stickers, copy] });
    setActiveId(copy.id);
  };

  const deleteSticker = (id: string) => {
    const current = dataRef.current;
    applyData({
      ...current,
      stickers: current.stickers.filter((item) => item.id !== id),
    });
    setActiveId(null);
    setEditorOpen(false);
  };

  const bringToFront = (id: string) => {
    const current = dataRef.current;
    const target = current.stickers.find((item) => item.id === id);
    if (!target) return;
    applyData({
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
    const wasActive = activeId === sticker.id;
    setActiveId(sticker.id);
    if (!wasActive) setEditorOpen(false);
    const layer = layerRef.current;
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    const startData = dataRef.current;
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
        halfWidth + EDGE_GAP,
        Math.max(halfWidth + EDGE_GAP, rect.width - halfWidth - EDGE_GAP),
      );
      const centerY = clamp(
        sticker.y * rect.height + deltaY,
        halfHeight + EDGE_GAP,
        Math.max(
          halfHeight + EDGE_GAP,
          rect.height - halfHeight - EDGE_GAP,
        ),
      );
      const next = normalizeStickerBoardData({
        ...startData,
        stickers: startData.stickers.map((item) =>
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
      if (moved) {
        const finalData = latest ?? previewRef.current;
        if (finalData) applyData(finalData);
        else {
          setPreview(null);
          previewRef.current = null;
        }
      } else {
        setPreview(null);
        previewRef.current = null;
        setEditorOpen(true);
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
    const layer = layerRef.current;
    if (!layer) return;
    const rect = layer.getBoundingClientRect();
    const startData = dataRef.current;
    const startX = event.clientX;
    const startY = event.clientY;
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
      const halfWidth = width / 2;
      const halfHeight = height / 2;
      const centerX = clamp(
        sticker.x * rect.width,
        halfWidth + EDGE_GAP,
        Math.max(halfWidth + EDGE_GAP, rect.width - halfWidth - EDGE_GAP),
      );
      const centerY = clamp(
        sticker.y * rect.height,
        halfHeight + EDGE_GAP,
        Math.max(
          halfHeight + EDGE_GAP,
          rect.height - halfHeight - EDGE_GAP,
        ),
      );
      moved = true;
      const next = normalizeStickerBoardData({
        ...startData,
        stickers: startData.stickers.map((item) =>
          item.id === sticker.id
            ? {
                ...item,
                x: centerX / rect.width,
                y: centerY / rect.height,
                width,
                height,
              }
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
      if (moved) {
        const finalData = latest ?? previewRef.current;
        if (finalData) applyData(finalData);
        else {
          setPreview(null);
          previewRef.current = null;
        }
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  const togglePinnedEmoji = (id: string, emoji: string) => {
    const current = dataRef.current.stickers.find((item) => item.id === id);
    if (!current) return;
    const next = toggleStickerEmoji(current.emojis, emoji);
    if (next.limited) {
      useAppStore
        .getState()
        .showToast(`每张贴纸最多固定 ${MAX_STICKER_EMOJIS} 个表情`);
      return;
    }
    if (next.changed) {
      updateSticker(id, { emojis: next.emojis });
    }
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    if (!activeSticker) return;
    togglePinnedEmoji(activeSticker.id, emojiData.emoji);
  };

  const renderEditorPanel = (sticker: StickerItem) => (
    <div
      className="sticker-editor-panel document-sticker-editor"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="sticker-editor-head">
        <div>
          <strong>编辑贴纸</strong>
          <span>直接贴在文档任意位置</span>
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
            value={sticker.text}
            onChange={(event) =>
              updateSticker(sticker.id, { text: event.target.value }, true)
            }
            onBlur={() => void flushPending()}
            placeholder="输入贴纸文字，支持多行表达"
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={200}
            showCount
          />
          <StickerDesignPicker
            color={sticker.color}
            pattern={sticker.pattern}
            onColorChange={(color) => updateSticker(sticker.id, { color })}
            onPatternChange={(pattern) =>
              updateSticker(sticker.id, { pattern })
            }
          />
        </div>
      ) : (
        <div className="sticker-editor-tab sticker-emoji-tab">
          <div className="sticker-pinned-emojis">
            <div className="sticker-pinned-head">
              <div>
                <strong>固定表情</strong>
                <small>
                  {sticker.emojis.length}/{MAX_STICKER_EMOJIS}
                </small>
              </div>
              {sticker.emojis.length > 0 && (
                <Button
                  size="small"
                  type="text"
                  onClick={() => updateSticker(sticker.id, { emojis: [] })}
                >
                  清空
                </Button>
              )}
            </div>
            <div className="sticker-pinned-list">
              {sticker.emojis.length ? (
                sticker.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="sticker-pinned-chip"
                    onClick={() => togglePinnedEmoji(sticker.id, emoji)}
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
          onClick={() => duplicateSticker(sticker)}
        >
          复制
        </Button>
        <Button
          size="small"
          icon={<ArrowUpToLine size={14} />}
          onClick={() => bringToFront(sticker.id)}
        >
          置顶
        </Button>
        <Button
          size="small"
          danger
          type="text"
          icon={<Trash2 size={14} />}
          onClick={() => deleteSticker(sticker.id)}
        >
          删除
        </Button>
      </div>
    </div>
  );

  return (
    <div
      ref={layerRef}
      className={cn(
        "document-sticker-layer",
        !pluginEnabled && "is-readonly",
      )}
      aria-label="文档自由贴纸层"
    >
      {displayData.stickers.map((sticker, index) => {
        const itemNode = (
          <div
            role="button"
            tabIndex={pluginEnabled ? 0 : -1}
            className={cn(
              "sticker-item document-sticker-item",
              `sticker-color-${sticker.color}`,
              `sticker-pattern-${sticker.pattern}`,
              sticker.id === activeId && "is-active",
            )}
            style={{
              left: `clamp(calc(${sticker.width / 2}px + ${EDGE_GAP}px), ${
                sticker.x * 100
              }%, calc(100% - ${sticker.width / 2}px - ${EDGE_GAP}px))`,
              top: `clamp(calc(${sticker.height / 2}px + ${EDGE_GAP}px), ${
                sticker.y * 100
              }%, calc(100% - ${sticker.height / 2}px - ${EDGE_GAP}px))`,
              width: sticker.width,
              height: sticker.height,
              zIndex: index + 1,
            }}
            onPointerDown={(event) => startDrag(event, sticker)}
            onDoubleClick={(event) => {
              if (!pluginEnabled) return;
              event.stopPropagation();
              setActiveId(sticker.id);
              setEditorTab("text");
              setEditorOpen(true);
            }}
            onKeyDown={(event) => {
              if (!pluginEnabled) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setActiveId(sticker.id);
                setEditorOpen(true);
              } else if (event.key === "Delete" || event.key === "Backspace") {
                event.preventDefault();
                deleteSticker(sticker.id);
              }
            }}
            aria-label={`贴纸 ${sticker.text || sticker.emojis.join("") || "空白"}`}
          >
            <span
              className={cn(
                "sticker-item-text",
                !sticker.text.trim() && "is-placeholder",
              )}
            >
              {sticker.text.trim() ||
                (pluginEnabled ? "输入文字…" : "只读贴纸")}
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
        );

        if (pluginEnabled && sticker.id === activeId) {
          return (
            <Popover
              key={sticker.id}
              open={editorOpen}
              trigger={[]}
              placement="rightTop"
              arrow={false}
              destroyOnHidden
              autoAdjustOverflow
              rootClassName="document-sticker-popover"
              styles={{
                root: { padding: 0 },
                container: {
                  padding: 0,
                  background: "transparent",
                  boxShadow: "none",
                },
              }}
              onOpenChange={(open) => {
                if (!open) setEditorOpen(false);
              }}
              content={renderEditorPanel(sticker)}
            >
              {itemNode}
            </Popover>
          );
        }
        return <Fragment key={sticker.id}>{itemNode}</Fragment>;
      })}
    </div>
  );
});
