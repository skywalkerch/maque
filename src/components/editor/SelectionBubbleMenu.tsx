import { BubbleMenu } from "@tiptap/react/menus";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  Strikethrough,
  Underline,
} from "lucide-react";
import { cn } from "../../lib/utils";

export function SelectionBubbleMenu({
  editor,
  onInsertLink,
}: {
  editor: Editor;
  onInsertLink: () => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      highlight: current.isActive("highlight"),
    }),
  });

  return (
    <BubbleMenu
      editor={editor}
      updateDelay={120}
      options={{ placement: "top", offset: 10 }}
      shouldShow={({ editor: current, state }) => {
        if (current.view.composing) return false;
        if (state.selection.empty) return false;
        if (current.isActive("codeBlock")) return false;
        return !current.isActive("drawingBlock") && !current.isActive("embed");
      }}
      className="selection-bubble"
    >
      <button
        type="button"
        className={cn(state.bold && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="加粗"
      >
        <Bold size={15} />
      </button>
      <button
        type="button"
        className={cn(state.italic && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="斜体"
      >
        <Italic size={15} />
      </button>
      <button
        type="button"
        className={cn(state.underline && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        title="下划线"
      >
        <Underline size={15} />
      </button>
      <button
        type="button"
        className={cn(state.strike && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="删除线"
      >
        <Strikethrough size={15} />
      </button>
      <button
        type="button"
        className={cn(state.code && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().toggleCode().run()}
        title="行内代码"
      >
        <Code size={15} />
      </button>
      <button
        type="button"
        className={cn(state.highlight && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() =>
          editor
            .chain()
            .focus()
            .toggleHighlight({ color: "#fff2a8" })
            .run()
        }
        title="高亮"
      >
        <Highlighter size={15} />
      </button>
      <span className="bubble-divider" />
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={onInsertLink}
        title="链接"
      >
        <Link2 size={15} />
      </button>
    </BubbleMenu>
  );
}
