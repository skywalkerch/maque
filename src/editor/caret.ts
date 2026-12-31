import type { Editor } from "@tiptap/react";

export function getCaretCoords(editor: Editor) {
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
