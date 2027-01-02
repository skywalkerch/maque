import { Extension, Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Image from "@tiptap/extension-image";
import { looksLikeMarkdown, markdownToHtml } from "../lib/markdown";
import {
  CalloutNodeView,
  DatabaseBlockNodeView,
  DiagramNodeView,
  DocReferenceNodeView,
  DrawingNodeView,
  EmojiRowNodeView,
  EmbedNodeView,
  FootnoteDefNodeView,
  FootnoteRefNodeView,
  ImageNodeView,
  MathBlockNodeView,
  MathInlineNodeView,
  MathNodeView,
  MemoNodeView,
  WikiEmbedNodeView,
  WikiLinkNodeView,
} from "./NodeViews";
import {
  CalendarNodeView,
  CheckinNodeView,
  ColumnsBlockNodeView,
  DateInlineNodeView,
  DetailsBlockNodeView,
  EncryptedBlockNodeView,
  FileBlockNodeView,
  GalleryNodeView,
  KanbanNodeView,
  MentionNodeView,
  PollNodeView,
} from "./ExtraNodeViews";
import { StickerBoardNodeView } from "../plugins/stickers/StickerBoardNodeView";
import { WhiteboardNodeView } from "../plugins/whiteboard/WhiteboardNodeView";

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
      title: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-title")),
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
        "data-title": encodeAttr(node.attrs.title),
      },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});

export const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-target")),
      },
      label: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-label")),
      },
      targetId: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-doc-id")),
      },
      targetTitle: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-doc-title")),
      },
      embed: {
        default: false,
        parseHTML: (element) =>
          element.getAttribute("data-embed") === "true",
        renderHTML: (attributes) =>
          attributes.embed ? { "data-embed": "true" } : {},
      },
    };
  },
  parseHTML() {
    return [
      { tag: 'span[data-type="wiki-link"]' },
    ];
  },
  renderHTML({ node }) {
    return [
      "span",
      {
        "data-type": "wiki-link",
        "data-target": encodeAttr(node.attrs.target),
        "data-label": encodeAttr(node.attrs.label),
        "data-doc-id": encodeAttr(node.attrs.targetId),
        "data-doc-title": encodeAttr(node.attrs.targetTitle),
        "data-embed": node.attrs.embed ? "true" : "",
      },
      String(node.attrs.label || node.attrs.target || ""),
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(WikiLinkNodeView);
  },
});

export const WikiEmbed = Node.create({
  name: "wikiEmbed",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-target")),
      },
      label: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-label")),
      },
      targetId: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-doc-id")),
      },
      targetTitle: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-doc-title")),
      },
      kind: {
        default: "doc",
        parseHTML: (element) =>
          element.getAttribute("data-kind") === "image" ? "image" : "doc",
      },
      src: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-src")),
      },
      width: {
        default: 0,
        parseHTML: (element) =>
          Number(element.getAttribute("data-width")) || 0,
      },
      height: {
        default: 0,
        parseHTML: (element) =>
          Number(element.getAttribute("data-height")) || 0,
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="wiki-embed"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "wiki-embed",
        "data-target": encodeAttr(node.attrs.target),
        "data-label": encodeAttr(node.attrs.label),
        "data-doc-id": encodeAttr(node.attrs.targetId),
        "data-doc-title": encodeAttr(node.attrs.targetTitle),
        "data-kind": String(node.attrs.kind ?? "doc"),
        "data-src": encodeAttr(node.attrs.src),
        "data-width": Number(node.attrs.width) > 0
          ? String(Number(node.attrs.width))
          : "",
        "data-height": Number(node.attrs.height) > 0
          ? String(Number(node.attrs.height))
          : "",
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(WikiEmbedNodeView);
  },
});

export const FootnoteRef = Node.create({
  name: "footnoteRef",
  priority: 1000,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      footnoteId: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-footnote-id")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'sup[data-type="footnote-ref"]', priority: 100 }];
  },
  renderHTML({ node }) {
    const id = String(node.attrs.footnoteId ?? "");
    return [
      "sup",
      {
        "data-type": "footnote-ref",
        "data-footnote-id": encodeAttr(id),
      },
      `[${id}]`,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FootnoteRefNodeView);
  },
});

export const FootnoteDef = Node.create({
  name: "footnoteDef",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      footnoteId: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-footnote-id")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="footnote-def"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "footnote-def",
        "data-footnote-id": encodeAttr(node.attrs.footnoteId),
      },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FootnoteDefNodeView);
  },
});

