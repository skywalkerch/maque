import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

export type OrderedListVisualStyle = "decimal" | "chinese" | "outline";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockFormatting: {
      setBlockLineHeight: (lineHeight: string | null) => ReturnType;
      setBlockIndent: (delta: number) => ReturnType;
      setBlockIndentLevel: (indent: number) => ReturnType;
      resetBlockFormatting: () => ReturnType;
    };
  }
}

type TextBlockTarget = {
  pos: number;
  attrs: Record<string, unknown>;
};

function clampIndent(value: number) {
  return Math.min(6, Math.max(0, value));
}

function parseIndent(element: HTMLElement) {
  const raw = element.getAttribute("data-indent");
  if (raw !== null) {
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? clampIndent(parsed) : 0;
  }
  const margin = Number.parseFloat(element.style.marginLeft || "");
  if (!Number.isFinite(margin)) return 0;
  return clampIndent(Math.round(margin / 24));
}

function parseLineHeight(element: HTMLElement) {
  const dataValue = element.getAttribute("data-line-height");
  if (dataValue) return dataValue;
  return element.style.lineHeight || null;
}

function isFormattingTextBlock(node: ProseMirrorNode) {
  return node.type.name === "paragraph" || node.type.name === "heading";
}

function collectTextBlocks(state: EditorState): TextBlockTarget[] {
  const { from, to } = state.selection;
  const targets: TextBlockTarget[] = [];
  const seen = new Set<number>();

  if (from === to) {
    const { $from } = state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (isFormattingTextBlock(node)) {
        targets.push({ pos: $from.before(depth), attrs: node.attrs });
        break;
      }
    }
    return targets;
  }

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (isFormattingTextBlock(node)) {
      if (!seen.has(pos)) {
        seen.add(pos);
        targets.push({ pos, attrs: node.attrs });
      }
      return false;
    }
    return true;
  });

  return targets;
}

export const BlockFormatting = Extension.create({
  name: "blockFormatting",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading", "blockquote"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) => parseLineHeight(element),
            renderHTML: (attributes) => {
              if (!attributes.lineHeight) return {};
              return {
                "data-line-height": String(attributes.lineHeight),
                style: `line-height: ${attributes.lineHeight}`,
              };
            },
          },
          indent: {
            default: 0,
            parseHTML: (element) => parseIndent(element),
            renderHTML: (attributes) => {
              const indent = clampIndent(Number(attributes.indent) || 0);
              if (!indent) return {};
              return {
                "data-indent": String(indent),
                style: `margin-left: ${indent * 24}px`,
              };
            },
          },
        },
      },
      {
        types: ["orderedList"],
        attributes: {
          listStyle: {
            default: "decimal",
            parseHTML: (element) => {
              const value = element.getAttribute("data-list-style");
              return value === "chinese" || value === "outline"
                ? value
                : "decimal";
            },
            renderHTML: (attributes) => {
              const style = attributes.listStyle as OrderedListVisualStyle;
              if (style && style !== "decimal") {
                return { "data-list-style": style };
              }
              return {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setBlockLineHeight:
        (lineHeight) =>
        ({ state, tr, dispatch }) => {
          const targets = collectTextBlocks(state);
          if (!targets.length) return false;
          if (dispatch) {
            targets.forEach(({ pos }) => {
              const node = tr.doc.nodeAt(pos);
              if (!node) return;
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                lineHeight: lineHeight || null,
              });
            });
          }
          return true;
        },
      setBlockIndent:
        (delta) =>
        ({ state, tr, dispatch }) => {
          const targets = collectTextBlocks(state);
          if (!targets.length) return false;
          if (dispatch) {
            targets.forEach(({ pos }) => {
              const node = tr.doc.nodeAt(pos);
              if (!node) return;
              const current = Number(node.attrs.indent) || 0;
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: clampIndent(current + delta),
              });
            });
          }
          return true;
        },
      setBlockIndentLevel:
        (indent) =>
        ({ state, tr, dispatch }) => {
          const targets = collectTextBlocks(state);
          if (!targets.length) return false;
          if (dispatch) {
            targets.forEach(({ pos }) => {
              const node = tr.doc.nodeAt(pos);
              if (!node) return;
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: clampIndent(indent),
              });
            });
          }
          return true;
        },
      resetBlockFormatting:
        () =>
        ({ state, tr, dispatch }) => {
          const targets = collectTextBlocks(state);
          if (!targets.length) return false;
          if (dispatch) {
            targets.forEach(({ pos }) => {
              const node = tr.doc.nodeAt(pos);
              if (!node) return;
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                lineHeight: null,
                indent: 0,
              });
            });
          }
          return true;
        },
    };
  },
});

export const FormattingExtras = Extension.create({
  name: "formattingExtras",

  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          textGradient: {
            default: null,
            parseHTML: (element) => {
              const value =
                element.getAttribute("data-text-gradient") ||
                element.style.backgroundImage ||
                "";
              return value.includes("gradient") ? value : null;
            },
            renderHTML: (attributes) => {
              if (!attributes.textGradient) return {};
              return {
                "data-text-gradient": String(attributes.textGradient),
                style: `background-image: ${attributes.textGradient}; -webkit-background-clip: text; background-clip: text; color: transparent;`,
              };
            },
          },
        },
      },
      {
        types: ["highlight"],
        attributes: {
          highlightGradient: {
            default: null,
            parseHTML: (element) => {
              const value =
                element.getAttribute("data-highlight-gradient") ||
                element.style.backgroundImage ||
                "";
              return value.includes("gradient") ? value : null;
            },
            renderHTML: (attributes) => {
              if (!attributes.highlightGradient) return {};
              return {
                "data-highlight-gradient": String(attributes.highlightGradient),
                style: `background-image: ${attributes.highlightGradient}; background-color: transparent;`,
              };
            },
          },
        },
      },
    ];
  },
});

export const FormattingShortcuts = Extension.create({
  name: "formattingShortcuts",

  addKeyboardShortcuts() {
    const shortcuts: Record<string, () => boolean> = {
      "Mod-Alt-0": () => this.editor.commands.setParagraph(),
    };
    ([1, 2, 3, 4, 5, 6] as const).forEach((level) => {
      shortcuts[`Mod-Alt-${level}`] = () =>
        this.editor.commands.setHeading({ level });
    });
    return shortcuts;
  },
});
