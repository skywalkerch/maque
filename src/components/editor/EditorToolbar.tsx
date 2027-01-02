import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Dropdown, Popover, type MenuProps } from "antd";
import {
  AlignCenterOutlined,
  AlignLeftOutlined,
  AlignRightOutlined,
  BoldOutlined,
  CheckOutlined,
  CheckSquareOutlined,
  CodeOutlined,
  CommentOutlined,
  DownOutlined,
  EllipsisOutlined,
  FormatPainterOutlined,
  ItalicOutlined,
  LineHeightOutlined,
  OrderedListOutlined,
  StrikethroughOutlined,
  UnderlineOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import {
  AlignJustify,
  Eraser,
  Globe2,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Link2,
  MessageSquareText,
  Network,
  PencilRuler,
  Plus,
  Redo2,
  Sigma,
  Smile,
  SquareCode,
  Table2,
  Undo2,
  Workflow,
} from "../ui/icons";
import { cn } from "../../lib/utils";
import type { OrderedListVisualStyle } from "../../editor/formatting";
import { ColorControl } from "./ColorControl";
import { usePluginEnabled } from "../../plugins/hooks";

type AdaptiveSegment =
  | "painting"
  | "style"
  | "format-core"
  | "align"
  | "lists"
  | "indent"
  | "line-height"
  | "extras";

type ToolbarMenu =
  | "style"
  | "font-size"
  | "align"
  | "list-style"
  | "indent"
  | "line-height"
  | "more"
  | null;

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;
type AlignValue = "left" | "center" | "right" | "justify";

const ADAPTIVE_SEGMENTS: AdaptiveSegment[] = [
  "painting",
  "style",
  "format-core",
  "align",
  "lists",
  "indent",
  "line-height",
  "extras",
];

const HIDE_ORDER: AdaptiveSegment[] = [
  "extras",
  "line-height",
  "indent",
  "lists",
  "align",
  "painting",
  "style",
  "format-core",
];

const HEADING_LEVELS: Array<0 | HeadingLevel> = [0, 1, 2, 3, 4, 5, 6];
const FONT_SIZES = [12, 13, 14, 15, 16, 19, 22, 24, 29, 32, 40, 48];
const LINE_HEIGHTS: Array<{ label: string; value: string | null }> = [
  { label: "默认", value: null },
  { label: "1", value: "1" },
  { label: "1.15", value: "1.15" },
  { label: "1.5", value: "1.5" },
  { label: "2", value: "2" },
  { label: "2.5", value: "2.5" },
  { label: "3", value: "3" },
];

const LIST_STYLE_OPTIONS: Array<{
  value: OrderedListVisualStyle;
  rows: Array<{ marker: string; depth: number }>;
}> = [
  {
    value: "decimal",
    rows: [
      { marker: "1.", depth: 0 },
      { marker: "a.", depth: 1 },
      { marker: "b.", depth: 1 },
      { marker: "i.", depth: 2 },
      { marker: "2.", depth: 0 },
    ],
  },
  {
    value: "chinese",
    rows: [
      { marker: "一、", depth: 0 },
      { marker: "（一）", depth: 1 },
      { marker: "1.", depth: 1 },
      { marker: "二、", depth: 0 },
    ],
  },
  {
    value: "outline",
    rows: [
      { marker: "1.", depth: 0 },
      { marker: "1.1.", depth: 1 },
      { marker: "1.2.", depth: 1 },
      { marker: "1.2.1.", depth: 2 },
      { marker: "2.", depth: 0 },
    ],
  },
];

const DEFAULT_MERMAID = `flowchart LR
  A[开始] --> B{是否满足条件}
  B -->|是| C[执行流程]
  B -->|否| D[返回调整]
  C --> E[结束]`;

type MarkSnapshot = {
  type: string;
  attrs: Record<string, any>;
};

type FormatPainterSnapshot = {
  marks: MarkSnapshot[];
  heading: number;
  align: AlignValue;
  lineHeight: string | null;
  indent: number;
  sourceFrom: number;
  sourceTo: number;
};

function ToolbarButton({
  active,
  disabled,
  title,
  className,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn("toolbar-button", active && "active", className)}
      aria-label={title}
      aria-pressed={active}
      title={title}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function RichMenuLabel({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <span className="editor-menu-rich">
      <span className="editor-menu-rich-icon">{icon}</span>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
    </span>
  );
}

function AlignIcon({ value, size = 16 }: { value: AlignValue; size?: number }) {
  if (value === "center") return <AlignCenterOutlined style={{ fontSize: size }} />;
  if (value === "right") return <AlignRightOutlined style={{ fontSize: size }} />;
  if (value === "justify") return <AlignJustify size={size} />;
  return <AlignLeftOutlined style={{ fontSize: size }} />;
}

function CheckSlot({ active }: { active: boolean }) {
  return (
    <span className="toolbar-check-slot">
      {active ? <CheckOutlined /> : null}
    </span>
  );
}

export function EditorToolbar({
  editor,
  defaultFontSize,
  onInsertImage,
  onInsertLink,
  onInsertEmbed,
  onOpenDrawing,
  onOpenWhiteboard,
  onAddSticker,
}: {
  editor: Editor;
  defaultFontSize: string;
  onInsertImage: () => void;
  onInsertLink: () => void;
  onInsertEmbed: () => void;
  onOpenDrawing: (kind: "board" | "mindmap") => void;
  onOpenWhiteboard: () => void;
  onAddSticker: () => void;
}) {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const stickersEnabled = usePluginEnabled("stickers");
  const whiteboardEnabled = usePluginEnabled("whiteboard");
  const fixedLeftRef = useRef<HTMLDivElement | null>(null);
  const colorControlsRef = useRef<HTMLDivElement | null>(null);
  const fixedRightRef = useRef<HTMLDivElement | null>(null);
  const segmentRefs = useRef<Record<AdaptiveSegment, HTMLDivElement | null>>({
    painting: null,
    style: null,
    "format-core": null,
    align: null,
    lists: null,
    indent: null,
    "line-height": null,
    extras: null,
  });
  const segmentWidthsRef = useRef<Record<AdaptiveSegment, number>>({
    painting: 0,
    style: 0,
    "format-core": 0,
    align: 0,
    lists: 0,
    indent: 0,
    "line-height": 0,
    extras: 0,
  });
  const [hiddenSegments, setHiddenSegments] = useState<AdaptiveSegment[]>([]);
  const [openMenu, setOpenMenu] = useState<ToolbarMenu>(null);
  const [formatPainter, setFormatPainter] =
    useState<FormatPainterSnapshot | null>(null);

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const mathActive = current.isActive("math");
      const legacyMathActive = current.isActive("mathBlock");
      const imageActive = current.isActive("image");
      const textStyle = current.getAttributes("textStyle");
      const highlight = current.getAttributes("highlight");
      const heading =
        ([1, 2, 3, 4, 5, 6] as const).find((level) =>
          current.isActive("heading", { level }),
        ) ?? 0;
      const blockAttributes = heading
        ? current.getAttributes("heading")
        : mathActive
          ? current.getAttributes("math")
          : legacyMathActive
            ? current.getAttributes("mathBlock")
            : imageActive
              ? current.getAttributes("image")
              : current.getAttributes("paragraph");
      const alignValue = String(blockAttributes.textAlign ?? "left");
      const align: AlignValue =
        alignValue === "center" ||
        alignValue === "right" ||
        alignValue === "justify"
          ? alignValue
          : "left";
      const orderedListAttributes = current.getAttributes("orderedList");
      const orderedListStyle: OrderedListVisualStyle =
        orderedListAttributes.listStyle === "chinese" ||
        orderedListAttributes.listStyle === "outline"
          ? orderedListAttributes.listStyle
          : "decimal";
      return {
        heading,
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        orderedListStyle,
        taskList: current.isActive("taskList"),
        blockquote: current.isActive("blockquote"),
        codeBlock: current.isActive("codeBlock"),
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        inlineCode: current.isActive("code"),
        textColor: String(textStyle.color ?? ""),
        textGradient: String(textStyle.textGradient ?? ""),
        highlight: String(highlight.color ?? ""),
        highlightGradient: String(highlight.highlightGradient ?? ""),
        fontSize: String(textStyle.fontSize ?? ""),
        lineHeight: String(blockAttributes.lineHeight ?? ""),
        indent: Number(blockAttributes.indent ?? 0),
        align,
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  });

  useLayoutEffect(() => {
    let disposed = false;
    const reconcile = () => {
      const toolbar = toolbarRef.current;
      if (!toolbar) return;
      ADAPTIVE_SEGMENTS.forEach((id) => {
        const element = segmentRefs.current[id];
        if (element) {
          segmentWidthsRef.current[id] = element.offsetWidth;
        }
      });
      const gap = 2;
      const moreButtonReserve = 34;
      const fixedWidth =
        (fixedLeftRef.current?.offsetWidth ?? 0) +
        (colorControlsRef.current?.offsetWidth ?? 0);
      const availableWithoutMore =
        toolbar.clientWidth - fixedWidth - gap * 6 - 6;
      const visible = new Set<AdaptiveSegment>(ADAPTIVE_SEGMENTS);
      let total = ADAPTIVE_SEGMENTS.reduce(
        (sum, id) => sum + segmentWidthsRef.current[id] + gap,
        0,
      );
      if (total > availableWithoutMore) {
        let needsOverflowMenu = false;
        for (const id of HIDE_ORDER) {
          const available =
            availableWithoutMore -
            (needsOverflowMenu ? moreButtonReserve : 0);
          if (total <= available) break;
          visible.delete(id);
          total -= segmentWidthsRef.current[id] + gap;
          if (id !== "extras") needsOverflowMenu = true;
        }
      }
      const nextHidden = ADAPTIVE_SEGMENTS.filter((id) => !visible.has(id));
      setHiddenSegments((current) =>
        current.length === nextHidden.length &&
        current.every((id, index) => id === nextHidden[index])
          ? current
          : nextHidden,
      );
    };
    reconcile();
    const observer = new ResizeObserver(reconcile);
    if (toolbarRef.current) observer.observe(toolbarRef.current);
    window.addEventListener("resize", reconcile);
    void document.fonts?.ready.then(() => {
      if (!disposed) reconcile();
    });
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener("resize", reconcile);
    };
  }, []);

  useEffect(() => {
    if (!formatPainter) return;
    let timer = 0;
    const applyIfReady = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const { selection } = editor.state;
        if (selection.empty) return;
        if (
          selection.from === formatPainter.sourceFrom &&
          selection.to === formatPainter.sourceTo
        ) {
          return;
        }
        let chain = editor.chain().focus().unsetAllMarks();
        formatPainter.marks.forEach((mark) => {
          chain = chain.setMark(mark.type, mark.attrs);
        });
        if (formatPainter.heading) {
          chain = chain.setHeading({
            level: formatPainter.heading as HeadingLevel,
          });
        } else {
          chain = chain.setParagraph();
        }
        chain
          .setTextAlign(formatPainter.align)
          .setBlockLineHeight(formatPainter.lineHeight)
          .setBlockIndentLevel(formatPainter.indent)
          .run();
        setFormatPainter(null);
      }, 0);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFormatPainter(null);
    };
    document.addEventListener("mouseup", applyIfReady, true);
    document.addEventListener("keyup", applyIfReady, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mouseup", applyIfReady, true);
      document.removeEventListener("keyup", applyIfReady, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [editor, formatPainter]);

  const hiddenSet = new Set(hiddenSegments);
  const currentFontSize = state.fontSize || defaultFontSize;
  const currentAlign = state.align;
  const alignLabel: Record<AlignValue, string> = {
    left: "左对齐",
    center: "居中",
    right: "右对齐",
    justify: "两端对齐",
  };

  const closeMenu = () => setOpenMenu(null);

  const setAlign = (value: AlignValue) => {
    editor.chain().focus().setTextAlign(value).run();
    closeMenu();
  };

  const applyHeading = (level: 0 | HeadingLevel) => {
    if (level === 0) {
      editor.chain().focus().setParagraph().run();
    } else {
      editor.chain().focus().setHeading({ level }).run();
    }
    closeMenu();
  };

  const applyFontSize = (size: number) => {
    const { selection } = editor.state;
    const value = `${size}px`;
    if (selection.empty) {
      const { $from } = selection;
      const start = $from.start();
      const end = $from.end();
      if (end > start) {
        const cursor = selection.from;
        editor
          .chain()
          .focus()
          .setTextSelection({ from: start, to: end })
          .setFontSize(value)
          .setTextSelection(cursor)
          .run();
        closeMenu();
        return;
      }
    }
    editor.chain().focus().setFontSize(value).run();
    closeMenu();
  };

  const applyLineHeight = (value: string | null) => {
    editor.chain().focus().setBlockLineHeight(value).run();
    closeMenu();
  };

  const adjustIndent = (delta: number) => {
    const { $from } = editor.state.selection;
    let listNodeType: "listItem" | "taskItem" | null = null;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const name = $from.node(depth).type.name;
      if (name === "listItem" || name === "taskItem") {
        listNodeType = name;
        break;
      }
    }
    if (listNodeType) {
      if (delta > 0) {
        editor.chain().focus().sinkListItem(listNodeType).run();
      } else {
        editor.chain().focus().liftListItem(listNodeType).run();
      }
    } else {
      editor.chain().focus().setBlockIndent(delta).run();
    }
    closeMenu();
  };

  const applyOrderedListStyle = (style: OrderedListVisualStyle) => {
    if (!editor.isActive("orderedList")) {
      editor.chain().focus().toggleOrderedList().run();
    }
    editor
      .chain()
      .focus()
      .updateAttributes("orderedList", { listStyle: style })
      .run();
    closeMenu();
  };

  const clearFormatting = () => {
    editor
      .chain()
      .focus()
      .unsetAllMarks()
      .clearNodes()
      .unsetTextAlign()
      .resetBlockFormatting()
      .run();
    closeMenu();
  };

  const captureFormatSnapshot = (): FormatPainterSnapshot => {
    const marks: MarkSnapshot[] = [];
    const textStyleAttrs: Record<string, any> = {};
    if (state.textGradient) {
      textStyleAttrs.color = null;
      textStyleAttrs.textGradient = state.textGradient;
    } else if (state.textColor) {
      textStyleAttrs.color = state.textColor;
    }
    if (state.fontSize) textStyleAttrs.fontSize = state.fontSize;
    if (Object.keys(textStyleAttrs).length) {
      marks.push({ type: "textStyle", attrs: textStyleAttrs });
    }
    if (state.bold) marks.push({ type: "bold", attrs: {} });
    if (state.italic) marks.push({ type: "italic", attrs: {} });
    if (state.strike) marks.push({ type: "strike", attrs: {} });
    if (state.underline) marks.push({ type: "underline", attrs: {} });
    if (state.inlineCode) marks.push({ type: "code", attrs: {} });
    if (state.highlight || state.highlightGradient) {
      marks.push({
        type: "highlight",
        attrs: {
          color: state.highlightGradient ? "#fadb14" : state.highlight,
          highlightGradient: state.highlightGradient || null,
        },
      });
    }
    return {
      marks,
      heading: state.heading,
      align: state.align,
      lineHeight: state.lineHeight || null,
      indent: state.indent,
      sourceFrom: editor.state.selection.from,
      sourceTo: editor.state.selection.to,
    };
  };

  const toggleFormatPainter = () => {
    setFormatPainter((current) =>
      current ? null : captureFormatSnapshot(),
    );
    closeMenu();
  };

  const stickerInsertItems: MenuProps["items"] = stickersEnabled
    ? [
        {
          key: "sticker",
          label: (
            <RichMenuLabel
              icon={<Smile size={15} />}
              title="自由贴纸"
              description="贴在正文任意位置，可自由移动和组合文字表情"
            />
          ),
        },
      ]
    : [];

  const insertItems: MenuProps["items"] = [
    {
      key: "image",
      label: (
        <RichMenuLabel
          icon={<ImagePlus size={15} />}
          title="本地图片"
          description="从本机选择图片插入"
        />
      ),
    },
    {
      key: "table",
      label: (
        <RichMenuLabel
          icon={<Table2 size={15} />}
          title="表格"
          description="3 × 3 可编辑表格"
        />
      ),
    },
    {
      key: "link",
      label: (
        <RichMenuLabel
          icon={<Link2 size={15} />}
          title="链接"
          description="添加或编辑超链接"
        />
      ),
    },
    { type: "divider" },
    {
      key: "board",
      label: (
        <RichMenuLabel
          icon={<PencilRuler size={15} />}
          title="画板"
          description="图形、便签、连线与自由绘制"
        />
      ),
    },
    ...(whiteboardEnabled
      ? [
          {
            key: "whiteboard",
            label: (
              <RichMenuLabel
                icon={<PencilRuler size={15} />}
                title="自由画板"
                description="手绘风无限画布，可嵌入文档"
              />
            ),
          },
        ]
      : []),
    {
      key: "mindmap",
      label: (
        <RichMenuLabel
          icon={<Network size={15} />}
          title="思维导图"
          description="在统一画布中梳理主题结构"
        />
      ),
    },
    {
      key: "mermaid",
      label: (
        <RichMenuLabel
          icon={<Workflow size={15} />}
          title="Mermaid 图表"
          description="流程图、时序图等"
        />
      ),
    },
    {
      key: "formula",
      label: (
        <RichMenuLabel
          icon={<Sigma size={15} />}
          title="公式"
          description="输入 LaTeX，实时预览并跟随文本对齐"
        />
      ),
    },
    {
      key: "callout",
      label: (
        <RichMenuLabel
          icon={<MessageSquareText size={15} />}
          title="提示块"
          description="突出重要信息"
        />
      ),
    },
    {
      key: "embed",
      label: (
        <RichMenuLabel
          icon={<Globe2 size={15} />}
          title="网页嵌入 / 书签"
          description="音乐、视频、PDF、Figma、Draw.io 与网页卡片"
        />
      ),
    },
    ...stickerInsertItems,
    {
      key: "divider",
      label: (
        <RichMenuLabel
          icon={<span className="editor-menu-divider-icon" />}
          title="分割线"
          description="分隔内容区块"
        />
      ),
    },
  ];

  const handleInsertMenu: MenuProps["onClick"] = ({ key }) => {
    switch (String(key)) {
      case "image":
        onInsertImage();
        break;
      case "table":
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
        break;
      case "link":
        onInsertLink();
        break;
      case "board":
        onOpenDrawing("board");
        break;
      case "whiteboard":
        onOpenWhiteboard();
        break;
      case "mindmap":
        onOpenDrawing("mindmap");
        break;
      case "mermaid":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "diagramBlock",
            attrs: { code: DEFAULT_MERMAID, svg: "" },
          })
          .run();
        break;
      case "formula":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "math",
            attrs: { latex: "" },
          })
          .run();
        break;
      case "callout":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "callout",
            attrs: { type: "info", emoji: "💡" },
            content: [{ type: "paragraph" }],
          })
          .run();
        break;
      case "embed":
        onInsertEmbed();
        break;
      case "sticker":
        onAddSticker();
        break;
      case "divider":
        editor.chain().focus().setHorizontalRule().run();
        break;
    }
  };

  const menuPopoverRoot = "toolbar-menu-popover-root";

  const stylePanel = (
    <div className="toolbar-style-panel">
      {HEADING_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          className={cn(
            "toolbar-style-option",
            state.heading === level && "active",
          )}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyHeading(level)}
        >
          <span
            className={cn(
              "toolbar-style-preview",
              level === 0 ? "is-body" : `is-h${level}`,
            )}
          >
            {level === 0 ? "正文" : `标题${level}`}
          </span>
          <span className="toolbar-shortcut">Alt Ctrl {level}</span>
        </button>
      ))}
    </div>
  );

  const fontSizePanel = (
    <div className="toolbar-list-panel fontSize">
      {FONT_SIZES.map((size) => {
        const active = currentFontSize === `${size}px`;
        return (
          <button
            key={size}
            type="button"
            className={cn("toolbar-list-option", active && "active")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => applyFontSize(size)}
          >
            <CheckSlot active={active} />
            <span>{size}px</span>
          </button>
        );
      })}
    </div>
  );

  const lineHeightPanel = (
    <div className="toolbar-list-panel lineHeight">
      {LINE_HEIGHTS.map((item) => {
        const active = (state.lineHeight || null) === item.value;
        return (
          <button
            key={item.label}
            type="button"
            className={cn("toolbar-list-option", active && "active")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => applyLineHeight(item.value)}
          >
            <CheckSlot active={active} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const alignPanel = (
    <div className="toolbar-align-panel">
      {(
        [
          ["left", "左对齐"],
          ["center", "居中"],
          ["right", "右对齐"],
          ["justify", "两端对齐"],
        ] as Array<[AlignValue, string]>
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          className={cn(
            "toolbar-align-option-button",
            currentAlign === value && "active",
          )}
          aria-label={label}
          title={label}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setAlign(value)}
        >
          <AlignIcon value={value} size={17} />
        </button>
      ))}
    </div>
  );

  const listStylePanel = (
    <div className="toolbar-list-style-panel">
      {LIST_STYLE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn(
            "toolbar-list-style-card",
            state.orderedListStyle === option.value && "active",
          )}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyOrderedListStyle(option.value)}
        >
          <span className="toolbar-list-style-preview">
            {option.rows.map((row, index) => (
              <span
                key={`${option.value}-${index}`}
                className="toolbar-list-style-row"
                style={{ paddingLeft: row.depth * 10 }}
              >
                <b>{row.marker}</b>
                <i />
              </span>
            ))}
          </span>
        </button>
      ))}
    </div>
  );

  const indentPanel = (
    <div className="toolbar-indent-panel">
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => adjustIndent(1)}
      >
        <IndentIncrease size={16} />
        <span>增加缩进</span>
      </button>
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => adjustIndent(-1)}
      >
        <IndentDecrease size={16} />
        <span>减少缩进</span>
      </button>
    </div>
  );

  const overflowActions: Array<{
    key: string;
    label: string;
    icon: ReactNode;
    active?: boolean;
    run: () => void;
  }> = [];

  if (hiddenSet.has("format-core")) {
    overflowActions.push(
      {
        key: "bold",
        label: "加粗",
        icon: <BoldOutlined />,
        active: state.bold,
        run: () => editor.chain().focus().toggleBold().run(),
      },
      {
        key: "italic",
        label: "斜体",
        icon: <ItalicOutlined />,
        active: state.italic,
        run: () => editor.chain().focus().toggleItalic().run(),
      },
      {
        key: "strike",
        label: "删除线",
        icon: <StrikethroughOutlined />,
        active: state.strike,
        run: () => editor.chain().focus().toggleStrike().run(),
      },
      {
        key: "underline",
        label: "下划线",
        icon: <UnderlineOutlined />,
        active: state.underline,
        run: () => editor.chain().focus().toggleUnderline().run(),
      },
    );
  }
  if (hiddenSet.has("painting")) {
    overflowActions.push(
      {
        key: "format-painter",
        label: "格式刷",
        icon: <FormatPainterOutlined />,
        active: Boolean(formatPainter),
        run: toggleFormatPainter,
      },
      {
        key: "clear-format",
        label: "清除格式",
        icon: <Eraser size={15} />,
        run: clearFormatting,
      },
    );
  }
  if (hiddenSet.has("align")) {
    (
      [
        ["left", "左对齐"],
        ["center", "居中"],
        ["right", "右对齐"],
        ["justify", "两端对齐"],
      ] as Array<[AlignValue, string]>
    ).forEach(([value, label]) => {
      overflowActions.push({
        key: `align-${value}`,
        label,
        icon: <AlignIcon value={value} size={15} />,
        active: currentAlign === value,
        run: () => setAlign(value),
      });
    });
  }
  if (hiddenSet.has("lists")) {
    overflowActions.push(
      {
        key: "bullet-list",
        label: "无序列表",
        icon: <UnorderedListOutlined />,
        active: state.bulletList,
        run: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        key: "ordered-list",
        label: "有序列表",
        icon: <OrderedListOutlined />,
        active: state.orderedList,
        run: () => editor.chain().focus().toggleOrderedList().run(),
      },
      {
        key: "task-list",
        label: "任务列表",
        icon: <CheckSquareOutlined />,
        active: state.taskList,
        run: () => editor.chain().focus().toggleTaskList().run(),
      },
    );
  }
  if (hiddenSet.has("indent")) {
    overflowActions.push(
      {
        key: "indent-increase",
        label: "增加缩进",
        icon: <IndentIncrease size={15} />,
        run: () => adjustIndent(1),
      },
      {
        key: "indent-decrease",
        label: "减少缩进",
        icon: <IndentDecrease size={15} />,
        run: () => adjustIndent(-1),
      },
    );
  }
  const hasOverflow = hiddenSegments.some((segment) => segment !== "extras");
  const lineHeightValue = state.lineHeight || null;
  const lineHeightText =
    LINE_HEIGHTS.find((item) => item.value === lineHeightValue)?.label ??
    "默认";
  const overflowLineHeightItems: MenuProps["items"] = LINE_HEIGHTS.map(
    (item) => {
      const active = lineHeightValue === item.value;
      return {
        key: item.value ?? "default",
        icon: active ? <CheckOutlined /> : null,
        label: (
          <span className="toolbar-overflow-menu-label">
            <span>{item.label}</span>
            {active && <small>当前</small>}
          </span>
        ),
      };
    },
  );

  const overflowPanel = (
    <div className="toolbar-overflow-panel">
      {hiddenSet.has("style") && (
        <div className="toolbar-overflow-section">
          <span className="toolbar-overflow-label">段落样式</span>
          <div className="toolbar-overflow-chips">
            {HEADING_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                className={cn(
                  "toolbar-overflow-chip",
                  state.heading === level && "active",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpenMenu(null);
                  applyHeading(level);
                }}
              >
                {level === 0 ? "正文" : `标题${level}`}
              </button>
            ))}
          </div>
          <span className="toolbar-overflow-label">字号</span>
          <div className="toolbar-overflow-chips">
            {FONT_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                className={cn(
                  "toolbar-overflow-chip",
                  currentFontSize === `${size}px` && "active",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpenMenu(null);
                  applyFontSize(size);
                }}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      )}
      {hiddenSet.has("line-height") && (
        <div className="toolbar-overflow-section">
          <Dropdown
            trigger={["click"]}
            placement="bottomLeft"
            menu={{
              items: overflowLineHeightItems,
              onClick: ({ key }) => {
                setOpenMenu(null);
                applyLineHeight(
                  String(key) === "default" ? null : String(key),
                );
              },
            }}
          >
            <button
              type="button"
              className="toolbar-overflow-action toolbar-overflow-select"
              onMouseDown={(event) => event.preventDefault()}
            >
              <LineHeightOutlined />
              <span>行距</span>
              <em>{lineHeightText}</em>
              <DownOutlined className="toolbar-chevron" />
            </button>
          </Dropdown>
        </div>
      )}
      {overflowActions.length > 0 && (
        <div className="toolbar-overflow-section">
          <span className="toolbar-overflow-label">更多格式</span>
          <div className="toolbar-overflow-grid">
            {overflowActions.map((action) => (
              <button
                key={action.key}
                type="button"
                className={cn(
                  "toolbar-overflow-action",
                  action.active && "active",
                )}
                title={action.label}
                aria-pressed={action.active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setOpenMenu(null);
                  action.run();
                }}
              >
                {action.icon}
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="editor-toolbar-wrap">
      <div
        ref={toolbarRef}
        className="editor-toolbar"
        role="toolbar"
        aria-label="编辑工具栏"
      >
        <div ref={fixedLeftRef} className="toolbar-fixed-left">
          <div className="toolbar-group">
            <Dropdown
              trigger={["click"]}
              placement="bottomLeft"
              menu={{ items: insertItems, onClick: handleInsertMenu }}
            >
              <button
                type="button"
                className="toolbar-insert-plus"
                aria-label="插入"
                title="插入"
                onMouseDown={(event) => event.preventDefault()}
              >
                <Plus size={17} strokeWidth={2.4} />
              </button>
            </Dropdown>
          </div>

          <div className="toolbar-group">
            <ToolbarButton
              title="撤销 (Ctrl+Z)"
              disabled={!state.canUndo}
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2 size={16} strokeWidth={1.9} />
            </ToolbarButton>
            <ToolbarButton
              title="重做 (Ctrl+Shift+Z)"
              disabled={!state.canRedo}
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2 size={16} strokeWidth={1.9} />
            </ToolbarButton>
          </div>
        </div>

        {!hiddenSet.has("painting") && (
          <div
            ref={(element) => {
              segmentRefs.current.painting = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <div className="toolbar-group">
              <ToolbarButton
                title={formatPainter ? "取消格式刷 (Esc)" : "格式刷"}
                active={Boolean(formatPainter)}
                onClick={toggleFormatPainter}
              >
                <FormatPainterOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton title="清除格式" onClick={clearFormatting}>
                <Eraser size={16} />
              </ToolbarButton>
            </div>
          </div>
        )}

        {!hiddenSet.has("style") && (
          <div
            ref={(element) => {
              segmentRefs.current.style = element;
            }}
            className="toolbar-segment toolbar-style-segment"
          >
            <div className="toolbar-divider" />
            <Popover
              open={openMenu === "style"}
              onOpenChange={(next) => setOpenMenu(next ? "style" : null)}
              trigger="click"
              placement="bottomLeft"
              arrow={false}
              rootClassName={menuPopoverRoot}
              content={stylePanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-text-button toolbar-style-button",
                  openMenu === "style" && "active",
                )}
                aria-label="段落样式"
                title="段落样式"
                onMouseDown={(event) => event.preventDefault()}
              >
                <span>{state.heading ? `标题${state.heading}` : "正文"}</span>
                <DownOutlined className="toolbar-chevron" />
              </button>
            </Popover>
            <Popover
              open={openMenu === "font-size"}
              onOpenChange={(next) => setOpenMenu(next ? "font-size" : null)}
              trigger="click"
              placement="bottomLeft"
              arrow={false}
              rootClassName={menuPopoverRoot}
              content={fontSizePanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-text-button toolbar-size-button",
                  openMenu === "font-size" && "active",
                )}
                aria-label="字号"
                title="字号"
                onMouseDown={(event) => event.preventDefault()}
              >
                <span>{currentFontSize}</span>
                <DownOutlined className="toolbar-chevron" />
              </button>
            </Popover>
          </div>
        )}

        {!hiddenSet.has("format-core") && (
          <div
            ref={(element) => {
              segmentRefs.current["format-core"] = element;
            }}
            className="toolbar-segment toolbar-format-core"
          >
            <div className="toolbar-divider" />
            <div className="toolbar-group">
              <ToolbarButton
                title="加粗 (Ctrl+B)"
                active={state.bold}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <BoldOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton
                title="斜体 (Ctrl+I)"
                active={state.italic}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <ItalicOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton
                title="删除线"
                active={state.strike}
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                <StrikethroughOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton
                title="下划线 (Ctrl+U)"
                active={state.underline}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
              >
                <UnderlineOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
            </div>
          </div>
        )}

        <div
          ref={colorControlsRef}
          className="toolbar-segment toolbar-color-group"
        >
          <div className="toolbar-divider" />
          <ColorControl
            type="text"
            value={state.textGradient || state.textColor}
            onSelect={(value) => {
              if (!value) {
                editor
                  .chain()
                  .focus()
                  .setMark("textStyle", {
                    color: null,
                    textGradient: null,
                  })
                  .removeEmptyTextStyle()
                  .run();
              } else if (value.includes("gradient")) {
                editor
                  .chain()
                  .focus()
                  .setMark("textStyle", {
                    color: null,
                    textGradient: value,
                  })
                  .run();
              } else {
                editor
                  .chain()
                  .focus()
                  .setMark("textStyle", {
                    color: value,
                    textGradient: null,
                  })
                  .run();
              }
            }}
          />
          <ColorControl
            type="highlight"
            value={state.highlightGradient || state.highlight}
            onSelect={(value) => {
              if (!value) {
                editor.chain().focus().unsetHighlight().run();
              } else if (value.includes("gradient")) {
                editor
                  .chain()
                  .focus()
                  .setMark("highlight", {
                    color: "#fadb14",
                    highlightGradient: value,
                  })
                  .run();
              } else {
                editor
                  .chain()
                  .focus()
                  .setMark("highlight", {
                    color: value,
                    highlightGradient: null,
                  })
                  .run();
              }
            }}
          />
        </div>

        {!hiddenSet.has("align") && (
          <div
            ref={(element) => {
              segmentRefs.current.align = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <Popover
              open={openMenu === "align"}
              onOpenChange={(next) => setOpenMenu(next ? "align" : null)}
              trigger="click"
              placement="bottomLeft"
              arrow={false}
              rootClassName="toolbar-align-popover-root"
              content={alignPanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-button toolbar-dropdown-button",
                  openMenu === "align" && "active",
                )}
                aria-label={`文本对齐：${alignLabel[currentAlign]}`}
                title={`文本对齐：${alignLabel[currentAlign]}`}
                onMouseDown={(event) => event.preventDefault()}
              >
                <AlignIcon value={currentAlign} size={16} />
                <DownOutlined className="toolbar-chevron" />
              </button>
            </Popover>
          </div>
        )}

        {!hiddenSet.has("lists") && (
          <div
            ref={(element) => {
              segmentRefs.current.lists = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <div className="toolbar-group">
              <ToolbarButton
                title="无序列表"
                active={state.bulletList}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              >
                <UnorderedListOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <div
                className={cn(
                  "toolbar-split-button",
                  state.orderedList && "active",
                )}
              >
                <button
                  type="button"
                  className="toolbar-split-main"
                  aria-label="有序列表"
                  title="有序列表"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() =>
                    editor.chain().focus().toggleOrderedList().run()
                  }
                >
                  <OrderedListOutlined style={{ fontSize: 16 }} />
                </button>
                <Popover
                  open={openMenu === "list-style"}
                  onOpenChange={(next) =>
                    setOpenMenu(next ? "list-style" : null)
                  }
                  trigger="click"
                  placement="bottomLeft"
                  arrow={false}
                  rootClassName="toolbar-list-style-popover-root"
                  content={listStylePanel}
                >
                  <button
                    type="button"
                    className="toolbar-split-arrow"
                    aria-label="选择有序列表样式"
                    title="有序列表样式"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <DownOutlined className="toolbar-chevron" />
                  </button>
                </Popover>
              </div>
              <ToolbarButton
                title="任务列表"
                active={state.taskList}
                onClick={() => editor.chain().focus().toggleTaskList().run()}
              >
                <CheckSquareOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
            </div>
          </div>
        )}

        {!hiddenSet.has("indent") && (
          <div
            ref={(element) => {
              segmentRefs.current.indent = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <Popover
              open={openMenu === "indent"}
              onOpenChange={(next) => setOpenMenu(next ? "indent" : null)}
              trigger="click"
              placement="bottomLeft"
              arrow={false}
              rootClassName={menuPopoverRoot}
              content={indentPanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-button toolbar-dropdown-button",
                  openMenu === "indent" && "active",
                )}
                aria-label="缩进"
                title="缩进"
                onMouseDown={(event) => event.preventDefault()}
              >
                <IndentIncrease size={16} />
                <DownOutlined className="toolbar-chevron" />
              </button>
            </Popover>
          </div>
        )}

        {!hiddenSet.has("line-height") && (
          <div
            ref={(element) => {
              segmentRefs.current["line-height"] = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <Popover
              open={openMenu === "line-height"}
              onOpenChange={(next) => setOpenMenu(next ? "line-height" : null)}
              trigger="click"
              placement="bottomLeft"
              arrow={false}
              rootClassName={menuPopoverRoot}
              content={lineHeightPanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-button toolbar-dropdown-button",
                  openMenu === "line-height" && "active",
                )}
                aria-label={`行距：${state.lineHeight || "默认"}`}
                title={`行距：${state.lineHeight || "默认"}`}
                onMouseDown={(event) => event.preventDefault()}
              >
                <LineHeightOutlined style={{ fontSize: 16 }} />
                <DownOutlined className="toolbar-chevron" />
              </button>
            </Popover>
          </div>
        )}

        {!hiddenSet.has("extras") && (
          <div
            ref={(element) => {
              segmentRefs.current.extras = element;
            }}
            className="toolbar-segment"
          >
            <div className="toolbar-divider" />
            <div className="toolbar-group">
              <ToolbarButton
                title="行内代码 (Ctrl+E)"
                active={state.inlineCode}
                onClick={() => editor.chain().focus().toggleCode().run()}
              >
                <CodeOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton
                title="引用"
                active={state.blockquote}
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
              >
                <CommentOutlined style={{ fontSize: 16 }} />
              </ToolbarButton>
              <ToolbarButton
                title="代码块"
                active={state.codeBlock}
                onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              >
                <SquareCode size={16} />
              </ToolbarButton>
            </div>
          </div>
        )}

        <span className="toolbar-spacer" />

        <div ref={fixedRightRef} className="toolbar-fixed-right">
          {hasOverflow && (
            <Popover
              open={openMenu === "more"}
              onOpenChange={(next) => setOpenMenu(next ? "more" : null)}
              trigger="click"
              placement="bottomRight"
              arrow={false}
              rootClassName="toolbar-more-popover-root"
              content={overflowPanel}
            >
              <button
                type="button"
                className={cn(
                  "toolbar-button toolbar-more-button",
                  openMenu === "more" && "active",
                )}
                aria-label="更多格式"
                title="更多格式"
                onMouseDown={(event) => event.preventDefault()}
              >
                <EllipsisOutlined style={{ fontSize: 18 }} />
              </button>
            </Popover>
          )}
        </div>
      </div>
    </div>
  );
}
