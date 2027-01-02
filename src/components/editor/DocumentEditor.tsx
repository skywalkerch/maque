import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  EditorContent,
  useEditor,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import FontSize from "@tiptap/extension-text-style/font-size";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import {
  CalendarBlock,
  Callout,
  CheckinBlock,
  Column,
  ColumnsBlock,
  DatabaseBlock,
  DateInline,
  DetailsBlock,
  DiagramBlock,
  DocReference,
  DrawingBlock,
  EmojiRow,
  EmbedBlock,
  EncryptedBlock,
  FileBlock,
  FootnoteDef,
  FootnoteRef,
  GalleryBlock,
  KanbanBlock,
  MarkdownPaste,
  Mention,
  Math as MathExtension,
  MathBlock,
  MathInline,
  MemoBlock,
  PollBlock,
  StickerBoard,
  Subscript,
  Superscript,
  SizedImage,
  WhiteboardBlock,
  WikiEmbed,
  WikiLink,
} from "../../editor/extensions";
import { MultiTabCodeBlock, codeLowlight } from "../../editor/codeBlock";
import { MarkdownInlineRules } from "../../editor/markdownInline";
import {
  BlockFormatting,
  FormattingExtras,
  FormattingShortcuts,
} from "../../editor/formatting";
import {
  registerEditorFlush,
  registerDocumentAgentBridge,
  registerHeadingJump,
  type AgentBlockSpec,
  type DocumentAgentEdit,
  type DrawingKind,
  type DrawingEditDetail,
  type EmbedEditDetail,
  type WhiteboardEditDetail,
} from "../../editor/bridge";
import { api } from "../../lib/api";
import {
  MAX_BLOCK_EMOJIS,
  parseBlockEmojis,
  addBlockEmoji,
} from "../../lib/emojiRow";
import {
  openExternalUrl,
  pickImageFile,
  pickImageFiles,
  pickLocalFile,
  readImageAsDataUrl,
} from "../../lib/desktop";
import {
  htmlToMarkdown,
  markdownToHtml,
} from "../../lib/markdown";
import {
  estimateWordCount,
  formatClock,
  formatCount,
  isSafeHttpUrl,
  makeExcerpt,
} from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import { getFontStack } from "../../theme/appearance";
import type {
  DocumentDetail,
  OutlineItem,
} from "../../types";
import { AppIcon, DOCUMENT_ICON_CHOICES } from "../ui/Icon";
import { GripVertical, Smile } from "../ui/icons";
import { EditorToolbar } from "./EditorToolbar";
import { TableContextToolbar } from "./TableContextToolbar";
import { SelectionBubbleMenu } from "./SelectionBubbleMenu";
import {
  EmbedDialog,
  LinkDialog,
  type EmbedDialogResult,
} from "./EditorDialogs";
import { CommandPalette } from "./CommandPalette";
import { ContentPicker } from "./ContentPicker";
import { DrawingModal, preloadDrawingCanvas } from "./DrawingModal";
import { WhiteboardModal } from "./WhiteboardModal";
import { EmojiPicker } from "./EmojiPicker";
import { openAgentChat } from "../../lib/agent/events";
import { matchesBinding, shortcutFor } from "../../lib/shortcuts";
import {
  DocumentStickerLayer,
  type DocumentStickerLayerHandle,
  type StickerSeed,
} from "../../plugins/stickers/DocumentStickerLayer";

