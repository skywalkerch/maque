import type { EditorSettings } from "../types";

export type AiActionId =
  | "continue"
  | "polish"
  | "shorten"
  | "expand"
  | "outline"
  | "summary"
  | "todos"
  | "formal"
  | "casual";

export interface AiAction {
  id: AiActionId;
  label: string;
  hint: string;
  instruction: string;
}

export const AI_ACTIONS: AiAction[] = [
  {
    id: "continue",
    label: "续写",
    hint: "顺着内容继续写",
    instruction:
      "请延续下面的内容继续写作，保持原有语气、视角和 Markdown 层级，直接输出续写部分，不要重复原文。",
  },
  {
    id: "polish",
    label: "润色",
    hint: "表达更流畅自然",
    instruction:
      "请润色以下内容，使表达更流畅自然、逻辑更清晰，保持原意与 Markdown 结构，只输出润色后的内容，不要附加解释。",
  },
  {
    id: "shorten",
    label: "精简",
    hint: "删除冗余表达",
    instruction:
      "请精简以下内容，删除冗余表达，保留关键信息与 Markdown 结构，只输出精简后的内容，不要附加解释。",
  },
  {
    id: "expand",
    label: "扩写",
    hint: "补充细节与例子",
    instruction:
      "请扩写以下内容，补充细节、例子或论证，使内容更充实，保持原有风格，只输出扩写后的内容，不要附加解释。",
  },
  {
    id: "outline",
    label: "生成大纲",
    hint: "梳理文章结构",
    instruction:
      "请根据以下内容生成一份层次清晰的 Markdown 大纲，使用 ## 和 - 列表组织，只输出大纲内容，不要附加解释。",
  },
  {
    id: "summary",
    label: "总结要点",
    hint: "提炼核心信息",
    instruction:
      "请总结以下内容的核心要点，使用 Markdown 无序列表输出 3 至 6 条，只输出总结内容，不要附加解释。",
  },
  {
    id: "todos",
    label: "提取待办",
    hint: "生成任务清单",
    instruction:
      "请从以下内容中提取可执行的待办事项，使用 Markdown 任务列表（- [ ]）输出；如果没有明确待办，请给出合理的下一步建议。只输出待办列表，不要附加解释。",
  },
  {
    id: "formal",
    label: "更正式",
    hint: "专业书面表达",
    instruction:
      "请将以下内容改写为更正式、专业的表达，保持原意与 Markdown 结构，只输出改写结果，不要附加解释。",
  },
  {
    id: "casual",
    label: "更口语",
    hint: "自然轻松表达",
    instruction:
      "请将以下内容改写为更自然、口语化但不失条理的中文表达，保持原意与 Markdown 结构，只输出改写结果，不要附加解释。",
  },
];

export interface AiGenerateInput {
  action: AiActionId;
  instruction?: string;
  context: string;
  settings: Pick<EditorSettings, "aiBaseUrl" | "aiModel" | "aiApiKey">;
  signal?: AbortSignal;
}

export interface AiGenerateResult {
  markdown: string;
  source: "remote" | "local";
  notice?: string;
}

function cleanText(input: string) {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/\u200b/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function mapOutsideCode(input: string, transform: (text: string) => string) {
  const parts = input.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g);
  return parts
    .map((part, index) =>
      index % 2 === 1 ? part : transform(part),
    )
    .join("");
}

