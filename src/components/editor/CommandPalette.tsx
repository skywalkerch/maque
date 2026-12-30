import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Input, type InputRef } from "antd";
import { AnimatePresence, motion } from "motion/react";
import {
  Code2,
  FileText,
  Globe2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  MessageSquareText,
  Minus,
  Network,
  PencilRuler,
  Quote,
  Redo2,
  Save,
  Search,
  Sigma,
  Sparkles,
  SquareCode,
  StickyNote,
  Table2,
  Type,
  Undo2,
  Workflow,
} from "lucide-react";
import type { Editor } from "@tiptap/react";
import { flushPendingEditors } from "../../editor/bridge";
import { useAppStore } from "../../store/useAppStore";
import { cn, getMemoTitle, makeExcerpt } from "../../lib/utils";
import { markdownToPlainText } from "../../lib/markdown";

const DEFAULT_MERMAID = `flowchart LR
  A[开始] --> B{是否满足条件}
  B -->|是| C[执行流程]
  B -->|否| D[返回调整]
  C --> E[结束]`;

function getCaretCoords(editor: Editor) {
  const position = editor.state.selection.from;
  try {
    const domPosition = editor.view.domAtPos(position);
    if (domPosition.node.nodeType === Node.TEXT_NODE) {
      const textLength = domPosition.node.nodeValue?.length ?? 0;
      const offset = Math.min(textLength, Math.max(0, domPosition.offset));
      const range = document.createRange();
      range.setStart(domPosition.node, offset);
      range.collapse(true);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return {
          left: rect.left,
          top: rect.top,
          bottom: rect.bottom,
        };
      }
    }
  } catch {}
  return editor.view.coordsAtPos(position);
}

type CommandGroup =
  | "AI"
  | "小记"
  | "文档"
  | "数据表"
  | "基础块"
  | "插入"
  | "画板与图表"
  | "操作";

interface CommandItem {
  id: string;
  group: CommandGroup;
  title: string;
  description: string;
  keywords: string[];
  shortcut?: string;
  icon: ReactNode;
  run: () => void;
}