export const EmojiRow = Node.create({
  name: "emojiRow",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      emojis: {
        default: "[]",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-emojis")) || "[]",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="emoji-row"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "emoji-row",
        "data-emojis": encodeAttr(node.attrs.emojis ?? "[]"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EmojiRowNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        return (
          target instanceof Element &&
          Boolean(target.closest("button"))
        );
      },
    });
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
    return ReactNodeViewRenderer(DrawingNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        if (!(target instanceof Element)) return false;
        if (target.closest("[data-drag-handle]")) return false;
        return Boolean(target.closest(".drawing-node.is-inline"));
      },
    });
  },
});

export const WhiteboardBlock = Node.create({
  name: "whiteboardBlock",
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
        default: "自由画板",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-title")) || "自由画板",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="whiteboard-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "whiteboard-block",
        "data-scene": encodeAttr(node.attrs.scene),
        "data-svg": encodeAttr(node.attrs.svg),
        "data-title": encodeAttr(node.attrs.title || "自由画板"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(WhiteboardNodeView);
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

export const Math = Node.create({
  name: "math",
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
    return [{ tag: 'div[data-type="math"]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      {
        ...HTMLAttributes,
        "data-type": "math",
        "data-latex": encodeAttr(node.attrs.latex),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        return (
          target instanceof Element &&
          Boolean(target.closest(".math-editor-popover"))
        );
      },
    });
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
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      {
        ...HTMLAttributes,
        "data-type": "math-block",
        "data-latex": encodeAttr(node.attrs.latex),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathBlockNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        return (
          target instanceof Element &&
          Boolean(target.closest(".math-editor-popover"))
        );
      },
    });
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
      display: {
        default: false,
        parseHTML: (element) =>
          element.getAttribute("data-display") === "true",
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
        ...(node.attrs.display ? { "data-display": "true" } : {}),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathInlineNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        return (
          target instanceof Element &&
          Boolean(target.closest(".math-editor-popover"))
        );
      },
    });
  },
});

export { Subscript, Superscript };

export const SizedImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => {
          const raw =
            element.getAttribute("width") || element.style.width || "";
          const value = Number.parseInt(raw, 10);
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attributes) =>
          Number(attributes.width) > 0
            ? { width: String(Number(attributes.width)) }
            : {},
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const raw =
            element.getAttribute("height") || element.style.height || "";
          const value = Number.parseInt(raw, 10);
          return Number.isFinite(value) && value > 0 ? value : null;
        },
        renderHTML: (attributes) =>
          Number(attributes.height) > 0
            ? { height: String(Number(attributes.height)) }
            : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        return (
          target instanceof Element &&
          Boolean(target.closest(".image-resize-handle"))
        );
      },
    });
  },
}).configure({ allowBase64: true });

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

export const StickerBoard = Node.create({
  name: "stickerBoard",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      stickers: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-stickers")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="sticker-board"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "sticker-board",
        "data-stickers": encodeAttr(node.attrs.stickers),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(StickerBoardNodeView);
  },
});

export const DetailsBlock = Node.create({
  name: "detailsBlock",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      summary: {
        default: "折叠内容",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-summary")) || "折叠内容",
      },
      open: {
        default: true,
        parseHTML: (element) => element.getAttribute("data-open") !== "false",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="details-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "details-block",
        "data-summary": encodeAttr(node.attrs.summary),
        "data-open": String(node.attrs.open !== false),
      },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DetailsBlockNodeView);
  },
});

export const Column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },
  renderHTML() {
    return ["div", { "data-type": "column" }, 0];
  },
});

export const ColumnsBlock = Node.create({
  name: "columnsBlock",
  group: "block",
  content: "column+",
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="columns-block"]' }];
  },
  renderHTML() {
    return ["div", { "data-type": "columns-block" }, 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ColumnsBlockNodeView);
  },
});

export const GalleryBlock = Node.create({
  name: "galleryBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      variant: {
        default: "gallery",
        parseHTML: (element) =>
          element.getAttribute("data-variant") === "album" ? "album" : "gallery",
      },
      images: {
        default: "[]",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-images")) || "[]",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="gallery-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "gallery-block",
        "data-variant": String(node.attrs.variant ?? "gallery"),
        "data-images": encodeAttr(node.attrs.images ?? "[]"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GalleryNodeView);
  },
});

