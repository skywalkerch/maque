import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
} from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import { Extension, InputRule } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import Placeholder from "@tiptap/extension-placeholder";
import Highlight from "@tiptap/extension-highlight";
import {
  Bold,
  Code2,
  FileCode2,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  SquareCode,
  Strikethrough,
  Underline,
} from "../ui/icons";
import {
  htmlToMarkdown,
  markdownToHtml,
  markdownToPlainText,
} from "../../lib/markdown";
import { cn } from "../../lib/utils";
import {
  Callout,
  DetailsBlock,
  EmojiRow,
  FootnoteDef,
  FootnoteRef,
  MarkdownPaste,
  Math,
  MathBlock,
  MathInline,
  SizedImage,
  Subscript,
  Superscript,
  WikiEmbed,
  WikiLink,
} from "../../editor/extensions";
import { MarkdownInlineRules } from "../../editor/markdownInline";
import { MultiTabCodeBlock, codeLowlight } from "../../editor/codeBlock";

const TaskListInputRule = Extension.create({
  name: "memoTaskListInputRule",
  addInputRules() {
    return [
      new InputRule({
        find: /^\[([ xX]?)\]\s$/,
        handler: ({ range, match, chain }) => {
          const checked = match[1]?.toLowerCase() === "x";
          const next = chain().deleteRange(range).toggleTaskList();
          if (checked) next.updateAttributes("taskItem", { checked: true });
          next.run();
        },
      }),
    ];
  },
});

const MEMO_EDITOR_EXTENSIONS = [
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
  Table.configure({ resizable: true }),
  TableRow,
  TableHeader,
  TableCell,
  Placeholder.configure({
    placeholder:
      "记下此刻的想法… 可直接输入 Markdown：**加粗**、- 列表、> 引用、``` 代码块",
  }),
  MultiTabCodeBlock.configure({ lowlight: codeLowlight }),
  MarkdownPaste,
  Highlight.configure({ multicolor: true }),
  SizedImage,
  Callout,
  DetailsBlock,
  EmojiRow,
  Math,
  MathBlock,
  MathInline,
  WikiLink,
  WikiEmbed,
  FootnoteRef,
  FootnoteDef,
  Superscript,
  Subscript,
  MarkdownInlineRules,
  TaskListInputRule,
];

export interface MemoRichEditorHandle {
  focus: () => void;
  flushPendingChange: () => void;
  appendMarkdown: (markdown: string) => void;
  captureAiSelection: () => boolean;
  clearAiSelection: () => void;
  insertAiMarkdown: (markdown: string) => void;
  replaceAiSelection: (markdown: string) => void;
  getSelectionText: () => string;
  hasSelection: () => boolean;
  getMarkdown: () => string;
  getPlainText: () => string;
}

interface MemoRichEditorProps {
  initialMarkdown: string;
  autoFocus?: boolean;
  onChange: (markdown: string, plainText: string) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onOpenAi?: () => void;
}

