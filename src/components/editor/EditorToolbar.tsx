import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Dropdown, Popover, Select, type MenuProps } from "antd";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Code,
  Command,
  Eraser,
  Globe2,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  MessageSquareText,
  Network,
  Palette,
  PencilRuler,
  Plus,
  Quote,
  Redo2,
  Sigma,
  Sparkles,
  SquareCode,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  Workflow,
} from "lucide-react";
import { cn } from "../../lib/utils";

const DEFAULT_MERMAID = `flowchart LR
  A[开始] --> B{是否满足条件}
  B -->|是| C[执行流程]
  B -->|否| D[返回调整]
  C --> E[结束]`;

const TEXT_COLORS = [
  { label: "默认", value: "", color: "var(--text-primary)" },
  { label: "柔灰", value: "#666c69", color: "#666c69" },
  { label: "朱红", value: "#e5484d", color: "#e5484d" },
  { label: "暖橙", value: "#f76b15", color: "#f76b15" },
  { label: "琥珀", value: "#e5a000", color: "#e5a000" },
  { label: "雀羽绿", value: "#00a870", color: "#00a870" },
  { label: "湖蓝", value: "#0b7dda", color: "#0b7dda" },
  { label: "紫藤", value: "#8e4ec6", color: "#8e4ec6" },
  { label: "莓果", value: "#e93d82", color: "#e93d82" },
];

const HIGHLIGHT_COLORS = [
  { label: "无高亮", value: "", color: "transparent" },
  { label: "奶油黄", value: "#fff0a6", color: "#fff0a6" },
  { label: "薄荷绿", value: "#c9f7d0", color: "#c9f7d0" },
  { label: "天空蓝", value: "#cce7ff", color: "#cce7ff" },
  { label: "樱花粉", value: "#ffd6e7", color: "#ffd6e7" },
  { label: "丁香紫", value: "#e9ddff", color: "#e9ddff" },
  { label: "蜜桃橙", value: "#ffe2bf", color: "#ffe2bf" },
];