function stripTrailingEmptyParagraphs(html: string) {
  let result = html.trim();
  const trailingEmpty = /<p(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>$/i;
  while (trailingEmpty.test(result)) {
    result = result.replace(trailingEmpty, "").trim();
  }
  return result;
}

function resolveTopLevelBlockRange(editor: Editor, element: Element) {
  const view = editor.view;
  const doc = view.state.doc;
  try {
    const pos = view.posAtDOM(element, 0);
    for (const candidate of [pos, Math.max(0, pos - 1), pos + 1]) {
      if (candidate > doc.content.size) continue;
      const $pos = doc.resolve(candidate);
      const start = $pos.depth >= 1 && $pos.node(1).type.name !== "doc"
        ? $pos.before(1)
        : candidate;
      const node = doc.nodeAt(start);
      if (!node) continue;
      const dom = view.nodeDOM(start);
      if (
        dom === element ||
        (dom instanceof Element &&
          (dom.contains(element) || element.contains(dom)))
      ) {
        return { start, end: start + node.nodeSize };
      }
    }
  } catch {
    // Fall through to matching the rendered top-level child.
  }
  let found: { start: number; end: number } | null = null;
  doc.forEach((node, offset) => {
    if (found) return;
    const dom = view.nodeDOM(offset);
    if (
      dom === element ||
      (dom instanceof Element &&
        (dom.contains(element) || element.contains(dom)))
    ) {
      found = { start: offset, end: offset + node.nodeSize };
    }
  });
  return found;
}

const EDITOR_EXTENSIONS = [
  StarterKit.configure({
    codeBlock: false,
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    link: {
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: {
        rel: "noopener noreferrer nofollow",
        target: "_blank",
      },
    },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Table.configure({ resizable: true, allowTableNodeSelection: true }),
  TableRow,
  TableHeader,
  TableCell,
  TextAlign.configure({
    types: ["heading", "paragraph", "math", "mathBlock", "image"],
  }),
  TextStyle,
  FontSize,
  Color,
  Highlight.configure({ multicolor: true }),
  SizedImage,
  Placeholder.configure({
    placeholder: "输入内容，支持 Markdown 快捷语法、粘贴转换和本地图片…",
  }),
  CharacterCount,
  MultiTabCodeBlock.configure({ lowlight: codeLowlight }),
  Callout,
  DrawingBlock,
  WhiteboardBlock,
  DiagramBlock,
  EmojiRow,
  DetailsBlock,
  Column,
  ColumnsBlock,
  GalleryBlock,
  CalendarBlock,
  DateInline,
  PollBlock,
  CheckinBlock,
  EncryptedBlock,
  FileBlock,
  KanbanBlock,
  Mention,
  WikiLink,
  WikiEmbed,
  FootnoteRef,
  FootnoteDef,
  Superscript,
  Subscript,
  MathExtension,
  MathBlock,
  MathInline,
  EmbedBlock,
  MemoBlock,
  DatabaseBlock,
  StickerBoard,
  DocReference,
  MarkdownPaste,
  MarkdownInlineRules,
  BlockFormatting,
  FormattingExtras,
  FormattingShortcuts,
];

type EditorDialogState =
  | {
      kind: "drawing";
      mode: "insert" | "edit";
      pos?: number;
      drawingKind: DrawingKind;
      scene: string;
      svg: string;
      title: string;
    }
  | {
      kind: "whiteboard";
      mode: "insert" | "edit";
      pos?: number;
      scene: string;
      svg: string;
      title: string;
    }
  | {
      kind: "embed";
      mode: "insert" | "edit";
      pos?: number;
      initial?: EmbedDialogResult;
    }
  | {
      kind: "link";
      initialUrl: string;
      initialText: string;
      hasSelection: boolean;
      insideLink: boolean;
    }
  | null;

type ContentPickerMode = "reference" | "mention" | "wiki" | "embed";

function getInitialContent(doc: DocumentDetail): JSONContent | string {
  const rawJson = doc.contentJson?.trim();
  let parsedDoc: JSONContent | null = null;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Partial<JSONContent>;
      if (parsed && parsed.type === "doc" && Array.isArray(parsed.content)) {
        parsedDoc = parsed as JSONContent;
        const emptyJson =
          parsed.content.length === 0 ||
          parsed.content.every(
            (node) =>
              node.type === "paragraph" &&
              !node.content?.some(
                (child) =>
                  typeof child.text === "string" && child.text.trim().length > 0,
              ),
          );
        if (!emptyJson) return parsedDoc;
      }
    } catch {
      // Fall back to the HTML or Markdown snapshots below.
    }
  }
  if (doc.contentHtml?.trim() && doc.contentHtml.trim() !== "<p></p>") {
    return doc.contentHtml;
  }
  if (doc.contentMarkdown?.trim()) {
    return markdownToHtml(doc.contentMarkdown);
  }
  if (parsedDoc) return parsedDoc;
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}

export function DocumentEditor({ doc }: { doc: DocumentDetail }) {
  const settings = useAppStore((state) => state.settings);
  const [initialContent] = useState(() => getInitialContent(doc));
  const [title, setTitle] = useState(doc.title);
  const [icon, setIcon] = useState(doc.icon || "file-text");
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [dialog, setDialog] = useState<EditorDialogState>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [contentPicker, setContentPicker] =
    useState<ContentPickerMode | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [blockEmojiHover, setBlockEmojiHover] = useState<{
    start: number;
    end: number;
    left: number;
    top: number;
  } | null>(null);
  const [blockEmojiTarget, setBlockEmojiTarget] = useState<{
    pos: number;
    anchor: { left: number; top: number; bottom: number };
  } | null>(null);
  const hadDialogRef = useRef(false);

  const editorRef = useRef<Editor | null>(null);
  const stickerLayerRef = useRef<DocumentStickerLayerHandle | null>(null);
  const titleRef = useRef(doc.title);
  const iconRef = useRef(doc.icon || "file-text");
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const iconButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleComposingRef = useRef(false);
  const revisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const baselineHtmlRef = useRef<string | null>(null);
  const hasEditorChangeRef = useRef(false);
  const baselineTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const scheduleTimerRef = useRef<number | null>(null);
  const outlineTimerRef = useRef<number | null>(null);
  const lastOutlineSignatureRef = useRef("");
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const scheduleSaveRef = useRef<() => void>(() => {});
  const saveNowRef = useRef<() => Promise<void>>(async () => {});
  const markDirtyRef = useRef<() => void>(() => {});
  const scheduleOutlineRef = useRef<() => void>(() => {});
  const openCommandRef = useRef<() => void>(() => {});
  const openMentionRef = useRef<() => void>(() => {});
  const dialogOpenRef = useRef(false);
  const commandOpenRef = useRef(false);
  const contentPickerRef = useRef<ContentPickerMode | null>(null);
  const emojiPickerOpenRef = useRef(false);
  const blockEmojiTargetRef = useRef<{
    pos: number;
    anchor: { left: number; top: number; bottom: number };
  } | null>(null);
  const lastHoverBlockRef = useRef<Element | null>(null);
  const dragSnapshotRef = useRef<
    Array<{ element: HTMLElement; top: number }>
  >([]);
  dialogOpenRef.current = Boolean(dialog);
  commandOpenRef.current = commandOpen;
  contentPickerRef.current = contentPicker;
  emojiPickerOpenRef.current = emojiPickerOpen || Boolean(blockEmojiTarget);
  blockEmojiTargetRef.current = blockEmojiTarget;

  const queueSave = useCallback(() => {
    if (scheduleTimerRef.current !== null) {
      window.clearTimeout(scheduleTimerRef.current);
    }
    const delay = Math.max(250, settingsRef.current.autoSaveDelay || 800);
    scheduleTimerRef.current = window.setTimeout(() => {
      scheduleTimerRef.current = null;
      void saveNowRef.current();
    }, delay);
  }, []);

  const markDirty = useCallback(() => {
    revisionRef.current += 1;
    useAppStore.getState().setSaveStatus("dirty");
    queueSave();
  }, [queueSave]);

  const collectOutline = useCallback((editor: Editor) => {
    const items: OutlineItem[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "heading") {
        const text = node.textContent.trim();
        if (text) {
          items.push({
            id: `heading-${pos}`,
            level: Number(node.attrs.level ?? 1),
            text,
            position: pos,
          });
        }
      }
    });
    const signature = JSON.stringify(items);
    if (signature !== lastOutlineSignatureRef.current) {
      lastOutlineSignatureRef.current = signature;
      useAppStore.getState().setOutline(items);
    }
  }, []);

  const scheduleOutlineUpdate = useCallback(
    (delay = 360) => {
      if (outlineTimerRef.current !== null) {
        window.clearTimeout(outlineTimerRef.current);
      }
      const tick = () => {
        const currentEditor = editorRef.current;
        if (!currentEditor || currentEditor.isDestroyed) return;
        if (currentEditor.view.composing) {
          outlineTimerRef.current = window.setTimeout(tick, 260);
          return;
        }
        outlineTimerRef.current = null;
        collectOutline(currentEditor);
      };
      outlineTimerRef.current = window.setTimeout(tick, delay);
    },
    [collectOutline],
  );

  const saveNow = useCallback(async (): Promise<void> => {
    if (scheduleTimerRef.current !== null) {
      window.clearTimeout(scheduleTimerRef.current);
      scheduleTimerRef.current = null;
    }

    for (;;) {
      const currentEditor = editorRef.current;
      if (!currentEditor || currentEditor.isDestroyed) return;

      if (currentEditor.view.composing || titleComposingRef.current) {
        if (revisionRef.current > savedRevisionRef.current) queueSave();
        return;
      }

      if (inFlightRef.current) {
        await inFlightRef.current.catch(() => undefined);
        continue;
      }

      if (revisionRef.current <= savedRevisionRef.current) return;

      const targetRevision = revisionRef.current;
      useAppStore.getState().setSaveStatus("saving");

      const task = (async () => {
        const activeEditor = editorRef.current;
        if (!activeEditor || activeEditor.isDestroyed) return;
        const contentHtml = activeEditor.getHTML();
        const contentJson = JSON.stringify(activeEditor.getJSON());
        const contentText = activeEditor.getText({ blockSeparator: "\n" });
        const contentMarkdown = htmlToMarkdown(contentHtml);
        const summary = await api.saveDocument({
          id: doc.id,
          title: titleRef.current.trim() || "无标题文档",
          icon: iconRef.current,
          contentJson,
          contentHtml,
          contentMarkdown,
          contentText,
          excerpt: makeExcerpt(contentText),
          wordCount: estimateWordCount(contentText),
        });
        savedRevisionRef.current = targetRevision;
        const state = useAppStore.getState();
        state.applySavedSummary(summary, {
          contentJson,
          contentHtml,
          contentMarkdown,
          contentText,
        });
        if (revisionRef.current <= savedRevisionRef.current) {
          state.setSaveStatus("saved", summary.updatedAt);
        }
      })();

      inFlightRef.current = task;
      try {
        await task;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        useAppStore.getState().setSaveStatus("error");
        useAppStore.getState().showToast(`保存失败：${message}`, "error");
        if (scheduleTimerRef.current !== null) {
          window.clearTimeout(scheduleTimerRef.current);
        }
        scheduleTimerRef.current = window.setTimeout(() => {
          scheduleTimerRef.current = null;
          void saveNowRef.current();
        }, 3000);
        return;
      } finally {
        if (inFlightRef.current === task) inFlightRef.current = null;
      }
    }
  }, [doc.id, queueSave]);

  const editor = useEditor({
    extensions: EDITOR_EXTENSIONS,
    content: initialContent,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "tiptap-editor",
        spellcheck: settingsRef.current.spellcheck ? "true" : "false",
        lang: "zh-CN",
      },
      handleClick: (_view, _pos, event) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
        const target =
          event.target instanceof Element
            ? event.target.closest("a[href]")
            : null;
        const href = target?.getAttribute("href") ?? "";
        if (!isSafeHttpUrl(href)) return false;
        event.preventDefault();
        void openExternalUrl(href);
        return true;
      },
      handleKeyDown: (view, event) => {
        if (event.isComposing || event.keyCode === 229) return false;
        if (
          event.key === "@" &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          const { $from, empty } = view.state.selection;
          if (
            empty &&
            $from.parent.isTextblock &&
            !$from.parent.type.spec.code &&
            !$from.marks().some((mark) => mark.type.name === "code") &&
            ($from.parentOffset === 0 ||
              /\s/.test(
                view.state.doc.textBetween(
                  $from.pos - 1,
                  $from.pos,
                  undefined,
                  "\ufffc",
                ),
              ))
          ) {
            event.preventDefault();
            openMentionRef.current();
            return true;
          }
        }
        if (
          event.key === "/" &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          const { $from, empty } = view.state.selection;
          if (
            empty &&
            $from.parent.isTextblock &&
            !$from.parent.type.spec.code &&
            !$from.marks().some((mark) => mark.type.name === "code") &&
            ($from.parentOffset === 0 ||
              /\s/.test(
                view.state.doc.textBetween(
                  $from.pos - 1,
                  $from.pos,
                  undefined,
                  "\ufffc",
                ),
              ))
          ) {
            event.preventDefault();
            openCommandRef.current();
            return true;
          }
        }
        return false;
      },
    },
    onCreate: ({ editor: createdEditor }) => {
      editorRef.current = createdEditor;
      baselineHtmlRef.current = null;
      hasEditorChangeRef.current = false;
      if (baselineTimerRef.current !== null) {
        window.clearTimeout(baselineTimerRef.current);
      }
      baselineTimerRef.current = window.setTimeout(() => {
        baselineTimerRef.current = null;
        if (createdEditor.isDestroyed) return;
        baselineHtmlRef.current = createdEditor.getHTML();
      }, 0);
      createdEditor.view.dom.spellcheck = settingsRef.current.spellcheck;
      collectOutline(createdEditor);
      scheduleOutlineRef.current();
    },
    onUpdate: ({ editor: currentEditor }) => {
      if (!hasEditorChangeRef.current) {
        if (baselineHtmlRef.current === null) {
          return;
        }
        const currentHtml = currentEditor.getHTML();
        if (
          stripTrailingEmptyParagraphs(currentHtml) ===
          stripTrailingEmptyParagraphs(baselineHtmlRef.current)
        ) {
          baselineHtmlRef.current = currentHtml;
          return;
        }
        hasEditorChangeRef.current = true;
      }
      markDirtyRef.current();
      scheduleOutlineRef.current();
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    if (editor) {
      const root = editor.view.dom;
      root.spellcheck = settings.spellcheck;
    }
  }, [editor, settings.spellcheck]);

  useEffect(
    () => () => {
      if (baselineTimerRef.current !== null) {
        window.clearTimeout(baselineTimerRef.current);
        baselineTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    scheduleSaveRef.current = queueSave;
    saveNowRef.current = saveNow;
    markDirtyRef.current = markDirty;
    scheduleOutlineRef.current = () => scheduleOutlineUpdate();
  }, [markDirty, queueSave, saveNow, scheduleOutlineUpdate]);

  useEffect(() => registerEditorFlush(() => saveNowRef.current()), []);

  useEffect(() => {
    const hideHover = () => {
      lastHoverBlockRef.current = null;
      setBlockEmojiHover(null);
    };
    window.addEventListener("scroll", hideHover, true);
    return () => window.removeEventListener("scroll", hideHover, true);
  }, []);

  useEffect(
    () => () => {
      document.body.classList.remove("is-block-dragging");
    },
    [],
  );

  const handleBlockDragStart = useCallback(() => {
    const dom = editorRef.current?.view.dom;
    if (!dom) return;
    const snapshot: Array<{ element: HTMLElement; top: number }> = [];
    const viewportHeight = window.innerHeight;
    Array.from(dom.children).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      const rect = child.getBoundingClientRect();
      if (rect.bottom < -600 || rect.top > viewportHeight + 600) return;
      snapshot.push({ element: child, top: rect.top });
    });
    dragSnapshotRef.current = snapshot;
    document.body.classList.add("is-block-dragging");
  }, []);

  const handleBlockDragEnd = useCallback(() => {
    document.body.classList.remove("is-block-dragging");
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = [];
    if (
      !snapshot.length ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const animateReorder = () => {
      snapshot.forEach(({ element, top }) => {
        if (!element.isConnected) return;
        const nextTop = element.getBoundingClientRect().top;
        const delta = top - nextTop;
        if (
          Math.abs(delta) < 0.5 ||
          Math.abs(delta) > window.innerHeight * 2 ||
          typeof element.animate !== "function"
        ) {
          return;
        }
        try {
          element.animate(
            [
              { transform: `translateY(${delta}px)` },
              { transform: "translateY(0)" },
            ],
            {
              duration: 200,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          );
        } catch {
          // The reorder itself already finished; skip decorative motion.
        }
      });
    };
    window.requestAnimationFrame(() => window.requestAnimationFrame(animateReorder));
  }, []);

  const handleEditorMouseMove = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!editor || dialogOpenRef.current) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const dom = editor.view.dom;
      if (target.closest(".block-emoji-trigger")) return;
      if (!dom.contains(target)) {
        if (lastHoverBlockRef.current) {
          lastHoverBlockRef.current = null;
          setBlockEmojiHover(null);
        }
        return;
      }
      if (target.closest(".block-emoji-row")) {
        lastHoverBlockRef.current = null;
        setBlockEmojiHover(null);
        return;
      }
      let block: Element | null = target;
      while (block && block.parentElement !== dom) {
        block = block.parentElement;
      }
      if (!block) return;
      if (lastHoverBlockRef.current === block) return;
      lastHoverBlockRef.current = block;
      const range = resolveTopLevelBlockRange(editor, block);
      if (!range) {
        setBlockEmojiHover(null);
        return;
      }
      const rect = block.getBoundingClientRect();
      setBlockEmojiHover({
        start: range.start,
        end: range.end,
        left: Math.max(10, Math.min(window.innerWidth - 42, rect.right + 8)),
        top: Math.max(8, Math.min(window.innerHeight - 44, rect.top + 2)),
      });
    },
    [editor],
  );

  const hideEditorBlockTrigger = useCallback(() => {
    lastHoverBlockRef.current = null;
    setBlockEmojiHover(null);
  }, []);

  const openBlockEmojiPicker = useCallback(() => {
    const hover = blockEmojiHover;
    if (!hover) return;
    lastHoverBlockRef.current = null;
    setBlockEmojiHover(null);
    setCommandOpen(false);
    setContentPicker(null);
    setEmojiPickerOpen(false);
    setBlockEmojiTarget({
      pos: hover.end,
      anchor: { left: hover.left, top: hover.top, bottom: hover.top + 26 },
    });
  }, [blockEmojiHover]);

  const applyBlockEmoji = useCallback((targetPos: number, emoji: string) => {
    const current = editorRef.current;
    if (!current || current.isDestroyed) return;
    const rowType = current.schema.nodes.emojiRow;
    if (!rowType) return;
    const existing = current.state.doc.nodeAt(targetPos);
    if (existing?.type.name === "emojiRow") {
      const result = addBlockEmoji(
        parseBlockEmojis(existing.attrs.emojis),
        emoji,
      );
      if (result.limited) {
        useAppStore
          .getState()
          .showToast(`每行最多添加 ${MAX_BLOCK_EMOJIS} 个表情`, "default");
        return;
      }
      if (result.duplicate) {
        useAppStore.getState().showToast("这个表情已经添加过了", "default");
        return;
      }
      if (!result.changed) return;
      const tr = current.state.tr.setNodeMarkup(targetPos, undefined, {
        ...existing.attrs,
        emojis: JSON.stringify(result.emojis),
      });
      current.view.dispatch(tr);
      return;
    }
    current
      .chain()
      .focus()
      .insertContentAt(targetPos, {
        type: "emojiRow",
        attrs: { emojis: JSON.stringify([emoji]) },
      })
      .run();
  }, []);

  useEffect(() => {
    if (!editor) return;
    const applyEdit = (
      edit: DocumentAgentEdit,
    ): { ok: boolean; message: string } => {
      const current = editorRef.current;
      if (!current || current.isDestroyed) {
        return { ok: false, message: "当前没有可编辑的文档" };
      }
      const html = markdownToHtml(edit.markdown);
      if (!html || html === "<p></p>") {
        return { ok: false, message: "没有可写入的内容" };
      }
      const { from, to } = current.state.selection;
      if (edit.mode === "replace-document") {
        current
          .chain()
          .focus()
          .setContent(html, { emitUpdate: true })
          .run();
        return { ok: true, message: "已替换当前文档正文" };
      }
      if (edit.mode === "append") {
        current.chain().focus("end").insertContent(html).run();
        return { ok: true, message: "已追加到文档末尾" };
      }
      if (edit.mode === "replace-selection" && to > from) {
        current
          .chain()
          .focus()
          .setTextSelection({ from, to })
          .insertContent(html)
          .run();
        return { ok: true, message: "已替换当前选区" };
      }
      current
        .chain()
        .focus()
        .setTextSelection(to)
        .insertContent(html)
        .run();
      return { ok: true, message: "已插入到当前光标位置" };
    };

    const insertBlock = (
      block: AgentBlockSpec,
    ): { ok: boolean; message: string } => {
      const current = editorRef.current;
      if (!current || current.isDestroyed) {
        return { ok: false, message: "请先打开或创建一篇文档" };
      }
      if (block.type === "stickers" || block.type === "stickerBoard") {
        const result = stickerLayerRef.current?.addSticker(block.stickers);
        return result?.ok
          ? { ok: true, message: result.message }
          : {
              ok: false,
              message: result?.message ?? "文档贴纸层尚未准备好",
            };
      }
      const insertAt = current.state.selection.to;
      let content: Parameters<typeof current.commands.insertContentAt>[1] | null =
        null;
      let label = "";
      if (block.type === "formula") {
        const latex = block.latex.trim();
        if (!latex) return { ok: false, message: "公式内容不能为空" };
        content = {
          type: "math",
          attrs: {
            latex,
            textAlign: block.align ?? "left",
          },
        };
        label = "公式";
      } else if (block.type === "mermaid") {
        if (!block.code.trim()) {
          return { ok: false, message: "Mermaid 代码不能为空" };
        }
        content = {
          type: "diagramBlock",
          attrs: { code: block.code.trim(), svg: "" },
        };
        label = "Mermaid 图表";
      } else if (block.type === "callout") {
        const tone = block.tone ?? "info";
        const emoji =
          tone === "tip"
            ? "✨"
            : tone === "success"
              ? "✅"
              : tone === "warning"
                ? "⚠️"
                : tone === "danger"
                  ? "🚨"
                  : "💡";
        content = {
          type: "callout",
          attrs: { type: tone, emoji },
          content: block.text.trim()
            ? [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: block.text.trim() }],
                },
              ]
            : [{ type: "paragraph" }],
        };
        label = "提示块";
      } else if (block.type === "table") {
        const rows = block.rows.filter((row) => row.length > 0);
        if (!rows.length) return { ok: false, message: "表格至少需要一行" };
        const width = Math.max(...rows.map((row) => row.length));
        const escapeCell = (value: string) =>
          String(value ?? "")
            .replace(/\|/g, "\\|")
            .replace(/\r?\n/g, "<br>");
        const lines = [
          `| ${Array.from({ length: width }, (_, index) => escapeCell(rows[0][index] ?? "")).join(" | ")} |`,
          `| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
          ...rows
            .slice(1)
            .map(
              (row) =>
                `| ${Array.from({ length: width }, (_, index) => escapeCell(row[index] ?? "")).join(" | ")} |`,
            ),
        ];
        content = markdownToHtml(lines.join("\n"));
        label = "表格";
      } else if (block.type === "drawing") {
        content = {
          type: "drawingBlock",
          attrs: {
            kind: block.kind,
            title: block.title.trim() || (block.kind === "mindmap" ? "未命名脑图" : "未命名画板"),
            scene: block.scene,
            svg: "",
          },
        };
        label = block.kind === "mindmap" ? "思维导图" : "画板";
      } else if (block.type === "whiteboard") {
        content = {
          type: "whiteboardBlock",
          attrs: {
            title: block.title?.trim() || "自由画板",
            scene: block.scene,
            svg: block.svg ?? "",
          },
        };
        label = "自由画板";
      } else if (block.type === "image") {
        if (!block.src.trim()) return { ok: false, message: "图片地址不能为空" };
        content = {
          type: "image",
          attrs: {
            src: block.src,
            alt: block.alt ?? "导入图片",
          },
        };
        label = "图片";
      } else if (block.type === "divider") {
        content = { type: "horizontalRule" };
        label = "分割线";
      }
      if (!content) return { ok: false, message: "不支持的块类型" };
      current
        .chain()
        .focus()
        .insertContentAt(insertAt, content)
        .run();
      return { ok: true, message: `已插入${label}` };
    };

    return registerDocumentAgentBridge({
      getSnapshot: () => {
        const current = editorRef.current;
        if (!current || current.isDestroyed) return null;
        const { from, to } = current.state.selection;
        return {
          id: doc.id,
          title: titleRef.current.trim() || "无标题文档",
          markdown: htmlToMarkdown(current.getHTML()).trim(),
          text: current.getText({ blockSeparator: "\n" }),
          selection: { from, to },
          selectionText:
            to > from
              ? current.state.doc
                  .textBetween(from, to, "\n\n", "\n")
                  .trim()
              : "",
        };
      },
      applyEdit,
      insertBlock,
      setTitle: (nextTitle) => {
        const clean = nextTitle.trim().slice(0, 160);
        if (!clean) return false;
        setTitle(clean);
        titleRef.current = clean;
        markDirtyRef.current();
        return true;
      },
    });
  }, [doc.id, editor]);

  useEffect(() => {
    let cancelled = false;
    const preload = () => {
      if (cancelled) return;
      void preloadDrawingCanvas().catch(() => undefined);
    };
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(preload, { timeout: 1800 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const timer = window.setTimeout(preload, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented
      ) {
        return;
      }
      const binding = shortcutFor(
        useAppStore.getState().settings,
        "commandPalette",
      );
      if (!binding || !matchesBinding(event, binding)) return;
      if (dialogOpenRef.current || commandOpenRef.current) return;
      if (contentPickerRef.current || emojiPickerOpenRef.current) {
        event.preventDefault();
        event.stopPropagation();
        setContentPicker(null);
        setEmojiPickerOpen(false);
        setBlockEmojiTarget(null);
        setBlockEmojiHover(null);
        setCommandOpen(true);
        return;
      }
      const editorElement = editorRef.current?.view.dom;
      if (!editorElement) return;
      const target = event.target instanceof Node ? event.target : null;
      const inEditor = Boolean(target && editorElement.contains(target));
      const active = document.activeElement;
      const focusNeutral = active === null || active === document.body;
      if (!inEditor && !focusNeutral) return;
      event.preventDefault();
      event.stopPropagation();
      openCommandRef.current();
    };
    window.addEventListener("keydown", handleGlobalKeyDown, true);
    return () =>
      window.removeEventListener("keydown", handleGlobalKeyDown, true);
  }, []);

  useEffect(() => {
    openCommandRef.current = () => {
      if (dialogOpenRef.current || commandOpenRef.current) return;
      setContentPicker(null);
      setEmojiPickerOpen(false);
      setCommandOpen(true);
    };
  }, []);

  useEffect(() => {
    openMentionRef.current = () => {
      if (dialogOpenRef.current || commandOpenRef.current) return;
      setEmojiPickerOpen(false);
      setContentPicker("mention");
    };
  }, []);

  useEffect(() => {
    if (dialog) {
      hadDialogRef.current = true;
      return;
    }
    if (!hadDialogRef.current) return;
    hadDialogRef.current = false;
    const restore = () => {
      if (dialogOpenRef.current || commandOpenRef.current) return;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      editorRef.current?.commands.focus();
    };
    const first = window.setTimeout(restore, 120);
    const second = window.setTimeout(restore, 380);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(second);
    };
  }, [dialog]);

  useEffect(
    () =>
      registerHeadingJump((position) => {
        const currentEditor = editorRef.current;
        if (!currentEditor || currentEditor.isDestroyed) return;
        currentEditor.chain().focus(position + 1).scrollIntoView().run();
      }),
    [],
  );

  useEffect(() => {
    const handleDrawing = (event: Event) => {
      const detail = (event as CustomEvent<DrawingEditDetail>).detail;
      setDialog({
        kind: "drawing",
        mode: detail.mode,
        pos: detail.pos,
        drawingKind: detail.kind ?? "board",
        scene: detail.scene,
        svg: detail.svg,
        title: detail.title,
      });
    };
    const handleEmbed = (event: Event) => {
      const detail = (event as CustomEvent<EmbedEditDetail>).detail;
      setDialog({
        kind: "embed",
        mode: "edit",
        pos: detail.pos,
        initial: {
          url: detail.url,
          title: detail.title,
          provider: detail.provider,
          kind: detail.kind,
          iframeSrc: detail.iframeSrc,
          renderMode: detail.renderMode,
        },
      });
    };
    const handleWhiteboard = (event: Event) => {
      const detail = (event as CustomEvent<WhiteboardEditDetail>).detail;
      setDialog({
        kind: "whiteboard",
        mode: detail.mode,
        pos: detail.pos,
        scene: detail.scene,
        svg: detail.svg,
        title: detail.title,
      });
    };
    window.addEventListener("maque:drawing-editor", handleDrawing);
    window.addEventListener("maque:embed-editor", handleEmbed);
    window.addEventListener("maque:whiteboard-editor", handleWhiteboard);
    return () => {
      window.removeEventListener("maque:drawing-editor", handleDrawing);
      window.removeEventListener("maque:embed-editor", handleEmbed);
      window.removeEventListener("maque:whiteboard-editor", handleWhiteboard);
    };
  }, []);

  useEffect(() => {
    if (!iconPickerOpen) return;
    const close = (event: MouseEvent) => {
      if (!iconPickerRef.current?.contains(event.target as Node)) {
        setIconPickerOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIconPickerOpen(false);
      iconButtonRef.current?.focus();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [iconPickerOpen]);

  useLayoutEffect(() => {
    const input = titleInputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 168)}px`;
  }, [title]);

  useEffect(
    () => () => {
      if (scheduleTimerRef.current !== null) {
        window.clearTimeout(scheduleTimerRef.current);
      }
      if (outlineTimerRef.current !== null) {
        window.clearTimeout(outlineTimerRef.current);
      }
    },
    [],
  );

  const handleTitleChange = (value: string) => {
    setTitle(value);
    titleRef.current = value;
    markDirtyRef.current();
  };

  const openLinkDialog = () => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    const { from, to, empty } = currentEditor.state.selection;
    const href = String(currentEditor.getAttributes("link").href ?? "");
    setDialog({
      kind: "link",
      initialUrl: href,
      initialText: empty
        ? ""
        : currentEditor.state.doc.textBetween(from, to, " "),
      hasSelection: !empty,
      insideLink: Boolean(href),
    });
  };

  const handleInsertImage = async () => {
    try {
      const file = await pickImageFile();
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        useAppStore.getState().showToast("图片不能超过 8 MB", "error");
        return;
      }
      const source = await readImageAsDataUrl(file);
      const currentEditor = editorRef.current;
      if (!currentEditor) return;
      currentEditor.chain().focus().setImage({ src: source, alt: file.name }).run();
    } catch (error) {
      useAppStore.getState().showToast(
        error instanceof Error ? error.message : "图片插入失败",
        "error",
      );
    }
  };

  const handleInsertGallery = async (variant: "gallery" | "album") => {
    try {
      const files = await pickImageFiles();
      if (!files.length) return;
      const images: Array<{ src: string; alt: string }> = [];
      for (const file of files) {
        if (file.size > 8 * 1024 * 1024) {
          useAppStore.getState().showToast(`${file.name} 超过 8 MB，已跳过`, "error");
          continue;
        }
        try {
          images.push({
            src: await readImageAsDataUrl(file),
            alt: file.name,
          });
        } catch {
          // Skip unreadable images while keeping the rest.
        }
      }
      if (!images.length) return;
      const currentEditor = editorRef.current;
      if (!currentEditor) return;
      const insertAt = currentEditor.state.selection.to;
      currentEditor
        .chain()
        .focus()
        .insertContentAt(insertAt, {
          type: "galleryBlock",
          attrs: { variant, images: JSON.stringify(images) },
        })
        .run();
    } catch (error) {
      useAppStore.getState().showToast(
        error instanceof Error ? error.message : "图片插入失败",
        "error",
      );
    }
  };

  const handleInsertLocalFile = async () => {
    try {
      const picked = await pickLocalFile();
      if (!picked) return;
      const currentEditor = editorRef.current;
      if (!currentEditor) return;
      const insertAt = currentEditor.state.selection.to;
      currentEditor
        .chain()
        .focus()
        .insertContentAt(insertAt, {
          type: "fileBlock",
          attrs: picked,
        })
        .run();
    } catch (error) {
      useAppStore.getState().showToast(
        error instanceof Error ? error.message : "本地文件插入失败",
        "error",
      );
    }
  };

  const handleDrawingSave = (result: {
    kind: DrawingKind;
    scene: string;
    svg: string;
    title: string;
  }) => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    if (
      dialog?.kind === "drawing" &&
      dialog.mode === "edit" &&
      typeof dialog.pos === "number"
    ) {
      const position = dialog.pos;
      currentEditor
        .chain()
        .focus()
        .command(({ tr }) => {
          const target = tr.doc.nodeAt(position);
          if (!target || target.type.name !== "drawingBlock") return false;
          tr.setNodeMarkup(position, undefined, result);
          return true;
        })
        .run();
    } else {
      const insertAt =
        dialog?.kind === "drawing" && typeof dialog.pos === "number"
          ? dialog.pos
          : currentEditor.state.selection.to;
      currentEditor
        .chain()
        .focus()
        .insertContentAt(insertAt, { type: "drawingBlock", attrs: result })
        .run();
    }
    setDialog(null);
  };

  const openDrawing = useCallback((kind: DrawingKind) => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    const insertAt = currentEditor.state.selection.to;
    currentEditor
      .chain()
      .focus()
      .insertContentAt(insertAt, {
        type: "drawingBlock",
        attrs: {
          kind,
          scene: "",
          svg: "",
          title: kind === "mindmap" ? "未命名脑图" : "未命名画板",
        },
      })
      .run();
  }, []);

  const handleWhiteboardSave = (result: {
    scene: string;
    svg: string;
    title: string;
  }) => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    if (
      dialog?.kind === "whiteboard" &&
      dialog.mode === "edit" &&
      typeof dialog.pos === "number"
    ) {
      const position = dialog.pos;
      currentEditor
        .chain()
        .focus()
        .command(({ tr }) => {
          const target = tr.doc.nodeAt(position);
          if (!target || target.type.name !== "whiteboardBlock") return false;
          tr.setNodeMarkup(position, undefined, result);
          return true;
        })
        .run();
    } else {
      const insertAt =
        dialog?.kind === "whiteboard" && typeof dialog.pos === "number"
          ? dialog.pos
          : currentEditor.state.selection.to;
      currentEditor
        .chain()
        .focus()
        .insertContentAt(insertAt, {
          type: "whiteboardBlock",
          attrs: result,
        })
        .run();
    }
    setDialog(null);
  };

  const openWhiteboard = useCallback(() => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    setDialog({
      kind: "whiteboard",
      mode: "insert",
      pos: currentEditor.state.selection.to,
      scene: "",
      svg: "",
      title: "未命名画板",
    });
  }, []);

  const openAiPanel = useCallback(() => {
    openAgentChat();
  }, []);

  const handleAddDocumentSticker = useCallback(
    (stickers?: StickerSeed[]) => {
      const current = editorRef.current;
      let anchor: { x: number; y: number } | undefined;
      if (current && !current.isDestroyed) {
        try {
          const coords = current.view.coordsAtPos(
            current.state.selection.to,
          );
          anchor = { x: coords.left + 18, y: coords.top + 22 };
        } catch {
          anchor = undefined;
        }
      }
      const result = stickerLayerRef.current?.addSticker(stickers, anchor);
      if (!result) {
        useAppStore
          .getState()
          .showToast("文档贴纸层尚未准备好，请稍后再试。", "error");
        return;
      }
      if (!result.ok) {
        useAppStore.getState().showToast(result.message, "error");
      }
    },
    [],
  );

  const closeCommandPalette = useCallback((refocusEditor = true) => {
    setCommandOpen(false);
    if (refocusEditor) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest(".command-palette")) {
        active.blur();
      }
      editorRef.current?.commands.focus();
    }
  }, []);

  const closeContentPicker = useCallback((refocusEditor = true) => {
    setContentPicker(null);
    if (refocusEditor) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest(".content-picker")) {
        active.blur();
      }
      editorRef.current?.commands.focus();
    }
  }, []);

  const closeEmojiPicker = useCallback((refocusEditor = true) => {
    setEmojiPickerOpen(false);
    setBlockEmojiTarget(null);
    if (refocusEditor) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest(".emoji-picker")) {
        active.blur();
      }
      editorRef.current?.commands.focus();
    }
  }, []);

  const handleEmbedApply = (value: EmbedDialogResult) => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;
    if (
      dialog?.kind === "embed" &&
      dialog.mode === "edit" &&
      typeof dialog.pos === "number"
    ) {
      const position = dialog.pos;
      currentEditor
        .chain()
        .focus()
        .command(({ tr }) => {
          const target = tr.doc.nodeAt(position);
          if (!target || target.type.name !== "embed") return false;
          tr.setNodeMarkup(position, undefined, value);
          return true;
        })
        .run();
    } else {
      const insertAt =
        dialog?.kind === "embed" && typeof dialog.pos === "number"
          ? dialog.pos
          : currentEditor.state.selection.to;
      currentEditor
        .chain()
        .focus()
        .insertContentAt(insertAt, { type: "embed", attrs: value })
        .run();
    }
    setDialog(null);
  };

  const pageStyle = {
    "--editor-font-family": getFontStack(settings.editorFontFamily),
    "--editor-font-size": `${settings.editorFontSize}px`,
    "--editor-line-height": String(settings.lineHeight),
    "--paper-width": `${settings.paperWidth}px`,
  } as CSSProperties;

  return (
    <div className="document-editor-page" style={pageStyle}>
      <article className="editor-paper">
        <header className="document-title-area">
          <div className="title-icon-wrap" ref={iconPickerRef}>
            <button
              ref={iconButtonRef}
              type="button"
              className="title-icon-button"
              onClick={() => setIconPickerOpen((open) => !open)}
              title="更换文档图标"
              aria-label="更换文档图标"
              aria-haspopup="dialog"
              aria-expanded={iconPickerOpen}
            >
              <AppIcon name={icon} size={30} strokeWidth={1.7} />
            </button>
            {iconPickerOpen && (
              <div className="icon-picker-popover">
                <span className="icon-picker-title">文档图标</span>
                <div className="icon-picker-grid">
                  {DOCUMENT_ICON_CHOICES.map((choice) => (
                    <button
                      key={choice.name}
                      type="button"
                      className={icon === choice.name ? "active" : ""}
                      title={choice.label}
                      onClick={() => {
                        setIcon(choice.name);
                        iconRef.current = choice.name;
                        setIconPickerOpen(false);
                        markDirtyRef.current();
                      }}
                    >
                      <AppIcon name={choice.name} size={18} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <textarea
            ref={titleInputRef}
            className="document-title-input"
            value={title}
            rows={1}
            placeholder="无标题文档"
            spellCheck={false}
            onChange={(event) => handleTitleChange(event.target.value)}
            onCompositionStart={() => {
              titleComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              titleComposingRef.current = false;
              if (revisionRef.current > savedRevisionRef.current) {
                scheduleSaveRef.current();
              }
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                editorRef.current?.commands.focus("start");
              }
            }}
          />
        </header>

        {editor ? (
          <>
            <EditorToolbar
              editor={editor}
              defaultFontSize={`${settings.editorFontSize}px`}
              onInsertImage={() => void handleInsertImage()}
              onInsertLink={openLinkDialog}
              onInsertEmbed={() =>
                setDialog({
                  kind: "embed",
                  mode: "insert",
                  pos: editor.state.selection.to,
                })
              }
              onOpenDrawing={openDrawing}
              onOpenWhiteboard={openWhiteboard}
              onAddSticker={() => handleAddDocumentSticker()}
            />
            {!dialog &&
              !commandOpen &&
              !contentPicker &&
              !emojiPickerOpen &&
              !blockEmojiTarget && (
              <TableContextToolbar editor={editor} />
            )}
            <div
              className="editor-surface"
              onMouseMove={handleEditorMouseMove}
              onMouseLeave={hideEditorBlockTrigger}
            >
              <EditorContent editor={editor} className="editor-content" />
              {blockEmojiHover &&
                !blockEmojiTarget &&
                !emojiPickerOpen &&
                !dialog && (
                  <button
                    type="button"
                    className="block-emoji-trigger"
                    style={{
                      left: `${blockEmojiHover.left}px`,
                      top: `${blockEmojiHover.top}px`,
                    }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={openBlockEmojiPicker}
                    title="为这个块添加表情行"
                    aria-label="为这个块添加表情行"
                  >
                    <Smile size={14} />
                  </button>
                )}
              <DocumentStickerLayer
                ref={stickerLayerRef}
                documentId={doc.id}
              />
            </div>
            <DragHandle
              editor={editor}
              className="block-drag-handle"
              nested={{ edgeDetection: "left" }}
              onElementDragStart={handleBlockDragStart}
              onElementDragEnd={handleBlockDragEnd}
            >
              <span className="block-drag-handle-grip" aria-hidden="true">
                <GripVertical size={15} />
              </span>
            </DragHandle>
            <SelectionBubbleMenu editor={editor} onInsertLink={openLinkDialog} />
            <CommandPalette
              editor={editor}
              open={commandOpen}
              onClose={closeCommandPalette}
              onInsertImage={() => void handleInsertImage()}
              onInsertLink={openLinkDialog}
              onInsertEmbed={() =>
                setDialog({
                  kind: "embed",
                  mode: "insert",
                  pos: editor.state.selection.to,
                })
              }
              onOpenDrawing={openDrawing}
              onOpenWhiteboard={openWhiteboard}
              onAddSticker={() => handleAddDocumentSticker()}
              onOpenAi={openAiPanel}
              onInsertGallery={(variant) => void handleInsertGallery(variant)}
              onInsertLocalFile={() => void handleInsertLocalFile()}
              onOpenEmojiPicker={() => {
                setContentPicker(null);
                setBlockEmojiTarget(null);
                setBlockEmojiHover(null);
                setEmojiPickerOpen(true);
              }}
              onOpenContentPicker={(mode) => {
                setEmojiPickerOpen(false);
                setBlockEmojiTarget(null);
                setContentPicker(mode);
              }}
            />
            <ContentPicker
              editor={editor}
              open={Boolean(contentPicker)}
              mode={contentPicker ?? "reference"}
              onClose={closeContentPicker}
            />
            <EmojiPicker
              editor={editor}
              open={emojiPickerOpen || Boolean(blockEmojiTarget)}
              anchor={blockEmojiTarget?.anchor}
              onSelect={
                blockEmojiTarget
                  ? (emoji) => {
                      const target = blockEmojiTargetRef.current;
                      if (target) applyBlockEmoji(target.pos, emoji);
                    }
                  : undefined
              }
              onClose={closeEmojiPicker}
            />
          </>
        ) : (
          <div className="editor-loading">正在准备编辑器…</div>
        )}

        <footer className="editor-page-footer">
          <span>{formatCount(doc.wordCount)}</span>
          <span className="dot" />
          <span>版本 {doc.version}</span>
          <span className="dot" />
          <span>最近保存 {formatClock(doc.updatedAt)}</span>
          <span className="dot" />
          <span>Markdown 兼容模式</span>
        </footer>
      </article>

      {dialog?.kind === "drawing" && (
        <DrawingModal
          kind={dialog.drawingKind}
          scene={dialog.scene}
          svg={dialog.svg}
          title={dialog.title}
          onClose={() => setDialog(null)}
          onSave={handleDrawingSave}
        />
      )}

      {dialog?.kind === "whiteboard" && (
        <WhiteboardModal
          scene={dialog.scene}
          svg={dialog.svg}
          title={dialog.title}
          onClose={() => setDialog(null)}
          onSave={handleWhiteboardSave}
        />
      )}

      {dialog?.kind === "embed" && (
        <EmbedDialog
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onApply={handleEmbedApply}
        />
      )}

      {dialog?.kind === "link" && (
        <LinkDialog
          initialUrl={dialog.initialUrl}
          initialText={dialog.initialText}
          hasSelection={dialog.hasSelection}
          onClose={() => setDialog(null)}
          onRemove={() => {
            editorRef.current
              ?.chain()
              .focus()
              .extendMarkRange("link")
              .unsetLink()
              .run();
            setDialog(null);
          }}
          onApply={(url, label) => {
            const currentEditor = editorRef.current;
            if (!currentEditor) return;
            if (dialog.hasSelection) {
              currentEditor.chain().focus().setLink({ href: url }).run();
            } else if (dialog.insideLink) {
              currentEditor
                .chain()
                .focus()
                .extendMarkRange("link")
                .setLink({ href: url })
                .run();
            } else {
              currentEditor
                .chain()
                .focus()
                .insertContent({
                  type: "text",
                  text: label || url,
                  marks: [{ type: "link", attrs: { href: url } }],
                })
                .run();
            }
            setDialog(null);
          }}
        />
      )}

    </div>
  );
}
