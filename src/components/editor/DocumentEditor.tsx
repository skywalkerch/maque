import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  EditorContent,
  useEditor,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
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
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import {
  Callout,
  DatabaseBlock,
  DiagramBlock,
  DocReference,
  DrawingBlock,
  EmbedBlock,
  MarkdownPaste,
  MathBlock,
  MathInline,
  MemoBlock,
} from "../../editor/extensions";
import { MultiTabCodeBlock, codeLowlight } from "../../editor/codeBlock";
import { MarkdownInlineRules } from "../../editor/markdownInline";
import {
  registerEditorFlush,
  registerHeadingJump,
  type DrawingKind,
  type DrawingEditDetail,
  type EmbedEditDetail,
} from "../../editor/bridge";
import { api } from "../../lib/api";
import {
  openExternalUrl,
  pickImageFile,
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
import type {
  DocumentDetail,
  OutlineItem,
} from "../../types";
import { AppIcon, DOCUMENT_ICON_CHOICES } from "../ui/Icon";
import { EditorToolbar } from "./EditorToolbar";
import { TableContextToolbar } from "./TableContextToolbar";
import { SelectionBubbleMenu } from "./SelectionBubbleMenu";
import {
  EmbedDialog,
  LinkDialog,
  type EmbedDialogResult,
} from "./EditorDialogs";
import { CommandPalette } from "./CommandPalette";
import { DrawingModal, preloadDrawingCanvas } from "./DrawingModal";
import {
  AiAssistPanel,
  type AiApplyMode,
} from "../ai/AiAssistPanel";

function stripTrailingEmptyParagraphs(html: string) {
  let result = html.trim();
  const trailingEmpty = /<p(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>$/i;
  while (trailingEmpty.test(result)) {
    result = result.replace(trailingEmpty, "").trim();
  }
  return result;
}

const EDITOR_EXTENSIONS = [
  StarterKit.configure({
    codeBlock: false,
    heading: { levels: [1, 2, 3] },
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
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  Image.configure({ allowBase64: true }),
  Placeholder.configure({
    placeholder: "输入内容，支持 Markdown 快捷语法、粘贴转换和本地图片…",
  }),
  CharacterCount,
  MultiTabCodeBlock.configure({ lowlight: codeLowlight }),
  Callout,
  DrawingBlock,
  DiagramBlock,
  MathBlock,
  MathInline,
  EmbedBlock,
  MemoBlock,
  DatabaseBlock,
  DocReference,
  MarkdownPaste,
  MarkdownInlineRules,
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
  const [aiPanel, setAiPanel] = useState<{
    context: string;
    contextLabel: string;
    hasSelection: boolean;
    range: { from: number; to: number };
  } | null>(null);
  const aiRangeRef = useRef<{ from: number; to: number } | null>(null);
  const hadDialogRef = useRef(false);

  const editorRef = useRef<Editor | null>(null);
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
  const dialogOpenRef = useRef(false);
  const commandOpenRef = useRef(false);
  dialogOpenRef.current = Boolean(dialog);
  commandOpenRef.current = commandOpen;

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
                $from.parent.textContent.slice(
                  Math.max(0, $from.parentOffset - 1),
                  $from.parentOffset,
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
    if (!aiPanel || !editor) {
      aiRangeRef.current = null;
      return;
    }
    aiRangeRef.current = {
      from: aiPanel.range.from,
      to: aiPanel.range.to,
    };
    const handleTransaction = (props: {
      transaction: {
        mapping: { map: (pos: number, assoc?: number) => number };
      };
    }) => {
      const current = aiRangeRef.current;
      if (!current) return;
      if (current.from === current.to) {
        const mapped = props.transaction.mapping.map(current.from, 1);
        aiRangeRef.current = { from: mapped, to: mapped };
        return;
      }
      aiRangeRef.current = {
        from: props.transaction.mapping.map(current.from, 1),
        to: props.transaction.mapping.map(current.to, -1),
      };
    };
    editor.on("transaction", handleTransaction);
    return () => {
      editor.off("transaction", handleTransaction);
    };
  }, [aiPanel, editor]);

  useEffect(() => {
    scheduleSaveRef.current = queueSave;
    saveNowRef.current = saveNow;
    markDirtyRef.current = markDirty;
    scheduleOutlineRef.current = () => scheduleOutlineUpdate();
  }, [markDirty, queueSave, saveNow, scheduleOutlineUpdate]);

  useEffect(() => registerEditorFlush(() => saveNowRef.current()), []);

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
      if (event.isComposing || event.keyCode === 229) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key !== "/" && event.code !== "Slash") return;
      if (dialogOpenRef.current || commandOpenRef.current) return;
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
      setCommandOpen(true);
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
    window.addEventListener("maque:drawing-editor", handleDrawing);
    window.addEventListener("maque:embed-editor", handleEmbed);
    return () => {
      window.removeEventListener("maque:drawing-editor", handleDrawing);
      window.removeEventListener("maque:embed-editor", handleEmbed);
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
    const insertAt = editorRef.current?.state.selection.to;
    setDialog({
      kind: "drawing",
      mode: "insert",
      pos: insertAt,
      drawingKind: kind,
      scene: "",
      svg: "",
      title: kind === "mindmap" ? "未命名脑图" : "未命名画板",
    });
  }, []);

  const openAiPanel = useCallback(() => {
    const current = editorRef.current;
    if (!current) return;
    const { from, to } = current.state.selection;
    const hasSelection = to > from;
    const selectedText = hasSelection
      ? current.state.doc.textBetween(from, to, "\n\n", "\n").trim()
      : "";
    const docText = current.state.doc
      .textBetween(0, current.state.doc.content.size, "\n\n", "\n")
      .trim();
    setAiPanel({
      context: hasSelection ? selectedText : docText.slice(-1600),
      contextLabel: hasSelection ? "当前选区" : "当前文档上下文",
      hasSelection,
      range: { from, to },
    });
    aiRangeRef.current = { from, to };
  }, []);

  const applyAiResult = useCallback(
    (markdown: string, mode: AiApplyMode) => {
      const current = editorRef.current;
      const panel = aiPanel;
      if (!current || !panel) return;
      const range = aiRangeRef.current ?? panel.range;
      const html = markdownToHtml(markdown);
      if (!html || html === "<p></p>") return;
      if (mode === "append") {
        current.chain().focus("end").insertContent(html).run();
        return;
      }
      if (mode === "replace" && panel.hasSelection) {
        current
          .chain()
          .focus()
          .setTextSelection({ from: range.from, to: range.to })
          .insertContent(html)
          .run();
        return;
      }
      current
        .chain()
        .focus()
        .setTextSelection(range.to)
        .insertContent(html)
        .run();
    },
    [aiPanel],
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
    "--editor-font-size": `${settings.fontSize}px`,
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
              onOpenCommandPalette={() => setCommandOpen(true)}
              onOpenAi={openAiPanel}
            />
            {!dialog && !commandOpen && (
              <TableContextToolbar editor={editor} />
            )}
            <EditorContent editor={editor} className="editor-content" />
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
              onOpenAi={openAiPanel}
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

      <AiAssistPanel
        open={Boolean(aiPanel)}
        onClose={() => {
          setAiPanel(null);
          editorRef.current?.commands.focus();
        }}
        context={aiPanel?.context ?? ""}
        contextLabel={aiPanel?.contextLabel ?? "当前文档上下文"}
        hasSelection={Boolean(aiPanel?.hasSelection)}
        onApply={applyAiResult}
      />
    </div>
  );
}