function MemoFormatButton({
  title,
  active,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn("memo-format-button", active && "active")}
      aria-label={title}
      aria-pressed={active}
      data-tooltip={title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function MemoFormatToolbar({
  editor,
  onOpenAi,
}: {
  editor: Editor;
  onOpenAi?: () => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      codeBlock: current.isActive("codeBlock"),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      taskList: current.isActive("taskList"),
      blockquote: current.isActive("blockquote"),
    }),
  });

  return (
    <div className="memo-format-toolbar" role="toolbar" aria-label="小记格式">
      <div className="memo-format-group">
        <MemoFormatButton
          title="加粗 (Ctrl+B)"
          active={state.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="斜体 (Ctrl+I)"
          active={state.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="下划线 (Ctrl+U)"
          active={state.underline}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="删除线"
          active={state.strike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="行内代码"
          active={state.code}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <Code2 size={15} />
        </MemoFormatButton>
      </div>
      <span className="memo-format-divider" />
      <div className="memo-format-group">
        <MemoFormatButton
          title="无序列表"
          active={state.bulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="有序列表"
          active={state.orderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="任务清单"
          active={state.taskList}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <ListTodo size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="引用"
          active={state.blockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote size={15} />
        </MemoFormatButton>
        <MemoFormatButton
          title="代码块"
          active={state.codeBlock}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <SquareCode size={15} />
        </MemoFormatButton>
      </div>
      <span className="memo-format-spacer" />
      <span
        className="memo-markdown-hint"
        title="直接输入 # 标题、**加粗**、- 列表、> 引用、``` 代码块，或粘贴 Markdown，会自动转换为所见即所得格式"
      >
        <FileCode2 size={13} />
        Markdown 快捷输入
      </span>
      {onOpenAi && (
        <button
          type="button"
          className="memo-ai-entry"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onOpenAi}
        >
          ✦ AI 帮我写
        </button>
      )}
    </div>
  );
}

export const MemoRichEditor = forwardRef<
  MemoRichEditorHandle,
  MemoRichEditorProps
>(function MemoRichEditor(
  {
    initialMarkdown,
    autoFocus = false,
    onChange,
    onCompositionStart,
    onCompositionEnd,
    onOpenAi,
  },
  ref,
) {
  const initialHtmlRef = useRef(markdownToHtml(initialMarkdown));
  const lastEmittedRef = useRef(initialMarkdown.trim());
  const onChangeRef = useRef(onChange);
  const onCompositionStartRef = useRef(onCompositionStart);
  const onCompositionEndRef = useRef(onCompositionEnd);
  const composingRef = useRef(false);
  const pendingTimerRef = useRef<number | null>(null);
  const compositionTimerRef = useRef<number | null>(null);
  const scheduleRichChangeRef = useRef<() => void>(() => {});
  const emitRichChangeRef = useRef<() => void>(() => {});
  const aiRangeRef = useRef<{ from: number; to: number } | null>(null);
  onChangeRef.current = onChange;
  onCompositionStartRef.current = onCompositionStart;
  onCompositionEndRef.current = onCompositionEnd;

  const editor = useEditor({
    extensions: MEMO_EDITOR_EXTENSIONS,
    content: initialHtmlRef.current,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "tiptap-editor memo-tiptap",
        lang: "zh-CN",
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor: current }) => {
      if (current.view.composing || composingRef.current) return;
      scheduleRichChangeRef.current();
    },
    onCreate: ({ editor: created }) => {
      if (autoFocus) {
        window.requestAnimationFrame(() => {
          if (!created.isDestroyed) created.commands.focus("end");
        });
      }
    },
  });

  const emitRichChange = useCallback(() => {
    if (!editor || editor.isDestroyed || composingRef.current) return;
    const markdown = htmlToMarkdown(editor.getHTML()).trim();
    if (markdown === lastEmittedRef.current) return;
    lastEmittedRef.current = markdown;
    onChangeRef.current(
      markdown,
      editor.getText({ blockSeparator: "\n" }),
    );
  }, [editor]);

  emitRichChangeRef.current = emitRichChange;

  const flushPendingChange = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    if (composingRef.current) return;
    emitRichChangeRef.current();
  }, []);

  scheduleRichChangeRef.current = () => {
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
    }
    pendingTimerRef.current = window.setTimeout(() => {
      pendingTimerRef.current = null;
      emitRichChangeRef.current();
    }, 120);
  };

  useEffect(() => {
    if (!editor) return;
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
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const finalizeComposition = () => {
      if (compositionTimerRef.current !== null) {
        window.clearTimeout(compositionTimerRef.current);
        compositionTimerRef.current = null;
      }
      if (editor.isDestroyed) return;
      emitRichChangeRef.current();
      onCompositionEndRef.current();
    };
    const handleStart = () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      if (compositionTimerRef.current !== null) {
        window.clearTimeout(compositionTimerRef.current);
        compositionTimerRef.current = null;
      }
      emitRichChangeRef.current();
      composingRef.current = true;
      onCompositionStartRef.current();
    };
    const handleEnd = () => {
      composingRef.current = false;
      if (compositionTimerRef.current !== null) {
        window.clearTimeout(compositionTimerRef.current);
      }
      compositionTimerRef.current = window.setTimeout(() => {
        finalizeComposition();
      }, 0);
    };
    const handleBlur = () => {
      if (compositionTimerRef.current !== null) {
        finalizeComposition();
        return;
      }
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      if (!composingRef.current) emitRichChangeRef.current();
    };
    dom.addEventListener("compositionstart", handleStart);
    dom.addEventListener("compositionend", handleEnd);
    dom.addEventListener("blur", handleBlur);
    return () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      if (compositionTimerRef.current !== null) {
        window.clearTimeout(compositionTimerRef.current);
        compositionTimerRef.current = null;
      }
      dom.removeEventListener("compositionstart", handleStart);
      dom.removeEventListener("compositionend", handleEnd);
      dom.removeEventListener("blur", handleBlur);
    };
  }, [editor]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        editor?.commands.focus("end");
      },
      flushPendingChange,
      appendMarkdown: (markdown: string) => {
        const addition = markdown.trim();
        if (!addition || !editor || composingRef.current) return;
        editor
          .chain()
          .focus("end")
          .insertContent(markdownToHtml(addition))
          .run();
      },
      captureAiSelection: () => {
        if (!editor) return false;
        const { from, to } = editor.state.selection;
        aiRangeRef.current = { from, to };
        return to > from;
      },
      clearAiSelection: () => {
        aiRangeRef.current = null;
      },
      insertAiMarkdown: (markdown: string) => {
        const addition = markdown.trim();
        if (!addition || !editor || composingRef.current) return;
        const target = aiRangeRef.current?.to ?? editor.state.selection.to;
        editor
          .chain()
          .focus()
          .setTextSelection(target)
          .insertContent(markdownToHtml(addition))
          .run();
      },
      replaceAiSelection: (markdown: string) => {
        const addition = markdown.trim();
        if (!addition || !editor || composingRef.current) return;
        const range = aiRangeRef.current;
        if (range && range.to > range.from) {
          editor
            .chain()
            .focus()
            .setTextSelection({ from: range.from, to: range.to })
            .insertContent(markdownToHtml(addition))
            .run();
        } else {
          const target = range?.to ?? editor.state.selection.to;
          editor
            .chain()
            .focus()
            .setTextSelection(target)
            .insertContent(markdownToHtml(addition))
            .run();
        }
      },
      getSelectionText: () => {
        if (!editor) return "";
        const { from, to } = editor.state.selection;
        if (to <= from) return "";
        return editor.state.doc.textBetween(from, to, "\n\n", "\n");
      },
      hasSelection: () =>
        Boolean(editor && editor.state.selection.to > editor.state.selection.from),
      getMarkdown: () =>
        editor ? htmlToMarkdown(editor.getHTML()).trim() : "",
      getPlainText: () => {
        if (!editor) return markdownToPlainText(initialMarkdown);
        return editor.getText({ blockSeparator: "\n\n" });
      },
    }),
    [editor, flushPendingChange, initialMarkdown],
  );

  return (
    <div className="memo-rich-editor">
      {editor && (
        <MemoFormatToolbar editor={editor} onOpenAi={onOpenAi} />
      )}
      <div className="memo-rich-content">
        {editor ? <EditorContent editor={editor} /> : null}
      </div>
    </div>
  );
});
