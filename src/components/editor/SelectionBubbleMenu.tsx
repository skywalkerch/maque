import { BubbleMenu } from "@tiptap/react/menus";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Code,
  Eraser,
  Italic,
  Link2,
  Strikethrough,
  Underline,
} from "../ui/icons";
import { cn } from "../../lib/utils";
import { ColorControl } from "./ColorControl";

export function SelectionBubbleMenu({
  editor,
  onInsertLink,
}: {
  editor: Editor;
  onInsertLink: () => void;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle = current.getAttributes("textStyle");
      const highlight = current.getAttributes("highlight");
      return {
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        code: current.isActive("code"),
        color: String(textStyle.color ?? ""),
        textGradient: String(textStyle.textGradient ?? ""),
        highlight: String(highlight.color ?? ""),
        highlightGradient: String(highlight.highlightGradient ?? ""),
        link: String(current.getAttributes("link").href ?? ""),
      };
    },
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
        return (
          !current.isActive("drawingBlock") &&
          !current.isActive("embed") &&
          !current.isActive("image") &&
          !current.isActive("math") &&
          !current.isActive("mathBlock") &&
          !current.isActive("mathInline")
        );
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
      <span className="bubble-divider" />
      <ColorControl
        type="text"
        value={state.textGradient || state.color}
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
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor.chain().focus().unsetAllMarks().run()}
        title="清除文字样式"
      >
        <Eraser size={15} />
      </button>
      <span className="bubble-divider" />
      <button
        type="button"
        className={cn(state.link && "active")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onInsertLink}
        title="链接"
      >
        <Link2 size={15} />
      </button>
    </BubbleMenu>
  );
}