export const CalendarBlock = Node.create({
  name: "calendarBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      month: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-month")),
      },
      events: {
        default: "[]",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-events")) || "[]",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="calendar-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "calendar-block",
        "data-month": encodeAttr(node.attrs.month),
        "data-events": encodeAttr(node.attrs.events ?? "[]"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalendarNodeView);
  },
});

export const DateInline = Node.create({
  name: "dateInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      date: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-date")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="date-inline"]' }];
  },
  renderHTML({ node }) {
    return [
      "span",
      {
        "data-type": "date-inline",
        "data-date": encodeAttr(node.attrs.date),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(DateInlineNodeView);
  },
});

const DEFAULT_POLL_OPTIONS = JSON.stringify([
  { id: "opt-1", label: "方案 A", votes: 0 },
  { id: "opt-2", label: "方案 B", votes: 0 },
]);

export const PollBlock = Node.create({
  name: "pollBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      question: {
        default: "你更倾向于哪个方案？",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-question")) ||
          "你更倾向于哪个方案？",
      },
      options: {
        default: DEFAULT_POLL_OPTIONS,
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-options")) || DEFAULT_POLL_OPTIONS,
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="poll-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "poll-block",
        "data-question": encodeAttr(node.attrs.question),
        "data-options": encodeAttr(node.attrs.options ?? DEFAULT_POLL_OPTIONS),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(PollNodeView);
  },
});

export const CheckinBlock = Node.create({
  name: "checkinBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      title: {
        default: "每日打卡",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-title")) || "每日打卡",
      },
      records: {
        default: "[]",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-records")) || "[]",
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="checkin-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "checkin-block",
        "data-title": encodeAttr(node.attrs.title),
        "data-records": encodeAttr(node.attrs.records ?? "[]"),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CheckinNodeView);
  },
});

export const EncryptedBlock = Node.create({
  name: "encryptedBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      salt: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-salt")),
      },
      iv: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-iv")),
      },
      cipher: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-cipher")),
      },
      hint: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-hint")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="encrypted-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "encrypted-block",
        "data-salt": encodeAttr(node.attrs.salt),
        "data-iv": encodeAttr(node.attrs.iv),
        "data-cipher": encodeAttr(node.attrs.cipher),
        "data-hint": encodeAttr(node.attrs.hint),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(EncryptedBlockNodeView);
  },
});

export const FileBlock = Node.create({
  name: "fileBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      name: {
        default: "本地文件",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-file-name")) || "本地文件",
      },
      path: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-file-path")),
      },
      size: {
        default: 0,
        parseHTML: (element) =>
          Number(element.getAttribute("data-file-size")) || 0,
      },
      mime: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-file-mime")),
      },
      dataUrl: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-file-data")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="file-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "file-block",
        "data-file-name": encodeAttr(node.attrs.name),
        "data-file-path": encodeAttr(node.attrs.path),
        "data-file-size": String(Number(node.attrs.size) || 0),
        "data-file-mime": encodeAttr(node.attrs.mime),
        "data-file-data": encodeAttr(node.attrs.dataUrl),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FileBlockNodeView);
  },
});

const DEFAULT_KANBAN_COLUMNS = JSON.stringify([
  { id: "todo", title: "待处理", cards: [] },
  { id: "doing", title: "进行中", cards: [] },
  { id: "done", title: "已完成", cards: [] },
]);

export const KanbanBlock = Node.create({
  name: "kanbanBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      columns: {
        default: DEFAULT_KANBAN_COLUMNS,
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-columns")) ||
          DEFAULT_KANBAN_COLUMNS,
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="kanban-block"]' }];
  },
  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "kanban-block",
        "data-columns": encodeAttr(node.attrs.columns ?? DEFAULT_KANBAN_COLUMNS),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(KanbanNodeView);
  },
});

export const Mention = Node.create({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      targetType: {
        default: "doc",
        parseHTML: (element) =>
          element.getAttribute("data-target-type") === "memo" ? "memo" : "doc",
      },
      targetId: {
        default: "",
        parseHTML: (element) =>
          decodeAttr(element.getAttribute("data-target-id")),
      },
      label: {
        default: "",
        parseHTML: (element) => decodeAttr(element.getAttribute("data-label")),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="mention"]' }];
  },
  renderHTML({ node }) {
    return [
      "span",
      {
        "data-type": "mention",
        "data-target-type": String(node.attrs.targetType ?? "doc"),
        "data-target-id": encodeAttr(node.attrs.targetId),
        "data-label": encodeAttr(node.attrs.label),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MentionNodeView);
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

