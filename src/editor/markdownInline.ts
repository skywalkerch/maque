import { Extension, markInputRule } from "@tiptap/core";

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

    return rules;
  },
});