function matchesCommandKeyword(
  keyword: string,
  values: Array<string | null | undefined>,
) {
  const tokens = keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return true;
  const haystack = values.filter(Boolean).join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function scoreCommandMatch(keyword: string, item: CommandItem) {
  const tokens = keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return 0;
  const title = item.title.toLowerCase();
  const group = item.group.toLowerCase();
  const keywords = item.keywords.map((value) => value.toLowerCase());
  const haystack = [
    title,
    item.description.toLowerCase(),
    group,
    ...keywords,
  ].join(" ");
  if (!tokens.every((token) => haystack.includes(token))) return null;
  return Math.max(
    ...tokens.map((token) => {
      if (title === token) return 0;
      if (title.startsWith(token)) return 1;
      if (
        keywords.some(
          (value) =>
            value === token ||
            value.split(/[\s·/_-]+/).some((part) => part === token),
        )
      ) {
        return 1;
      }
      if (title.includes(token) || group === token) return 3;
      return 6;
    }),
  );
}

export function CommandPalette({
  editor,
  open,
  onClose,
  onInsertImage,
  onInsertLink,
  onInsertEmbed,
  onOpenDrawing,
  onOpenAi,
}: {
  editor: Editor;
  open: boolean;
  onClose: (refocusEditor?: boolean) => void;
  onInsertImage: () => void;
  onInsertLink: () => void;
  onInsertEmbed: () => void;
  onOpenDrawing: (kind: "board" | "mindmap") => void;
  onOpenAi: () => void;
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
  const memos = useAppStore((state) => state.memos);
  const documents = useAppStore((state) => state.documents);
  const dataTables = useAppStore((state) => state.dataTables);
  const currentDocId = useAppStore((state) => state.document?.id ?? null);

  const commands = useMemo<CommandItem[]>(
    () => [
      {
        id: "paragraph",
        group: "基础块",
        title: "正文",
        description: "切换为普通段落",
        keywords: ["paragraph", "text", "p", "zhengwen"],
        shortcut: "Ctrl+Alt+0",
        icon: <Type size={17} />,
        run: () => editor.chain().focus().setParagraph().run(),
      },
      {
        id: "heading-1",
        group: "基础块",
        title: "一级标题",
        description: "文档中的主要章节标题",
        keywords: ["h1", "heading", "title", "标题1"],
        shortcut: "Ctrl+Alt+1",
        icon: <Heading1 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 1 }).run(),
      },
      {
        id: "heading-2",
        group: "基础块",
        title: "二级标题",
        description: "章节下的小节标题",
        keywords: ["h2", "heading", "subtitle", "标题2"],
        shortcut: "Ctrl+Alt+2",
        icon: <Heading2 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 2 }).run(),
      },
      {
        id: "heading-3",
        group: "基础块",
        title: "三级标题",
        description: "更细层次的段落标题",
        keywords: ["h3", "heading", "标题3"],
        shortcut: "Ctrl+Alt+3",
        icon: <Heading3 size={17} />,
        run: () => editor.chain().focus().setHeading({ level: 3 }).run(),
      },
      {
        id: "bullet-list",
        group: "基础块",
        title: "无序列表",
        description: "用圆点组织并列内容",
        keywords: ["ul", "list", "bullet", "无序"],
        shortcut: "Ctrl+Shift+8",
        icon: <List size={17} />,
        run: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        id: "ordered-list",
        group: "基础块",
        title: "有序列表",
        description: "用数字组织步骤或顺序",
        keywords: ["ol", "list", "number", "有序"],
        shortcut: "Ctrl+Shift+7",
        icon: <ListOrdered size={17} />,
        run: () => editor.chain().focus().toggleOrderedList().run(),
      },
      {
        id: "task-list",
        group: "基础块",
        title: "任务列表",
        description: "可勾选的待办事项",
        keywords: ["todo", "task", "check", "待办", "任务"],
        shortcut: "Ctrl+Shift+9",
        icon: <ListTodo size={17} />,
        run: () => editor.chain().focus().toggleTaskList().run(),
      },
      {
        id: "blockquote",
        group: "基础块",
        title: "引用",
        description: "突出引用或摘录段落",
        keywords: ["quote", "blockquote", "引用"],
        shortcut: "Ctrl+Shift+B",
        icon: <Quote size={17} />,
        run: () => editor.chain().focus().toggleBlockquote().run(),
      },
      {
        id: "code-block",
        group: "基础块",
        title: "代码块",
        description: "带语法高亮的多行代码",
        keywords: ["code", "pre", "代码"],
        shortcut: "Ctrl+Alt+C",
        icon: <SquareCode size={17} />,
        run: () => editor.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: "inline-code",
        group: "基础块",
        title: "行内代码",
        description: "将选中文字标记为代码",
        keywords: ["code", "inline", "行内代码"],
        shortcut: "Ctrl+E",
        icon: <Code2 size={17} />,
        run: () => editor.chain().focus().toggleCode().run(),
      },
      {
        id: "callout",
        group: "基础块",
        title: "提示块",
        description: "突出重要信息或注意事项",
        keywords: ["callout", "tip", "warning", "提示", "高亮块"],
        icon: <MessageSquareText size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "callout",
              attrs: { type: "info", emoji: "💡" },
              content: [{ type: "paragraph" }],
            })
            .run(),
      },
      {
        id: "table",
        group: "插入",
        title: "表格",
        description: "插入 3 × 3 可编辑表格",
        keywords: ["table", "grid", "表格"],
        icon: <Table2 size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run(),
      },
      {
        id: "image",
        group: "插入",
        title: "本地图片",
        description: "从本机选择图片并嵌入文档",
        keywords: ["image", "photo", "picture", "图片"],
        icon: <ImagePlus size={17} />,
        run: onInsertImage,
      },
      {
        id: "link",
        group: "插入",
        title: "链接",
        description: "为选中文本添加或编辑链接",
        keywords: ["link", "url", "href", "链接"],
        icon: <Link2 size={17} />,
        run: onInsertLink,
      },
      {
        id: "embed",
        group: "插入",
        title: "网页嵌入 / 书签",
        description: "嵌入音乐、视频、PDF、Figma、Draw.io 或书签卡片",
        keywords: ["embed", "iframe", "bookmark", "嵌入", "网页", "书签"],
        icon: <Globe2 size={17} />,
        run: onInsertEmbed,
      },
      {
        id: "divider",
        group: "插入",
        title: "分割线",
        description: "分隔不同内容区块",
        keywords: ["hr", "divider", "line", "分割线"],
        icon: <Minus size={17} />,
        run: () => editor.chain().focus().setHorizontalRule().run(),
      },
      {
        id: "math-inline",
        group: "插入",
        title: "行内公式",
        description: "在正文中嵌入 LaTeX 公式",
        keywords: ["math", "latex", "formula", "公式"],
        icon: <Sigma size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "mathInline",
              attrs: { latex: "a^2 + b^2 = c^2" },
            })
            .run(),
      },
      {
        id: "math-block",
        group: "插入",
        title: "块级公式",
        description: "插入独立成行的 KaTeX 公式",
        keywords: ["math", "latex", "block", "公式块"],
        icon: <Sigma size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "mathBlock",
              attrs: { latex: "E = mc^2" },
            })
            .run(),
      },
      {
        id: "board",
        group: "画板与图表",
        title: "画板",
        description: "自由绘制、形状、便签、连线与文本",
        keywords: ["board", "draw", "whiteboard", "画图", "自由画图", "画板"],
        icon: <PencilRuler size={17} />,
        run: () => onOpenDrawing("board"),
      },
      {
        id: "mindmap",
        group: "画板与图表",
        title: "脑图",
        description: "用树状主题快速梳理思路",
        keywords: ["mindmap", "brain", "tree", "思维导图", "脑图"],
        icon: <Network size={17} />,
        run: () => onOpenDrawing("mindmap"),
      },
      {
        id: "mermaid",
        group: "画板与图表",
        title: "Mermaid 图表",
        description: "流程图、时序图、甘特图等文本图表",
        keywords: ["mermaid", "diagram", "flowchart", "图表", "流程图"],
        icon: <Workflow size={17} />,
        run: () =>
          editor
            .chain()
            .focus()
            .insertContent({
              type: "diagramBlock",
              attrs: { code: DEFAULT_MERMAID, svg: "" },
            })
            .run(),
      },
      {
        id: "ai-assist",
        group: "AI",
        title: "AI 帮你写",
        description: "续写、润色、精简、扩写、生成大纲，支持离线降级",
        keywords: ["ai", "写作", "续写", "润色", "精简", "大纲", "gpt", "大模型"],
        icon: <Sparkles size={17} />,
        run: onOpenAi,
      },
      {
        id: "undo",
        group: "操作",
        title: "撤销",
        description: "撤销上一步编辑",
        keywords: ["undo", "back", "撤销"],
        shortcut: "Ctrl+Z",
        icon: <Undo2 size={17} />,
        run: () => editor.chain().focus().undo().run(),
      },
      {
        id: "redo",
        group: "操作",
        title: "重做",
        description: "恢复刚刚撤销的编辑",
        keywords: ["redo", "forward", "重做"],
        shortcut: "Ctrl+Shift+Z",
        icon: <Redo2 size={17} />,
        run: () => editor.chain().focus().redo().run(),
      },
      {
        id: "save",
        group: "操作",
        title: "立即保存",
        description: "刷新全部待保存内容并写入本地数据库",
        keywords: ["save", "flush", "保存"],
        shortcut: "Ctrl+S",
        icon: <Save size={17} />,
        run: () => {
          void flushPendingEditors();
          editor.commands.focus();
        },
      },
      {
        id: "search",
        group: "操作",
        title: "搜索文档",
        description: "打开全局搜索窗口",
        keywords: ["search", "find", "搜索", "查找"],
        shortcut: "Ctrl+K",
        icon: <Search size={17} />,
        run: () => useAppStore.getState().setOverlay("search"),
      },
    ],
    [
      editor,
      onInsertEmbed,
      onInsertImage,
      onInsertLink,
      onOpenAi,
      onOpenDrawing,
    ],
  );

  const memoCommands = useMemo<CommandItem[]>(() => {
    const keyword = query.trim().toLowerCase();
    const matched = memos
      .map((memo) => {
        const title = getMemoTitle(memo);
        return {
          memo,
          title,
          displayTitle: `引用小记 · ${title}`,
          plainContent: markdownToPlainText(memo.content),
        };
      })
      .filter(({ memo, title, displayTitle, plainContent }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          memo.content,
          plainContent,
          ...memo.tags,
          "小记",
          "引用小记",
          "memo",
        ]);
      })
      .slice(0, keyword ? 12 : 8);
    return matched.map(({ memo, title, displayTitle, plainContent }): CommandItem => {
      return {
        id: `memo-${memo.id}`,
        group: "小记",
        title: displayTitle,
        description: makeExcerpt(plainContent || "空白小记", 66),
        keywords: [
          "memo",
          "小记",
          "引用",
          "笔记",
          displayTitle,
          title,
          memo.content,
          ...memo.tags,
        ],
        icon: <StickyNote size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "memoBlock",
              attrs: {
                memoId: memo.id,
                title,
                excerpt: makeExcerpt(plainContent, 180),
                updatedAt: memo.updatedAt,
              },
            })
            .run();
        },
      };
    });
  }, [editor, memos, query]);

  const docCommands = useMemo<CommandItem[]>(() => {
    const keyword = query.trim().toLowerCase();
    const activeDocs = documents
      .filter((doc) => !doc.isDeleted && doc.id !== currentDocId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const matched = activeDocs
      .map((doc) => {
        const title = doc.title || "无标题文档";
        return {
          doc,
          title,
          displayTitle: `引用文档 · ${title}`,
        };
      })
      .filter(({ doc, title, displayTitle }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          doc.excerpt,
          doc.bookName,
          "引用文档",
          "双向链接",
          "doc",
        ]);
      })
      .slice(0, keyword ? 10 : 4);
    return matched.map(({ doc, title, displayTitle }): CommandItem => {
      return {
        id: `doc-reference-${doc.id}`,
        group: "文档",
        title: displayTitle,
        description: doc.excerpt || `${doc.bookName} · 暂无摘要`,
        keywords: [
          "doc",
          "reference",
          "文档",
          "引用",
          "双向链接",
          "backlink",
          displayTitle,
          title,
          doc.bookName,
          doc.excerpt,
        ],
        icon: <FileText size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "docReference",
              attrs: {
                docId: doc.id,
                title,
                excerpt: doc.excerpt,
                bookName: doc.bookName,
                updatedAt: doc.updatedAt,
              },
            })
            .run();
        },
      };
    });
  }, [currentDocId, documents, editor, query]);

  const databaseCommands = useMemo<CommandItem[]>(() => {
    const keyword = query.trim().toLowerCase();
    const matched = dataTables
      .map((table) => {
        const title = table.name || "未命名数据表";
        return {
          table,
          title,
          displayTitle: `嵌入数据表 · ${title}`,
        };
      })
      .filter(({ table, title, displayTitle }) => {
        return matchesCommandKeyword(keyword, [
          displayTitle,
          title,
          table.description,
          "数据表",
          "多维表格",
          "嵌入数据表",
          "database",
          "table",
        ]);
      })
      .slice(0, keyword ? 8 : 3);
    return matched.map(({ table, title, displayTitle }): CommandItem => {
      return {
        id: `database-block-${table.id}`,
        group: "数据表",
        title: displayTitle,
        description: `${table.rows.length} 条记录 · ${table.columns.length} 个字段`,
        keywords: [
          "database",
          "table",
          "数据表",
          "多维表格",
          "嵌入",
          "database-block",
          displayTitle,
          title,
          table.description,
        ],
        icon: <Table2 size={17} />,
        run: () => {
          const insertAt = editor.state.selection.to;
          editor
            .chain()
            .focus()
            .insertContentAt(insertAt, {
              type: "databaseBlock",
              attrs: {
                tableId: table.id,
                title,
                icon: table.icon,
              },
            })
            .run();
        },
      };
    });
  }, [dataTables, editor, query]);

  const allCommands = useMemo(
    () => [
      ...commands,
      ...memoCommands,
      ...docCommands,
      ...databaseCommands,
    ],
    [commands, databaseCommands, docCommands, memoCommands],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return allCommands;
    return allCommands
      .map((item, index) => ({
        item,
        index,
        score: scoreCommandMatch(keyword, item),
      }))
      .filter(
        (entry): entry is { item: CommandItem; index: number; score: number } =>
          entry.score !== null,
      )
      .sort((left, right) => left.score - right.score || left.index - right.index)
      .map((entry) => entry.item);
  }, [allCommands, query]);

  useLayoutEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const selected = filtered[selectedIndex];
    if (selected) {
      itemRefs.current.get(selected.id)?.scrollIntoView({
        block: "nearest",
      });
    }
  }, [filtered, open, selectedIndex]);

  const reposition = () => {
    if (!open) return;
    const panel = panelRef.current;
    const panelWidth = panel?.offsetWidth || 384;
    const panelHeight = panel?.offsetHeight || 360;
    const margin = 12;
    const gap = 8;
    let caret = {
      left: Math.max(margin, (window.innerWidth - panelWidth) / 2),
      top: 96,
      bottom: 124,
    };
    try {
      const coords = getCaretCoords(editor);
      caret = {
        left: coords.left,
        top: coords.top,
        bottom: coords.bottom,
      };
    } catch {
      // Fall back to a viewport-relative position if there is no caret rect.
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
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && (event.key === "/" || event.code === "Slash")) {
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }
    };
    window.addEventListener("keydown", handleWindowKeyDown, true);
    return () => window.removeEventListener("keydown", handleWindowKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleResize = () => reposition();
    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      window.requestAnimationFrame(() => {
        try {
          const coords = getCaretCoords(editor);
          if (coords.bottom < 0 || coords.top > window.innerHeight) {
            onClose(false);
            return;
          }
        } catch {
          // Keep the panel anchored to the viewport when the caret rect is unavailable.
        }
        reposition();
      });
    };
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      onClose(false);
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("pointerdown", handleOutsidePointer, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("pointerdown", handleOutsidePointer, true);
    };
  }, [open, onClose]);

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose(false);
    item.run();
  };

  const moveSelection = (step: number) => {
    if (!filtered.length) return;
    setSelectedIndex((current) => {
      const next = (current + step + filtered.length) % filtered.length;
      return next;
    });
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.section
          ref={panelRef}
          className="command-palette"
          role="dialog"
          aria-modal="false"
          aria-label="功能面板"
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
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: -4 }}
          transition={{
            type: "spring",
            stiffness: 460,
            damping: 34,
            mass: 0.66,
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              moveSelection(1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              moveSelection(-1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              execute(filtered[selectedIndex]);
            } else if (event.key === "Tab") {
              event.preventDefault();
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
              placeholder="搜索功能、格式、小记或插入内容…"
              aria-label="搜索功能"
              autoComplete="off"
              spellCheck={false}
            />
            <kbd>/</kbd>
          </div>

          <div className="command-palette-list" role="listbox">
            {filtered.length ? (
              filtered.map((item, index) => {
                const showGroup =
                  index === 0 || filtered[index - 1].group !== item.group;
                const active = index === selectedIndex;
                return (
                  <div key={item.id}>
                    {showGroup && (
                      <div className="command-palette-group">{item.group}</div>
                    )}
                    <button
                      ref={(element) => {
                        if (element) {
                          itemRefs.current.set(item.id, element);
                        } else {
                          itemRefs.current.delete(item.id);
                        }
                      }}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cn("command-palette-item", active && "active")}
                      onMouseMove={() => setSelectedIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => execute(item)}
                    >
                      <span className="command-palette-icon">{item.icon}</span>
                      <span className="command-palette-copy">
                        <strong>{item.title}</strong>
                        <small>{item.description}</small>
                      </span>
                      {item.shortcut && <kbd>{item.shortcut}</kbd>}
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="command-palette-empty">
                <Search size={20} />
                <strong>没有找到匹配的功能</strong>
                <span>试试“画板”“脑图”“小记”或“公式”</span>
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
              确认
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
