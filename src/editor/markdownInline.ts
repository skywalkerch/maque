import { Extension, InputRule, markInputRule } from "@tiptap/core";
import {
  isImageWikiTarget,
  parseWikiImageSize,
  parseWikiInner,
} from "../lib/wiki";

export const MarkdownInlineRules = Extension.create({
  name: "markdownInlineRules",
  addInputRules() {
    const { marks } = this.editor.schema;
    const rules: ReturnType<typeof markInputRule>[] = [];
    const register = (markName: string, find: RegExp) => {
      const type = marks[markName];
      if (!type) return;
      rules.push(markInputRule({ find, type }));
    };

    register(
      "bold",
      /(?<!\\)(?<!\*)\*\*(?![\s*])([^*]+?)\*\*(?!\*)$/,
    );
    register(
      "bold",
      /(?<!\\)(?<![\w_])__(?![\s_])([^_]+?)__(?!_)$/,
    );
    register(
      "italic",
      /(?<!\\)(?<!\*)\*(?![\s*])([^*]+?)\*(?!\*)$/,
    );
    register(
      "italic",
      /(?<!\\)(?<![\w_])_(?![\s_])([^_]+?)_(?!_)$/,
    );
    register(
      "strike",
      /(?<!\\)(?<!~)~~(?![\s~])([^~]+?)~~(?!~)$/,
    );
    register(
      "highlight",
      /(?<!\\)(?<!=)==(?![\s=])([^=]+?)==(?!\s*==)$/,
    );

    const nodes = this.editor.schema.nodes;
    const insideCode = (state: Parameters<InputRule["handler"]>[0]["state"]) =>
      state.selection.$from.marks().some((mark) => mark.type.name === "code");
    const replaceCurrentBlock = (
      props: Parameters<InputRule["handler"]>[0],
      text: string,
      node: ReturnType<NonNullable<typeof nodes.math>["create"]>,
      selectionOffset = 1,
    ) => {
      const { state, chain } = props;
      const { $from } = state.selection;
      if (!$from.parent.isTextblock || $from.parent.textContent !== text) {
        return false;
      }
      const start = $from.before();
      const end = $from.after();
      const isAtom = node.isAtom;
      const next = chain()
        .deleteRange({ from: start, to: end })
        .insertContentAt(start, node);
      if (isAtom) {
        next.setNodeSelection(start);
      } else {
        next.setTextSelection(start + selectionOffset);
      }
      next.run();
      return true;
    };

    if (nodes.math) {
      rules.push(
        new InputRule({
          find: /^\$\$([^\n$]+?)\$\$$/,
          handler: (props) => {
            if (insideCode(props.state)) return null;
            const latex = props.match[1]?.trim();
            if (!latex) return null;
            replaceCurrentBlock(
              props,
              props.match[0],
              nodes.math.create({ latex }),
            );
            return null;
          },
        }),
      );
    }

    if (nodes.mathInline) {
      rules.push(
        new InputRule({
          find: /(?<!\\)\$(?!\$)([^\s$](?:[^$\n]*[^\s$])?)\$$/,
          handler: ({ state, range, match, chain }) => {
            if (insideCode(state)) return null;
            const latex = match[1]?.trim();
            if (!latex) return null;
            chain()
              .deleteRange(range)
              .insertContent({ type: "mathInline", attrs: { latex } })
              .run();
            return null;
          },
        }),
      );
    }

    if (nodes.wikiEmbed) {
      rules.push(
        new InputRule({
          find: /^!\[\[([^\]\n]+)\]\]$/,
          handler: (props) => {
            if (insideCode(props.state)) return null;
            const parsed = parseWikiInner(props.match[1] ?? "");
            if (!parsed.target) return null;
            if (isImageWikiTarget(parsed.target)) {
              const size = parseWikiImageSize(parsed.label);
              replaceCurrentBlock(
                props,
                props.match[0],
                nodes.wikiEmbed.create({
                  target: parsed.target,
                  label: parsed.label,
                  targetId: "",
                  targetTitle: "",
                  kind: "image",
                  src: parsed.target,
                  width: size.width ?? 0,
                  height: size.height ?? 0,
                }),
              );
            } else {
              replaceCurrentBlock(
                props,
                props.match[0],
                nodes.wikiEmbed.create({
                  target: parsed.target,
                  label: parsed.label,
                  targetId: "",
                  targetTitle: "",
                  kind: "doc",
                  src: "",
                  width: 0,
                  height: 0,
                }),
              );
            }
            return null;
          },
        }),
      );
    }

    if (nodes.wikiLink) {
      rules.push(
        new InputRule({
          find: /(?<!!)\[\[([^\]\n]+)\]\]$/,
          handler: ({ state, range, match, chain }) => {
            if (insideCode(state)) return null;
            const parsed = parseWikiInner(match[1] ?? "");
            if (!parsed.target) return null;
            chain()
              .deleteRange(range)
              .insertContent({
                type: "wikiLink",
                attrs: {
                  target: parsed.target,
                  label: parsed.label,
                  targetId: "",
                  targetTitle: "",
                },
              })
              .run();
            return null;
          },
        }),
      );
    }

    if (nodes.image) {
      rules.push(
        new InputRule({
          find: /^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/,
          handler: (props) => {
            if (insideCode(props.state)) return null;
            const rawAlt = props.match[1] ?? "";
            const sizeMatch = /\|(\d{1,5})(?:x(\d{1,5}))?$/.exec(rawAlt);
            const alt = sizeMatch
              ? rawAlt.slice(0, sizeMatch.index).trim()
              : rawAlt;
            const width = sizeMatch ? Number(sizeMatch[1]) : null;
            const height = sizeMatch?.[2] ? Number(sizeMatch[2]) : null;
            replaceCurrentBlock(
              props,
              props.match[0],
              nodes.image.create({
                src: props.match[2] ?? "",
                alt,
                title: props.match[3] ?? null,
                width: width ?? null,
                height: height ?? null,
              }),
            );
            return null;
          },
        }),
      );
    }

    if (nodes.footnoteDef) {
      rules.push(
        new InputRule({
          find: /^\[\^([^\]\s]+)\]:\s$/,
          handler: (props) => {
            if (insideCode(props.state)) return null;
            const footnoteId = props.match[1] ?? "";
            const paragraph = nodes.paragraph.create();
            replaceCurrentBlock(
              props,
              props.match[0],
              nodes.footnoteDef.create({ footnoteId }, paragraph),
              2,
            );
            return null;
          },
        }),
      );
    }

    if (nodes.footnoteRef) {
      rules.push(
        new InputRule({
          find: /\[\^([^\]\s]+)\]$/,
          handler: ({ state, range, match, chain }) => {
            if (insideCode(state)) return null;
            const { $from } = state.selection;
            if ($from.parentOffset <= match[0].length) return null;
            const footnoteId = match[1] ?? "";
            chain()
              .deleteRange(range)
              .insertContent({
                type: "footnoteRef",
                attrs: { footnoteId },
              })
              .run();
            return null;
          },
        }),
      );
    }

    return rules;
  },
});
