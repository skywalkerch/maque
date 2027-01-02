import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Input, type InputRef } from "antd";
import { AnimatePresence, motion } from "motion/react";
import { TWEEN_EXIT, TWEEN_FAST } from "../../lib/motion";
import { FileText, Image, Search, StickyNote } from "../ui/icons";
import type { Editor } from "@tiptap/react";
import { getCaretCoords } from "../../editor/caret";
import { useAppStore } from "../../store/useAppStore";
import { getMemoTitle, makeExcerpt } from "../../lib/utils";
import { markdownToPlainText } from "../../lib/markdown";
import { useDisabledPlugins } from "../../plugins/hooks";
import { isPluginEnabled } from "../../plugins/registry";
import { isImageWikiTarget } from "../../lib/wiki";

type ContentKind = "doc" | "memo" | "image";
type ContentPickerMode = "reference" | "mention" | "wiki" | "embed";

interface PickerEntry {
  key: string;
  kind: ContentKind;
  id: string;
  title: string;
  subtitle: string;
  excerpt: string;
  updatedAt: number;
  bookName?: string;
}

export function ContentPicker({
  editor,
  open,
  mode,
  onClose,
}: {
  editor: Editor;
  open: boolean;
  mode: ContentPickerMode;
  onClose: (refocusEditor?: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [position, setPosition] = useState({
    left: 24,
    top: 96,
    placement: "bottom" as "bottom" | "top",
  });
  const inputRef = useRef<InputRef | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const documents = useAppStore((state) => state.documents);
  const memos = useAppStore((state) => state.memos);
  const currentDocId = useAppStore((state) => state.document?.id ?? null);
  const disabledPlugins = useDisabledPlugins();
  const memosEnabled = isPluginEnabled("memos", disabledPlugins);

  const entries = useMemo<PickerEntry[]>(() => {
    const docEntries: PickerEntry[] = documents
      .filter(
        (doc) =>
          !doc.isDeleted &&
          ((mode !== "reference" && mode !== "mention") ||
            doc.id !== currentDocId),
      )
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .map((doc) => ({
        key: `doc-${doc.id}`,
        kind: "doc",
        id: doc.id,
        title: doc.title || "无标题文档",
        subtitle: doc.bookName || "知识库文档",
        excerpt: doc.excerpt || "",
        updatedAt: doc.updatedAt,
        bookName: doc.bookName,
      }));
    const includeMemos =
      memosEnabled && (mode === "reference" || mode === "mention");
    const memoEntries: PickerEntry[] = includeMemos
      ? [...memos]
          .sort((left, right) => right.updatedAt - left.updatedAt)
          .map((memo) => {
            const plain = markdownToPlainText(memo.content);
            return {
              key: `memo-${memo.id}`,
              kind: "memo",
              id: memo.id,
              title: getMemoTitle(memo),
              subtitle: memo.tags.length
                ? `小记 · ${memo.tags.join(" ")}`
                : "小记",
              excerpt: makeExcerpt(plain, 80),
              updatedAt: memo.updatedAt,
            };
          })
      : [];
    return [...docEntries, ...memoEntries];
  }, [currentDocId, documents, memos, memosEnabled, mode]);

  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const imageEntry: PickerEntry[] =
      mode === "embed" && isImageWikiTarget(query.trim())
        ? [
            {
              key: "embed-image-url",
              kind: "image",
              id: query.trim(),
              title: "嵌入图片",
              subtitle: "按图片地址嵌入",
              excerpt: query.trim(),
              updatedAt: Date.now(),
            },
          ]
        : [];
    if (!keyword) return [...imageEntry, ...entries].slice(0, 24);
    const tokens = keyword.split(/\s+/).filter(Boolean);
    const matches = entries
      .filter((entry) => {
        const haystack = [
          entry.title,
          entry.subtitle,
          entry.excerpt,
          entry.bookName ?? "",
          entry.kind === "doc" ? "文档 知识库 doc" : "小记 memo",
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 24);
    return [...imageEntry, ...matches].slice(0, 24);
  }, [entries, keyword, mode, query]);

  const grouped = useMemo(() => {
    const docs = filtered.filter((entry) => entry.kind === "doc");
    const notes = filtered.filter((entry) => entry.kind === "memo");
    const images = filtered.filter((entry) => entry.kind === "image");
    if (mode === "wiki" || mode === "embed") {
      return [{ title: "文档", entries: [...images, ...docs] }].filter(
        (section) => section.entries.length > 0,
      );
    }
    return [
      { title: "文档", entries: [...images, ...docs] },
      { title: "小记", entries: notes },
    ].filter((section) => section.entries.length > 0);
  }, [filtered, mode]);

  useLayoutEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    inputRef.current?.focus();
  }, [open, mode]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const selected = filtered[selectedIndex];
    if (selected) {
      itemRefs.current.get(selected.key)?.scrollIntoView({ block: "nearest" });
    }
  }, [filtered, open, selectedIndex]);

  const reposition = () => {
    if (!open) return;
    const panel = panelRef.current;
    const panelWidth = panel?.offsetWidth || 392;
    const panelHeight = panel?.offsetHeight || 420;
    const margin = 12;
    const gap = 8;
    let caret = {
      left: Math.max(margin, (window.innerWidth - panelWidth) / 2),
      top: 96,
      bottom: 124,
    };
    try {
      const coords = getCaretCoords(editor);
      caret = { left: coords.left, top: coords.top, bottom: coords.bottom };
    } catch {
      // Keep the fallback position when the caret rect is unavailable.
    }
    const maxLeft = Math.max(margin, window.innerWidth - panelWidth - margin);
    const left = Math.min(Math.max(margin, caret.left), maxLeft);
    const below = caret.bottom + gap;
    const above = caret.top - panelHeight - gap;
    let top = below;
    let placement: "bottom" | "top" = "bottom";
    if (below + panelHeight > window.innerHeight - margin) {
      if (above >= margin) {
        top = above;
        placement = "top";
      } else {
        top = Math.max(margin, window.innerHeight - panelHeight - margin);
      }
    }
    setPosition({ left, top, placement });
  };

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
    const frame = window.requestAnimationFrame(reposition);
    return () => window.cancelAnimationFrame(frame);
  }, [filtered.length, open, query]);

  useEffect(() => {
    if (!open) return;
    const handleResize = () => reposition();
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      onClose(false);
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("pointerdown", handleOutsidePointer, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointerdown", handleOutsidePointer, true);
    };
  }, [onClose, open]);

  const execute = (entry: PickerEntry | undefined) => {
    if (!entry) return;
    const insertAt = editor.state.selection.to;
    onClose(false);
    if (mode === "wiki") {
      if (entry.kind !== "doc") return;
      const wikiLink = {
        type: "wikiLink",
        attrs: {
          target: entry.title,
          label: entry.title,
          targetId: entry.id,
          targetTitle: entry.title,
        },
      };
      const inline = [wikiLink, { type: "text", text: " " }];
      const { $from } = editor.state.selection;
      if ($from.parent.inlineContent) {
        editor.chain().focus().insertContent(inline).run();
      } else {
        editor
          .chain()
          .focus()
          .insertContentAt(insertAt, {
            type: "paragraph",
            content: inline,
          })
          .run();
      }
      return;
    }
    if (mode === "embed") {
      if (entry.kind === "doc") {
        editor
          .chain()
          .focus()
          .insertContentAt(insertAt, {
            type: "wikiEmbed",
            attrs: {
              target: entry.title,
              label: "",
              targetId: entry.id,
              targetTitle: entry.title,
              kind: "doc",
              src: "",
              width: 0,
              height: 0,
            },
          })
          .run();
      } else if (entry.kind === "image") {
        editor
          .chain()
          .focus()
          .insertContentAt(insertAt, {
            type: "wikiEmbed",
            attrs: {
              target: entry.id,
              label: "",
              targetId: "",
              targetTitle: "",
              kind: "image",
              src: entry.id,
              width: 0,
              height: 0,
            },
          })
          .run();
      }
      return;
    }
    if (mode === "reference") {
      if (entry.kind === "doc") {
        editor
          .chain()
          .focus()
          .insertContentAt(insertAt, {
            type: "docReference",
            attrs: {
              docId: entry.id,
              title: entry.title,
              excerpt: entry.excerpt,
              bookName: entry.bookName ?? "",
              updatedAt: entry.updatedAt,
            },
          })
          .run();
      } else {
        editor
          .chain()
          .focus()
          .insertContentAt(insertAt, {
            type: "memoBlock",
            attrs: {
              memoId: entry.id,
              title: entry.title,
              excerpt: entry.excerpt,
              updatedAt: entry.updatedAt,
            },
          })
          .run();
      }
      return;
    }
    const mention = {
      type: "mention",
      attrs: {
        targetType: entry.kind,
        targetId: entry.id,
        label: entry.title,
      },
    };
    const inline = [mention, { type: "text", text: " " }];
    const { $from } = editor.state.selection;
    if ($from.parent.inlineContent) {
      editor.chain().focus().insertContent(inline).run();
    } else {
      editor
        .chain()
        .focus()
        .insertContentAt(insertAt, {
          type: "paragraph",
          content: inline,
        })
        .run();
    }
  };

  const flatResults = grouped.flatMap((section) => section.entries);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.section
          ref={panelRef}
          className="command-palette command-palette-v2 content-picker"
          role="dialog"
          aria-modal="false"
          aria-label={
            mode === "mention"
              ? "提及内容"
              : mode === "wiki"
                ? "插入双链"
                : mode === "embed"
                  ? "插入嵌入"
                  : "插入知识库内容"
          }
          style={{
            left: position.left,
            top: position.top,
            transformOrigin:
              position.placement === "bottom" ? "top left" : "bottom left",
          }}
          initial={{
            opacity: 0,
            scale: 0.96,
            y: position.placement === "bottom" ? -6 : 6,
          }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: TWEEN_FAST }}
          exit={{ opacity: 0, scale: 0.97, y: -4, transition: TWEEN_EXIT }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onClose(true);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              if (flatResults.length) {
                setSelectedIndex(
                  (current) => (current + 1) % flatResults.length,
                );
              }
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              if (flatResults.length) {
                setSelectedIndex(
                  (current) =>
                    (current - 1 + flatResults.length) % flatResults.length,
                );
              }
            } else if (event.key === "Enter") {
              event.preventDefault();
              execute(flatResults[selectedIndex]);
            }
          }}
        >
          <div className="command-palette-search">
            <Search size={16} />
            <Input
              ref={inputRef}
              variant="borderless"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedIndex(0);
              }}
              placeholder={
                mode === "mention"
                  ? "搜索要提及的文档或小记…"
                  : mode === "wiki"
                    ? "搜索要链接的文档…"
                    : mode === "embed"
                      ? "搜索要嵌入的文档，或输入图片地址…"
                      : "搜索要引用的知识库内容…"
              }
              aria-label={
                mode === "mention"
                  ? "搜索提及内容"
                  : mode === "wiki"
                    ? "搜索双链文档"
                    : mode === "embed"
                      ? "搜索嵌入内容"
                      : "搜索知识库内容"
              }
              autoComplete="off"
              spellCheck={false}
            />
            <span className="content-picker-hint">
              {mode === "mention"
                ? "@"
                : mode === "wiki"
                  ? "/sl"
                  : mode === "embed"
                    ? "/qrd"
                    : "/yq"}
            </span>
          </div>
          <div
            className="command-palette-list command-palette-scroll"
            role="listbox"
          >
            {flatResults.length ? (
              <div className="command-result-list">
                {grouped.map((section) => (
                  <div key={section.title}>
                    <div className="command-section-title">
                      {section.title}
                    </div>
                    {section.entries.map((entry) => {
                      const index = flatResults.indexOf(entry);
                      const active = index === selectedIndex;
                      return (
                        <button
                          key={entry.key}
                          ref={(element) => {
                            if (element) {
                              itemRefs.current.set(entry.key, element);
                            } else {
                              itemRefs.current.delete(entry.key);
                            }
                          }}
                          type="button"
                          role="option"
                          tabIndex={-1}
                          aria-selected={active}
                          className={`command-palette-item${
                            active ? " active" : ""
                          }`}
                          onMouseMove={() => setSelectedIndex(index)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => execute(entry)}
                        >
                          <span className="command-palette-icon">
                            {entry.kind === "doc" ? (
                              <FileText size={17} />
                            ) : entry.kind === "image" ? (
                              <Image size={17} />
                            ) : (
                              <StickyNote size={17} />
                            )}
                          </span>
                          <span className="command-palette-copy">
                            <strong>{entry.title}</strong>
                            <small>
                              {entry.excerpt || entry.subtitle}
                            </small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="command-palette-empty">
                <Search size={20} />
                <strong>
                  {mode === "wiki"
                    ? "没有找到可链接的文档"
                    : mode === "embed"
                      ? "没有找到可嵌入的内容"
                      : "没有找到可引用的内容"}
                </strong>
                <span>
                  {mode === "embed"
                    ? "试试文档标题，或输入以图片后缀结尾的地址"
                    : "试试文档标题、小记标签或关键词"}
                </span>
              </div>
            )}
          </div>
          <footer className="command-palette-footer">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
              选择
            </span>
            <span>
              <kbd>Enter</kbd>
              {mode === "mention"
                ? "提及"
                : mode === "wiki"
                  ? "插入双链"
                  : mode === "embed"
                    ? "嵌入"
                    : "引用"}
            </span>
            <span>
              <kbd>Esc</kbd>
              关闭
            </span>
          </footer>
        </motion.section>
      )}
    </AnimatePresence>,
    document.body,
  );
}