function ToolbarButton({
  active,
  disabled,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn("toolbar-button", active && "active")}
      aria-label={title}
      aria-pressed={active}
      data-tooltip={title}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ColorControl({
  type,
  value,
  onSelect,
}: {
  type: "text" | "highlight";
  value: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const palette = type === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const normalized = value.toLowerCase();
  const activeSwatch =
    palette.find((item) => item.value && item.value === normalized) ??
    palette[0];

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottom"
      arrow={false}
      content={
        <div className="toolbar-color-popover">
          <span>{type === "text" ? "文字颜色" : "文字高亮"}</span>
          <div className="toolbar-swatches">
            {palette.map((item) => (
              <button
                key={item.label}
                type="button"
                className={cn(
                  "toolbar-swatch",
                  activeSwatch.value === item.value && "active",
                  !item.value && "clear",
                )}
                style={{ "--swatch": item.color } as CSSProperties}
                aria-label={item.label}
                data-tooltip={item.label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(item.value);
                  setOpen(false);
                }}
              />
            ))}
          </div>
        </div>
      }
    >
      <button
        type="button"
        className={cn("toolbar-color", open && "active")}
        title={type === "text" ? "文字颜色" : "文字高亮"}
        aria-label={type === "text" ? "文字颜色" : "文字高亮"}
        onMouseDown={(event) => event.preventDefault()}
      >
        {type === "text" ? <Palette size={16} /> : <Highlighter size={16} />}
        <span
          className="toolbar-color-indicator"
          style={{
            background:
              type === "text" && !activeSwatch.value
                ? "var(--text-primary)"
                : activeSwatch.color,
          }}
        />
      </button>
    </Popover>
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

function useToolbarEdgeDividers(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const toolbar = ref.current;
    if (!toolbar) return;
    const update = () => {
      const items = Array.from(toolbar.children) as HTMLElement[];
      items.forEach((item, index) => {
        if (!item.classList.contains("toolbar-divider")) return;
        const prev = items[index - 1];
        const next = items[index + 1];
        const top = item.getBoundingClientRect().top;
        const startsRow = !prev || prev.getBoundingClientRect().top < top - 12;
        const endsRow = !next || next.getBoundingClientRect().top > top + 12;
        item.classList.toggle("is-row-edge", startsRow || endsRow);
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [ref]);
}

export function EditorToolbar({
  editor,
  onInsertImage,
  onInsertLink,
  onInsertEmbed,
  onOpenDrawing,
  onOpenCommandPalette,
  onOpenAi,
}: {
  editor: Editor;
  onInsertImage: () => void;
  onInsertLink: () => void;
  onInsertEmbed: () => void;
  onOpenDrawing: (kind: "board" | "mindmap") => void;
  onOpenCommandPalette: () => void;
  onOpenAi: () => void;
}) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  useToolbarEdgeDividers(toolbarRef);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle = current.getAttributes("textStyle");
      const highlight = current.getAttributes("highlight");
      const blockAttributes = current.isActive("heading")
        ? current.getAttributes("heading")
        : current.getAttributes("paragraph");
      return {
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        code: current.isActive("code"),
        heading: current.isActive("heading", { level: 1 })
          ? 1
          : current.isActive("heading", { level: 2 })
            ? 2
            : current.isActive("heading", { level: 3 })
              ? 3
              : 0,
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        taskList: current.isActive("taskList"),
        blockquote: current.isActive("blockquote"),
        codeBlock: current.isActive("codeBlock"),
        link: String(current.getAttributes("link").href ?? ""),
        align: String(blockAttributes.textAlign ?? "left"),
        color: String(textStyle.color ?? ""),
        highlight: String(highlight.color ?? ""),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  });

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
          description="自由绘制、形状与便签"
        />
      ),
    },
    {
      key: "mindmap",
      label: (
        <RichMenuLabel
          icon={<Network size={15} />}
          title="脑图"
          description="树状主题与发散结构"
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
      key: "math-block",
      label: (
        <RichMenuLabel
          icon={<Sigma size={15} />}
          title="块级公式"
          description="独立成行的 KaTeX 公式"
        />
      ),
    },
    {
      key: "math-inline",
      label: (
        <RichMenuLabel
          icon={<Sigma size={15} />}
          title="行内公式"
          description="嵌入正文的公式"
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
          description="音乐、视频、PDF、Draw.io、Figma 与网页卡片"
        />
      ),
    },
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
      case "math-block":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "mathBlock",
            attrs: { latex: "E = mc^2" },
          })
          .run();
        break;
      case "math-inline":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "mathInline",
            attrs: { latex: "a^2 + b^2 = c^2" },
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
      case "divider":
        editor.chain().focus().setHorizontalRule().run();
        break;
    }
  };

  return (
    <div className="editor-toolbar-wrap">
      <div
        ref={toolbarRef}
        className="editor-toolbar"
        role="toolbar"
        aria-label="编辑工具栏"
      >
        <div className="toolbar-group">
          <ToolbarButton
            title="撤销 (Ctrl+Z)"
            disabled={!state.canUndo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="重做 (Ctrl+Shift+Z)"
            disabled={!state.canRedo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 size={16} />
          </ToolbarButton>
        </div>

        <div className="toolbar-divider" />

        <Select
          className="toolbar-ant-select"
          size="small"
          variant="borderless"
          value={state.heading || 0}
          popupMatchSelectWidth={false}
          options={[
            { value: 0, label: "正文" },
            { value: 1, label: "标题 1" },
            { value: 2, label: "标题 2" },
            { value: 3, label: "标题 3" },
          ]}
          onChange={(value: number) => {
            if (value === 0) {
              editor.chain().focus().setParagraph().run();
            } else {
              editor
                .chain()
                .focus()
                .setHeading({ level: value as 1 | 2 | 3 })
                .run();
            }
          }}
          aria-label="段落样式"
        />

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <ToolbarButton
            title="加粗 (Ctrl+B)"
            active={state.bold}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="斜体 (Ctrl+I)"
            active={state.italic}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="下划线 (Ctrl+U)"
            active={state.underline}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <Underline size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="删除线"
            active={state.strike}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="行内代码"
            active={state.code}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code size={16} />
          </ToolbarButton>
          <ColorControl
            type="text"
            value={state.color}
            onSelect={(value) => {
              if (!value) {
                editor.chain().focus().unsetColor().run();
              } else {
                editor.chain().focus().setColor(value).run();
              }
            }}
          />
          <ColorControl
            type="highlight"
            value={state.highlight}
            onSelect={(value) => {
              if (!value) {
                editor.chain().focus().unsetHighlight().run();
              } else {
                editor
                  .chain()
                  .focus()
                  .setHighlight({ color: value })
                  .run();
              }
            }}
          />
          <ToolbarButton
            title="清除文字样式"
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
          >
            <Eraser size={16} />
          </ToolbarButton>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <ToolbarButton
            title="左对齐"
            active={state.align === "left"}
            onClick={() => editor.chain().focus().setTextAlign("left").run()}
          >
            <AlignLeft size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="居中对齐"
            active={state.align === "center"}
            onClick={() => editor.chain().focus().setTextAlign("center").run()}
          >
            <AlignCenter size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="右对齐"
            active={state.align === "right"}
            onClick={() => editor.chain().focus().setTextAlign("right").run()}
          >
            <AlignRight size={16} />
          </ToolbarButton>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <ToolbarButton
            title="无序列表"
            active={state.bulletList}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="有序列表"
            active={state.orderedList}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="任务列表"
            active={state.taskList}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
          >
            <ListTodo size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="引用"
            active={state.blockquote}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote size={16} />
          </ToolbarButton>
          <ToolbarButton
            title="代码块"
            active={state.codeBlock}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <SquareCode size={16} />
          </ToolbarButton>
          <ToolbarButton
            title={state.link ? "编辑链接" : "插入链接"}
            active={Boolean(state.link)}
            onClick={onInsertLink}
          >
            <Link2 size={16} />
          </ToolbarButton>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group insert-group">
          <Dropdown
            trigger={["click"]}
            placement="bottomLeft"
            menu={{ items: insertItems, onClick: handleInsertMenu }}
          >
            <button
              type="button"
              className="toolbar-insert-button"
              onMouseDown={(event) => event.preventDefault()}
            >
              <Plus size={16} />
              插入
              <ChevronDown size={13} />
            </button>
          </Dropdown>
        </div>

        <div className="toolbar-divider" />

        <ToolbarButton
          title="功能面板 (Ctrl + /)"
          onClick={onOpenCommandPalette}
        >
          <Command size={16} />
        </ToolbarButton>
        <ToolbarButton title="AI 帮你写" onClick={onOpenAi}>
          <Sparkles size={16} />
        </ToolbarButton>
      </div>

    </div>
  );
}