function stripMarkdown(input: string) {
  return input
    .replace(/\u200b/g, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[\s>*+-]+\s*/gm, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSentences(input: string) {
  const plain = stripMarkdown(input).replace(/([。！？!?；;])/g, "$1\n");
  return plain
    .split("\n")
    .map((item) => item.trim())
    .filter((item) => item.length >= 4);
}

function extractTopic(input: string) {
  const heading = input.match(/^#{1,6}\s+(.+)$/m);
  if (heading?.[1]) return heading[1].trim().slice(0, 28);
  const first = splitSentences(input)[0];
  return (first ?? "当前内容").slice(0, 24);
}

function extractKeySentences(input: string, count: number) {
  const sentences = splitSentences(input);
  if (!sentences.length) return [];
  const unique: Array<{ text: string; index: number; score: number }> = [];
  const seen = new Set<string>();
  sentences.forEach((sentence, index) => {
    const key = sentence.slice(0, 22);
    if (seen.has(key)) return;
    seen.add(key);
    const keywordBonus =
      /(关键|核心|重点|因此|需要|应该|结论|目标|问题|方案|下一步|建议|风险)/.test(
        sentence,
      )
        ? 14
        : 0;
    const lengthScore = Math.min(60, sentence.length) - Math.abs(sentence.length - 34) * 0.3;
    unique.push({ text: sentence, index, score: lengthScore + keywordBonus });
  });
  return unique
    .sort((first, second) => second.score - first.score)
    .slice(0, Math.max(1, count))
    .sort((first, second) => first.index - second.index)
    .map((item) => item.text);
}

function polishLocal(input: string) {
  const cleaned = mapOutsideCode(cleanText(input), (part) => {
    let next = part
      .replace(/([\u4e00-\u9fa5])([A-Za-z0-9])/g, "$1 $2")
      .replace(/([A-Za-z0-9])([\u4e00-\u9fa5])/g, "$1 $2")
      .replace(/[ \t]+([，。！？；：、）】》])/g, "$1")
      .replace(/([，。！？；：、（【《])[ \t]+/g, "$1")
      .replace(/([，,]){2,}/g, "，")
      .replace(/([。]){2,}/g, "。")
      .replace(/([！]){2,}/g, "！")
      .replace(/([？]){2,}/g, "？")
      .replace(/[，、]\s*([。！？])/g, "$1");
    return next.replace(/\n{3,}/g, "\n\n").trim();
  });
  return cleaned || cleanText(input);
}

function shortenLocal(input: string) {
  const plain = stripMarkdown(input);
  if (plain.length <= 70) return polishLocal(input);
  const sentences = extractKeySentences(input, Math.max(2, Math.min(4, Math.ceil(plain.length / 90))));
  if (!sentences.length) return polishLocal(input);
  return sentences.join("\n");
}

function formalLocal(input: string) {
  const replacements: Array<[RegExp, string]> = [
    [/搞定/g, "完成"],
    [/咋/g, "如何"],
    [/啥/g, "什么"],
    [/挺/g, "较为"],
    [/特别/g, "非常"],
    [/看看/g, "评估"],
    [/马上/g, "尽快"],
    [/没问题/g, "可以满足要求"],
    [/差不多/g, "基本一致"],
    [/也可以/g, "同样可以"],
    [/咱们/g, "我们"],
    [/一块儿/g, "一并"],
    [/弄/g, "处理"],
    [/别忘了/g, "请注意"],
  ];
  return mapOutsideCode(polishLocal(input), (part) => {
    let next = part;
    replacements.forEach(([pattern, value]) => {
      next = next.replace(pattern, value);
    });
    return next;
  });
}

function casualLocal(input: string) {
  const replacements: Array<[RegExp, string]> = [
    [/因此/g, "所以"],
    [/然而/g, "不过"],
    [/此外/g, "另外"],
    [/尽管/g, "虽然"],
    [/随后/g, "然后"],
    [/进行/g, "做"],
    [/较为/g, "挺"],
    [/非常/g, "特别"],
    [/尽快/g, "马上"],
  ];
  return mapOutsideCode(polishLocal(input), (part) => {
    let next = part;
    replacements.forEach(([pattern, value]) => {
      next = next.replace(pattern, value);
    });
    return next;
  });
}

function continueLocal(input: string, instruction?: string) {
  const topic = extractTopic(input) || (instruction ? instruction.slice(0, 24) : "当前主题");
  return `围绕「${topic}」，可以从以下几个方面继续展开：

- **背景与动机**：说明这件事为什么值得做，以及它具体解决了什么问题。
- **关键做法**：结合真实场景，补充 2–3 个可执行的步骤或判断依据。
- **取舍与风险**：提前识别可能的阻碍，并写下对应的应对方式。
- **下一步行动**：明确接下来 24 小时内可以完成的一件事。`;
}

function expandLocal(input: string, instruction?: string) {
  const base = polishLocal(input);
  const topic = extractTopic(input) || (instruction ? instruction.slice(0, 24) : "这部分内容");
  if (!base) {
    return `## ${topic}

- 背景：补充这件事的起因与当前状态。
- 重点：说明最值得关注的 2–3 个细节。
- 行动：列出接下来可以执行的步骤。`;
  }
  return `${base}

进一步展开：

- **具体场景**：补充一个真实例子，让读者能直观理解「${topic}」。
- **原因与依据**：解释背后的判断逻辑，以及为什么选择当前做法。
- **可执行步骤**：把想法拆解成可以立即开始的 2–3 个动作。`;
}

function outlineLocal(input: string, instruction?: string) {
  const topic = extractTopic(input) || (instruction ? instruction.slice(0, 24) : "内容大纲");
  const keys = extractKeySentences(input, 8);
  if (!keys.length) {
    return `## ${topic}

### 背景与目标
- 说明主题与要解决的问题

### 核心内容
- 关键做法一
- 关键做法二
- 关键做法三

### 总结与下一步
- 结论与行动项`;
  }
  const groupSize = Math.max(1, Math.ceil(keys.length / 3));
  const groups = [
    { title: "背景与现状", items: keys.slice(0, groupSize) },
    { title: "核心要点", items: keys.slice(groupSize, groupSize * 2) },
    { title: "结论与行动", items: keys.slice(groupSize * 2) },
  ].filter((group) => group.items.length);
  return `## ${topic}

${groups
  .map(
    (group) =>
      `### ${group.title}\n${group.items.map((item) => `- ${item}`).join("\n")}`,
  )
  .join("\n\n")}`;
}

function summaryLocal(input: string) {
  const keys = extractKeySentences(input, 5);
  if (!keys.length) return "暂无足够内容可供总结，请先补充正文或选择一段文字。";
  return keys.map((item) => `- ${item}`).join("\n");
}

function todosLocal(input: string) {
  const existing = input
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+\[[ xX]\]/.test(line));
  if (existing.length) {
    return existing
      .map((line) => line.replace(/^[-*]\s+\[[ xX]\]\s*/, "- [ ] "))
      .join("\n");
  }
  const candidates = input
    .split("\n")
    .map((line) =>
      stripMarkdown(line)
        .replace(/^(待办|TODO|下一步|计划|需要|应该)[:：]?\s*/i, "")
        .trim(),
    )
    .filter(
      (line) =>
        line.length >= 5 &&
        /(待办|TODO|需要|应该|下一步|计划|完成|跟进|确认|补充|优化|修复)/i.test(line),
    );
  const unique = Array.from(new Set(candidates)).slice(0, 6);
  if (unique.length) {
    return unique.map((item) => `- [ ] ${item.slice(0, 60)}`).join("\n");
  }
  const keys = extractKeySentences(input, 3);
  if (!keys.length) {
    return "- [ ] 明确下一步要完成的具体事项\n- [ ] 确认负责人和截止时间";
  }
  return keys.map((item) => `- [ ] 跟进：${item.slice(0, 52)}`).join("\n");
}

function runLocal(
  action: AiActionId,
  context: string,
  instruction?: string,
) {
  const text = context.trim();
  switch (action) {
    case "continue":
      return continueLocal(text, instruction);
    case "polish":
      return polishLocal(text);
    case "shorten":
      return shortenLocal(text);
    case "expand":
      return expandLocal(text, instruction);
    case "outline":
      return outlineLocal(text, instruction);
    case "summary":
      return summaryLocal(text);
    case "todos":
      return todosLocal(text);
    case "formal":
      return formalLocal(text);
    case "casual":
      return casualLocal(text);
    default:
      return polishLocal(text);
  }
}

function stripCodeFence(markdown: string) {
  const trimmed = markdown.trim();
  const match = trimmed.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i);
  return match ? match[1].trim() : trimmed;
}

async function runRemote(
  input: AiGenerateInput,
): Promise<AiGenerateResult> {
  const action =
    AI_ACTIONS.find((item) => item.id === input.action) ?? AI_ACTIONS[0];
  const baseUrl = (input.settings.aiBaseUrl || "https://api.openai.com/v1")
    .trim()
    .replace(/\/+$/, "");
  const endpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`;
  const extra = input.instruction?.trim()
    ? `\n\n额外要求：${input.instruction.trim()}`
    : "";
  const controller = new AbortController();
  const abortFromInput = () => controller.abort();
  if (input.signal) {
    if (input.signal.aborted) controller.abort();
    else input.signal.addEventListener("abort", abortFromInput, { once: true });
  }
  const timeout = window.setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.settings.aiApiKey.trim()}`,
      },
      body: JSON.stringify({
        model: input.settings.aiModel.trim() || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              "你是麻雀文档的中文写作助手。请直接输出可以插入文档的 Markdown 正文，不要解释你做了什么，也不要用代码块包裹整段结果。",
          },
          {
            role: "user",
            content: `${action.instruction}${extra}\n\n---\n\n${input.context.trim()}`,
          },
        ],
        temperature: 0.7,
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`AI 服务返回 HTTP ${response.status}`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("AI 服务没有返回内容");
    return { markdown: stripCodeFence(content), source: "remote" };
  } finally {
    window.clearTimeout(timeout);
    input.signal?.removeEventListener("abort", abortFromInput);
  }
}

export async function generateAiDraft(
  input: AiGenerateInput,
): Promise<AiGenerateResult> {
  const fallback = (notice?: string): AiGenerateResult => ({
    markdown: runLocal(input.action, input.context, input.instruction),
    source: "local",
    notice:
      notice ??
      "当前使用本地离线写作辅助生成。在「设置 → AI 写作」中配置 OpenAI 兼容接口后，可获得更智能的生成结果。",
  });
  if (!input.settings.aiApiKey.trim()) {
    return fallback();
  }
  try {
    return await runRemote(input);
  } catch (error) {
    if (input.signal?.aborted) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    return fallback(`AI 接口调用失败（${reason}），已自动切换为本地离线写作辅助。`);
  }
}
