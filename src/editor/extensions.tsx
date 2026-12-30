import { Extension, Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { looksLikeMarkdown, markdownToHtml } from "../lib/markdown";
import {
  CalloutNodeView,
  DatabaseBlockNodeView,
  DiagramNodeView,
  DocReferenceNodeView,
  DrawingNodeView,
  EmbedNodeView,
  MathBlockNodeView,
  MathInlineNodeView,
  MemoNodeView,
} from "./NodeViews";

function encodeAttr(value: unknown) {
  return encodeURIComponent(String(value ?? ""));
}

function decodeAttr(value: string | null) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      type: {
        default: "info",
        parseHTML: (element) =>
          element.getAttribute("data-callout-type") ?? "info",
      },
      emoji: {
        default: "💡",
        parseHTML: (element) => element.getAttribute("data-emoji") ?? "💡",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "callout",
        "data-callout-type": String(node.attrs.type ?? "info"),
        "data-emoji": String(node.attrs.emoji ?? "💡"),
      },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});

export const DrawingBlock = Node.create({
  name: "drawingBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      scene: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-scene")),
      },
      svg: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-svg")),
      },
      title: {
        default: "未命名绘图",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-title")) || "未命名绘图",
      },
      kind: {
        default: "board",
        parseHTML: (element) =>
          element.getAttribute("data-kind") === "mindmap" ? "mindmap" : "board",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="drawing-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "drawing-block",
        "data-scene": encodeAttr(node.attrs.scene),
        "data-svg": encodeAttr(node.attrs.svg),
        "data-title": encodeAttr(node.attrs.title || "未命名绘图"),
        "data-kind": String(node.attrs.kind ?? "board"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DrawingNodeView);
  },
});

export const DiagramBlock = Node.create({
  name: "diagramBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      code: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-code")),
      },
      svg: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-svg")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="diagram-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "diagram-block",
        "data-code": encodeAttr(node.attrs.code),
        "data-svg": encodeAttr(node.attrs.svg),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DiagramNodeView);
  },
});

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-latex")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "math-block",
        "data-latex": encodeAttr(node.attrs.latex),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathBlockNodeView);
  },
});

export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-latex")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="math-inline"]' }];
  },
  renderHTML({ node }) {
    return [
      "span",
      {
        "data-type": "math-inline",
        "data-latex": encodeAttr(node.attrs.latex),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathInlineNodeView);
  },
});

export const EmbedBlock = Node.create({
  name: "embed",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      url: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-url")),
      },
      title: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-title")),
      },
      provider: {
        default: "web",
        parseHTML: (element) => element.getAttribute("data-provider") ?? "web",
      },
      kind: {
        default: "embed",
        parseHTML: (element) =>
          element.getAttribute("data-kind") === "bookmark" ? "bookmark" : "embed",
      },
      iframeSrc: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-iframe")),
      },
      renderMode: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-render") ?? "",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="embed"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "embed",
        "data-url": encodeAttr(node.attrs.url),
        "data-title": encodeAttr(node.attrs.title),
        "data-provider": String(node.attrs.provider ?? "web"),
        "data-kind": String(node.attrs.kind ?? "embed"),
        "data-iframe": encodeAttr(node.attrs.iframeSrc),
        "data-render": String(node.attrs.renderMode ?? ""),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EmbedNodeView);
  },
});

export const MemoBlock = Node.create({
  name: "memoBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      memoId: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-memo-id")),
      },
      title: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-memo-title")),
      },
      excerpt: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-memo-excerpt")),
      },
      updatedAt: {
        default: 0,
        parseHTML: (element) =>
          Number(element.getAttribute("data-memo-updated-at")) || 0,
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="memo-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "memo-block",
        "data-memo-id": encodeAttr(node.attrs.memoId),
        "data-memo-title": encodeAttr(node.attrs.title),
        "data-memo-excerpt": encodeAttr(node.attrs.excerpt),
        "data-memo-updated-at": String(node.attrs.updatedAt ?? 0),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MemoNodeView);
  },
});

export const DocReference = Node.create({
  name: "docReference",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      docId: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-doc-id")),
      },
      title: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-doc-title")),
      },
      excerpt: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-doc-excerpt")),
      },
      bookName: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-doc-book")),
      },
      updatedAt: {
        default: 0,
        parseHTML: (element) =>
          Number(element.getAttribute("data-doc-updated-at")) || 0,
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="doc-reference"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "doc-reference",
        "data-doc-id": encodeAttr(node.attrs.docId),
        "data-doc-title": encodeAttr(node.attrs.title),
        "data-doc-excerpt": encodeAttr(node.attrs.excerpt),
        "data-doc-book": encodeAttr(node.attrs.bookName),
        "data-doc-updated-at": String(node.attrs.updatedAt ?? 0),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DocReferenceNodeView);
  },
});

export const DatabaseBlock = Node.create({
  name: "databaseBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      tableId: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-table-id")),
      },
      title: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-table-title")),
      },
      icon: {
        default: "table",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-table-icon")) || "table",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="database-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "database-block",
        "data-table-id": encodeAttr(node.attrs.tableId),
        "data-table-title": encodeAttr(node.attrs.title),
        "data-table-icon": encodeAttr(node.attrs.icon || "table"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DatabaseBlockNodeView);
  },
});

export const MarkdownPaste = Extension.create({
  name: "markdownPaste",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handlePaste(view, event) {
            if (view.composing || editor.isActive("codeBlock")) return false;
            const data = event.clipboardData;
            if (!data) return false;
            const html = data.getData("text/html");
            if (html.trim()) return false;
            const text = data.getData("text/plain");
            if (!looksLikeMarkdown(text)) return false;
            const converted = markdownToHtml(text);
            if (!converted || converted === "<p></p>") return false;
            editor.commands.insertContent(converted);
            return true;
          },
        },
      }),
      new Plugin({
        view(view) {
          const closePasteBoundary = () => {
            if (view.isDestroyed || view.composing) return;
            view.dispatch(closeHistory(view.state.tr));
          };
          const handlePasteBoundary = () => {
            if (view.isDestroyed || view.composing) return;
            closePasteBoundary();
            queueMicrotask(() => closePasteBoundary());
          };
          view.dom.addEventListener("paste", handlePasteBoundary, true);
          return {
            destroy() {
              view.dom.removeEventListener(
                "paste",
                handlePasteBoundary,
                true,
              );
            },
          };
        },
      }),
    ];
  },
});

