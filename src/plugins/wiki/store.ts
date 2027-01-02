import { create } from "zustand";
import { api } from "../../lib/api";
import { generateAssistantText, getAgentConfigurationIssue } from "../../lib/agent/runtime";
import { htmlToMarkdown, markdownToPlainText } from "../../lib/markdown";
import { getMemoTitle } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import { isPluginEnabled } from "../registry";
import type {
  WikiCategory,
  WikiEntry,
  WikiEntryKind,
  WikiIndex,
  WikiIndexStats,
  WikiSettings,
} from "./types";

export const WIKI_PLUGIN_ID = "wiki";
const INDEX_KEY = "index";
const SETTINGS_KEY = "settings";
const DEFAULT_WIKI_SETTINGS: WikiSettings = {
  autoIndex: true,
  intervalMinutes: 30,
};
const MAX_INDEXED_DOCUMENTS = 600;

export function hashText(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16).padStart(8, "0")}-${text.length.toString(16)}`;
}

function uniqueStrings(values: unknown, limit: number, maxLength = 48) {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const value = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value.slice(0, maxLength));
    if (result.length >= limit) break;
  }
  return result;
}

function compactText(text: string, limit: number) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= limit) return compact;
  return `${compact.slice(0, limit)}…`;
}

function extractHeadings(markdown: string, html: string) {
  const fromMarkdown = Array.from(
    markdown.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm),
  )
    .map((match) => match[1].replace(/[*_`~]/g, "").trim())
    .filter(Boolean);
  if (fromMarkdown.length) return uniqueStrings(fromMarkdown, 30, 80);
  if (!html) return [];
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return uniqueStrings(
      Array.from(doc.querySelectorAll("h1, h2, h3, h4, h5, h6")).map(
        (heading) => heading.textContent ?? "",
      ),
      30,
      80,
    );
  } catch {
    return [];
  }
}

function extractTags(text: string) {
  const tags: string[] = [];
  const regex = /(?:^|[\s（(])#([\p{L}\p{N}_\-/]{1,24})/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text))) {
    if (match[1] && !/^\d+$/.test(match[1])) tags.push(match[1]);
    if (tags.length >= 20) break;
  }
  return uniqueStrings(tags, 12, 24);
}

function extractLinks(markdown: string) {
  const targets = Array.from(
    markdown.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g),
  ).map((match) => match[1].trim());
  return uniqueStrings(targets, 20, 80);
}

function deriveKeywords(
  title: string,
  headings: string[],
  tags: string[],
) {
  const candidates = [
    ...tags,
    ...headings.filter((item) => item.length <= 18),
    ...title.split(/[\s,，。:：、|/()（）\-]+/),
  ];
  const meaningful = candidates.filter(
    (item) => item.length >= 2 && item.length <= 18,
  );
  return uniqueStrings(meaningful, 6, 18);
}

export function computeKnowledgeSignature(state = useAppStore.getState()) {
  const docs = state.documents
    .filter((doc) => !doc.isDeleted)
    .map(
      (doc) =>
        `${doc.id}:${doc.version}:${doc.updatedAt}:${doc.title}:${doc.bookId}`,
    );
  const memos = state.memos.map(
    (memo) =>
      `${memo.id}:${memo.updatedAt}:${memo.content.length}:${memo.title}:${memo.tags.join(",")}`,
  );
  const tables = state.dataTables.map(
    (table) =>
      `${table.id}:${table.updatedAt}:${table.rows.length}:${table.name}:${table.columns
        .map((column) => column.name)
        .join(",")}`,
  );
  return hashText([...docs, "#", ...memos, "#", ...tables].join("|"));
}

function makeEntryBase(
  kind: WikiEntryKind,
  targetId: string,
  title: string,
  options: {
    bookId?: string;
    bookName?: string;
    summary: string;
    keywords: string[];
    headings: string[];
    tags: string[];
    links: string[];
    wordCount: number;
    contentHash: string;
    updatedAt: number;
  },
): WikiEntry {
  return {
    id: `${kind}:${targetId}`,
    kind,
    targetId,
    title: title.trim() || "未命名内容",
    ...options,
    relatedIds: [],
    indexedAt: Date.now(),
    stale: false,
  };
}

export async function buildBaseWikiIndex(
  existingEntries: WikiEntry[] = [],
): Promise<WikiIndex> {
  const state = useAppStore.getState();
  const existingById = new Map(existingEntries.map((entry) => [entry.id, entry]));
  const entries: WikiEntry[] = [];
  const now = Date.now();
  const documents = state.documents
    .filter((doc) => !doc.isDeleted)
    .slice(0, MAX_INDEXED_DOCUMENTS);

  for (const summary of documents) {
    let detail;
    try {
      detail = await api.getDocument(summary.id);
    } catch {
      continue;
    }
    const markdown =
      detail.contentMarkdown?.trim() ||
      (detail.contentHtml ? htmlToMarkdown(detail.contentHtml) : "") ||
      detail.contentText ||
      "";
    const text =
      detail.contentText?.trim() || markdownToPlainText(markdown).trim();
    const headings = extractHeadings(markdown, detail.contentHtml ?? "");
    const tags = extractTags(`${detail.title}\n${markdown}\n${text}`);
    const links = extractLinks(markdown);
    const contentHash = hashText(`${detail.title}\n${markdown || text}`);
    const previous = existingById.get(`doc:${detail.id}`);
    const unchanged =
      previous?.contentHash === contentHash && previous.kind === "doc";
    const baseKeywords = deriveKeywords(detail.title, headings, tags);
    entries.push({
      ...makeEntryBase("doc", detail.id, detail.title, {
        bookId: detail.bookId,
        bookName: detail.bookName,
        summary:
          unchanged && previous?.summary
            ? previous.summary
            : compactText(text || markdown || detail.excerpt, 150) ||
              detail.excerpt ||
              "暂无摘要",
        keywords:
          unchanged && previous?.keywords.length
            ? previous.keywords
            : baseKeywords,
        headings,
        tags,
        links,
        wordCount: detail.wordCount || text.length,
        contentHash,
        updatedAt: detail.updatedAt,
      }),
      category: unchanged ? previous?.category : undefined,
      relatedIds: unchanged ? previous?.relatedIds ?? [] : [],
    });
  }

  for (const memo of state.memos) {
    const title = getMemoTitle(memo);
    const plain = markdownToPlainText(memo.content).trim();
    const tags = uniqueStrings([...(memo.tags ?? []), ...extractTags(memo.content)], 12, 24);
    const links = extractLinks(memo.content);
    const contentHash = hashText(`${title}\n${memo.content}`);
    const previous = existingById.get(`memo:${memo.id}`);
    const unchanged =
      previous?.contentHash === contentHash && previous.kind === "memo";
    entries.push({
      ...makeEntryBase("memo", memo.id, title, {
        summary:
          unchanged && previous?.summary
            ? previous.summary
            : compactText(plain || memo.content, 150) || "空小记",
        keywords:
          unchanged && previous?.keywords.length
            ? previous.keywords
            : uniqueStrings(tags, 6, 18),
        headings: [],
        tags,
        links,
        wordCount: plain.length,
        contentHash,
        updatedAt: memo.updatedAt,
      }),
      category: unchanged ? previous?.category : undefined,
      relatedIds: unchanged ? previous?.relatedIds ?? [] : [],
    });
  }

  for (const table of state.dataTables) {
    const columnNames = table.columns.map((column) => column.name);
    const summary =
      table.description?.trim() ||
      `包含 ${table.rows.length} 条记录，字段：${columnNames.join("、") || "无"}`;
    const contentHash = hashText(
      `${table.name}\n${table.updatedAt}\n${table.rows.length}\n${columnNames.join(",")}`,
    );
    const previous = existingById.get(`table:${table.id}`);
    const unchanged =
      previous?.contentHash === contentHash && previous.kind === "table";
    entries.push({
      ...makeEntryBase("table", table.id, table.name, {
        summary:
          unchanged && previous?.summary
            ? previous.summary
            : compactText(summary, 150),
        keywords:
          unchanged && previous?.keywords.length
            ? previous.keywords
            : uniqueStrings(columnNames, 6, 18),
        headings: [],
        tags: [],
        links: [],
        wordCount: table.rows.length,
        contentHash,
        updatedAt: table.updatedAt,
      }),
      category: unchanged ? previous?.category : undefined,
      relatedIds: unchanged ? previous?.relatedIds ?? [] : [],
    });
  }

  const byTitle = new Map<string, string>();
  const ids = new Set(entries.map((entry) => entry.id));
  for (const entry of entries) {
    byTitle.set(entry.title.trim().toLowerCase(), entry.id);
  }
  for (const entry of entries) {
    const linked = entry.links
      .map((link) => byTitle.get(link.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id) && id !== entry.id && ids.has(id!));
    entry.relatedIds = uniqueStrings(
      [...linked, ...entry.relatedIds.filter((id) => ids.has(id))],
      8,
      100,
    );
  }

  const stats: WikiIndexStats = {
    documents: entries.filter((entry) => entry.kind === "doc").length,
    memos: entries.filter((entry) => entry.kind === "memo").length,
    tables: entries.filter((entry) => entry.kind === "table").length,
  };
  const groupMap = new Map<string, string[]>();
  for (const entry of entries) {
    const group =
      entry.kind === "doc"
        ? entry.bookName || "未归档文档"
        : entry.kind === "memo"
          ? "小记"
          : "多维表格";
    const list = groupMap.get(group) ?? [];
    list.push(entry.id);
    groupMap.set(group, list);
  }
  const categories: WikiCategory[] = Array.from(groupMap.entries()).map(
    ([name, entryIds]) => ({
      name,
      summary: `${entryIds.length} 个条目`,
      entryIds,
    }),
  );
  return {
    version: 1,
    compiledBy: "local",
    generatedAt: now,
    overview: `已索引 ${stats.documents} 篇文档、${stats.memos} 条小记和 ${stats.tables} 张数据表。索引只保存摘要、关键词、标题层级与关联关系；需要细节时再按条目读取原文。`,
    categories,
    entries,
    sourceSignature: computeKnowledgeSignature(state),
    stats,
  };
}

interface LlmWikiEntryPatch {
  id?: unknown;
  summary?: unknown;
  keywords?: unknown;
  category?: unknown;
  relatedIds?: unknown;
}

interface LlmWikiResponse {
  overview?: unknown;
  categories?: unknown;
  entries?: unknown;
}

function parseJsonObject(text: string): LlmWikiResponse | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as LlmWikiResponse;
  } catch {
    return null;
  }
}

function makeCatalog(entries: WikiEntry[]) {
  return entries.map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    book: entry.bookName,
    summary: compactText(entry.summary, 120),
    headings: entry.headings.slice(0, 6),
    tags: entry.tags.slice(0, 6),
    links: entry.links.slice(0, 6),
  }));
}

function chunkCatalog(entries: WikiEntry[], maxChars = 18000) {
  const batches: Array<ReturnType<typeof makeCatalog>> = [];
  let current: ReturnType<typeof makeCatalog> = [];
  let chars = 0;
  for (const item of makeCatalog(entries)) {
    const size = JSON.stringify(item).length + 2;
    if (current.length && chars + size > maxChars) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

const WIKI_JSON_SHAPE = `{
  "overview": "150 字以内的知识库总览",
  "categories": [{ "name": "主题名", "summary": "分类说明", "entryIds": ["doc:文档id"] }],
  "entries": [{ "id": "doc:文档id", "summary": "1-2 句中文摘要，不超过 90 字", "keywords": ["关键词"], "category": "主题名", "relatedIds": ["doc:相关条目id"] }]
}`;

const WIKI_SYSTEM_PROMPT = `你是麻雀知识库的知识索引编译员。你会收到一份紧凑的知识条目目录，其中只有标题、旧摘要、标题层级、标签和链接，没有全文。
请把这些条目编译成便于其他 Agent 检索和按需读取原文的持续维护索引：
- 为每个条目写 1-2 句中文摘要，概括主题、关键结论或用途，不得编造目录之外的事实；
- 为每个条目提炼 2-6 个关键词，并归入一个简洁的主题分类；
- 根据标题、标签和链接识别相关条目；
- 写出全局总览与主题分类。
只输出一个 JSON 对象，不要 Markdown 代码围栏或额外解释。JSON 结构：${WIKI_JSON_SHAPE}`;

const WIKI_BATCH_SYSTEM_PROMPT = `你是麻雀知识库的知识索引编译员。你会收到一批知识条目的紧凑目录（只含标题、旧摘要、标题层级、标签和链接，没有全文）。
请为每个条目写 1-2 句中文摘要（不超过 90 字，不编造事实）、2-6 个关键词、一个主题分类，并依据标题/标签/链接给出相关条目 id。
只输出一个 JSON 对象，不要 Markdown 代码围栏或额外解释。JSON 结构：
{ "entries": [{ "id": "doc:文档id", "summary": "摘要", "keywords": ["关键词"], "category": "主题名", "relatedIds": ["doc:相关条目id"] }] }`;

export interface WikiCompileResult {
  index: WikiIndex;
  usedLlm: boolean;
  reason?: string;
}

export async function compileWikiIndexWithLlm(
  base: WikiIndex,
  signal?: AbortSignal,
): Promise<WikiCompileResult> {
  const settings = useAppStore.getState().settings;
  const issue = getAgentConfigurationIssue(settings);
  if (issue) return { index: base, usedLlm: false, reason: issue };
  if (!base.entries.length) return { index: base, usedLlm: false };

  const batches = chunkCatalog(base.entries);
  const patches = new Map<string, LlmWikiEntryPatch>();
  const categoriesRaw: Array<{
    name?: unknown;
    summary?: unknown;
    entryIds?: unknown;
  }> = [];
  let overview = "";
  let provider = "";
  let model = "";
  let parseFailures = 0;

  try {
    for (let index = 0; index < batches.length; index += 1) {
      const batch = batches[index];
      const single = batches.length === 1;
      const userPrompt = `目录共 ${base.entries.length} 个条目，本次提供第 ${index + 1}/${batches.length} 批。\n条目目录：\n${JSON.stringify(batch, null, 2)}`;
      const result = await generateAssistantText({
        systemPrompt: single ? WIKI_SYSTEM_PROMPT : WIKI_BATCH_SYSTEM_PROMPT,
        userPrompt,
        signal,
      });
      provider = result.provider;
      model = result.model;
      const parsed = parseJsonObject(result.text);
      if (!parsed) {
        parseFailures += 1;
        continue;
      }
      const batchIds = new Set(batch.map((item) => item.id));
      if (single && typeof parsed.overview === "string") {
        overview = parsed.overview.trim().slice(0, 600);
      }
      if (single && Array.isArray(parsed.categories)) {
        for (const raw of parsed.categories) {
          if (raw && typeof raw === "object") {
            categoriesRaw.push(raw as (typeof categoriesRaw)[number]);
          }
        }
      }
      if (Array.isArray(parsed.entries)) {
        for (const raw of parsed.entries as LlmWikiEntryPatch[]) {
          if (!raw || typeof raw !== "object") continue;
          const id = typeof raw.id === "string" ? raw.id.trim() : "";
          if (!id || !batchIds.has(id)) continue;
          patches.set(id, raw);
        }
      }
    }
  } catch (error) {
    return {
      index: base,
      usedLlm: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }

  if (!patches.size) {
    return {
      index: base,
      usedLlm: false,
      reason:
        parseFailures > 0
          ? "模型返回的索引格式无法解析，已保留本地索引"
          : "模型未返回可用的索引条目",
    };
  }

  const allIds = new Set(base.entries.map((entry) => entry.id));
  const entries = base.entries.map((entry) => {
    const patch = patches.get(entry.id);
    if (!patch) return entry;
    const summary =
      typeof patch.summary === "string" && patch.summary.trim()
        ? patch.summary.replace(/\s+/g, " ").trim().slice(0, 180)
        : entry.summary;
    const keywords = uniqueStrings(patch.keywords, 6, 18);
    const category =
      typeof patch.category === "string" && patch.category.trim()
        ? patch.category.trim().slice(0, 24)
        : entry.category;
    const related = uniqueStrings(patch.relatedIds, 8, 100).filter(
      (id) => id !== entry.id && allIds.has(id),
    );
    return {
      ...entry,
      summary,
      keywords: keywords.length ? keywords : entry.keywords,
      category,
      relatedIds: related.length ? related : entry.relatedIds,
      indexedAt: Date.now(),
    };
  });

  let categories: WikiCategory[] = [];
  for (const raw of categoriesRaw) {
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 24) : "";
    if (!name) continue;
    const entryIds = uniqueStrings(raw.entryIds, 200, 100).filter((id) =>
      allIds.has(id),
    );
    if (!entryIds.length) continue;
    categories.push({
      name,
      summary:
        typeof raw.summary === "string"
          ? raw.summary.trim().slice(0, 120)
          : `${entryIds.length} 个条目`,
      entryIds,
    });
  }
  if (!categories.length) {
    const groups = new Map<string, string[]>();
    for (const entry of entries) {
      const name = entry.category || "未分类";
      const list = groups.get(name) ?? [];
      list.push(entry.id);
      groups.set(name, list);
    }
    categories = Array.from(groups.entries()).map(([name, entryIds]) => ({
      name,
      summary: `${entryIds.length} 个条目`,
      entryIds,
    }));
  }

  const now = Date.now();
  return {
    usedLlm: true,
    index: {
      ...base,
      compiledBy: "llm",
      provider,
      model,
      generatedAt: now,
      lastLlmAt: now,
      overview: overview || base.overview,
      categories: categories.length ? categories : base.categories,
      entries,
    },
  };
}

function normalizeWikiSettings(raw: unknown): WikiSettings {
  const record =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const interval = Number(record.intervalMinutes);
  return {
    autoIndex:
      typeof record.autoIndex === "boolean"
        ? record.autoIndex
        : DEFAULT_WIKI_SETTINGS.autoIndex,
    intervalMinutes:
      Number.isFinite(interval) && interval >= 5 && interval <= 720
        ? Math.round(interval)
        : DEFAULT_WIKI_SETTINGS.intervalMinutes,
  };
}

function normalizeWikiIndex(raw: unknown): WikiIndex | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Partial<WikiIndex>;
  if (!Array.isArray(record.entries)) return null;
  const entries: WikiEntry[] = record.entries
    .filter((entry): entry is WikiEntry => Boolean(entry && entry.id))
    .map((entry) => ({
      id: String(entry.id),
      kind:
        entry.kind === "memo" || entry.kind === "table" ? entry.kind : "doc",
      targetId: String(entry.targetId ?? ""),
      title: String(entry.title ?? "未命名内容"),
      bookId: entry.bookId,
      bookName: entry.bookName,
      summary: String(entry.summary ?? ""),
      keywords: uniqueStrings(entry.keywords, 8, 24),
      headings: uniqueStrings(entry.headings, 30, 80),
      tags: uniqueStrings(entry.tags, 16, 24),
      links: uniqueStrings(entry.links, 20, 80),
      relatedIds: uniqueStrings(entry.relatedIds, 10, 100),
      category: typeof entry.category === "string" ? entry.category : undefined,
      wordCount: Number(entry.wordCount) || 0,
      contentHash: String(entry.contentHash ?? ""),
      updatedAt: Number(entry.updatedAt) || 0,
      indexedAt: Number(entry.indexedAt) || Date.now(),
      stale: Boolean(entry.stale),
    }));
  const stats: WikiIndexStats = {
    documents: entries.filter((entry) => entry.kind === "doc").length,
    memos: entries.filter((entry) => entry.kind === "memo").length,
    tables: entries.filter((entry) => entry.kind === "table").length,
  };
  const categories: WikiCategory[] = Array.isArray(record.categories)
    ? record.categories
        .filter((item): item is WikiCategory => Boolean(item && item.name))
        .map((item) => ({
          name: String(item.name),
          summary: String(item.summary ?? ""),
          entryIds: uniqueStrings(item.entryIds, 300, 100),
        }))
    : [];
  return {
    version: 1,
    compiledBy: record.compiledBy === "llm" ? "llm" : "local",
    provider: typeof record.provider === "string" ? record.provider : undefined,
    model: typeof record.model === "string" ? record.model : undefined,
    generatedAt: Number(record.generatedAt) || Date.now(),
    lastLlmAt:
      typeof record.lastLlmAt === "number" ? record.lastLlmAt : undefined,
    overview: String(record.overview ?? ""),
    categories,
    entries,
    sourceSignature: String(record.sourceSignature ?? ""),
    stats,
  };
}

interface WikiStoreState {
  index: WikiIndex | null;
  settings: WikiSettings;
  loaded: boolean;
  loading: boolean;
  compiling: boolean;
  error: string | null;
  lastCompileNote: string | null;
  load: () => Promise<void>;
  saveSettings: (patch: Partial<WikiSettings>) => Promise<void>;
  refresh: (options?: {
    useLlm?: boolean;
    signal?: AbortSignal;
  }) => Promise<WikiIndex | null>;
}

let loadPromise: Promise<void> | null = null;
let activeCompile: Promise<WikiIndex | null> | null = null;

export const useWikiStore = create<WikiStoreState>((set, get) => ({
  index: null,
  settings: DEFAULT_WIKI_SETTINGS,
  loaded: false,
  loading: false,
  compiling: false,
  error: null,
  lastCompileNote: null,

  load: async () => {
    if (get().loaded) return;
    if (loadPromise) return loadPromise;
    set({ loading: true });
    loadPromise = (async () => {
      try {
        const [rawIndex, rawSettings] = await Promise.all([
          api.getPluginData(WIKI_PLUGIN_ID, INDEX_KEY),
          api.getPluginData(WIKI_PLUGIN_ID, SETTINGS_KEY),
        ]);
        let parsedIndex: WikiIndex | null = null;
        if (rawIndex) {
          try {
            parsedIndex = normalizeWikiIndex(JSON.parse(rawIndex));
          } catch {
            parsedIndex = null;
          }
        }
        let parsedSettings = DEFAULT_WIKI_SETTINGS;
        if (rawSettings) {
          try {
            parsedSettings = normalizeWikiSettings(JSON.parse(rawSettings));
          } catch {
            parsedSettings = DEFAULT_WIKI_SETTINGS;
          }
        }
        set({
          index: parsedIndex,
          settings: parsedSettings,
          loaded: true,
          loading: false,
        });
      } catch (error) {
        set({
          loaded: true,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })().finally(() => {
      loadPromise = null;
    });
    return loadPromise;
  },

  saveSettings: async (patch) => {
    const next = normalizeWikiSettings({ ...get().settings, ...patch });
    set({ settings: next });
    try {
      await api.setPluginData(
        WIKI_PLUGIN_ID,
        SETTINGS_KEY,
        JSON.stringify(next),
      );
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  refresh: async (options) => {
    if (activeCompile) return activeCompile;
    activeCompile = (async () => {
      set({ compiling: true, error: null, lastCompileNote: null });
      try {
        await get().load();
        const existingIndex = get().index;
        const base = await buildBaseWikiIndex(existingIndex?.entries ?? []);
        if (existingIndex) {
          base.compiledBy = existingIndex.compiledBy;
          base.provider = existingIndex.provider;
          base.model = existingIndex.model;
          base.lastLlmAt = existingIndex.lastLlmAt;
        }
        let next = base;
        let note: string | null = null;
        if (options?.useLlm !== false) {
          const result = await compileWikiIndexWithLlm(base, options?.signal);
          next = result.index;
          if (!result.usedLlm && result.reason) note = result.reason;
        }
        await api.setPluginData(
          WIKI_PLUGIN_ID,
          INDEX_KEY,
          JSON.stringify(next),
        );
        set({
          index: next,
          loaded: true,
          compiling: false,
          error: null,
          lastCompileNote: note,
        });
        return next;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        set({ compiling: false, error: message });
        return get().index;
      }
    })().finally(() => {
      activeCompile = null;
    });
    return activeCompile;
  },
}));

export async function refreshWikiIndex(options?: {
  useLlm?: boolean;
  signal?: AbortSignal;
}) {
  return useWikiStore.getState().refresh(options);
}

export async function ensureFreshWikiIndex() {
  await useWikiStore.getState().load();
  const current = useWikiStore.getState().index;
  const signature = computeKnowledgeSignature();
  if (!current || current.sourceSignature !== signature) {
    return refreshWikiIndex({ useLlm: false });
  }
  return current;
}

export function searchWikiEntries(
  index: WikiIndex | null,
  query: string,
  options?: { kind?: WikiEntryKind | "all"; category?: string; limit?: number },
) {
  if (!index) return [];
  const limit = options?.limit ?? 12;
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  let pool = index.entries.filter((entry) => {
    if (options?.kind && options.kind !== "all" && entry.kind !== options.kind) {
      return false;
    }
    if (options?.category && entry.category !== options.category) {
      const category = index.categories.find(
        (item) => item.name === options.category,
      );
      if (!category?.entryIds.includes(entry.id)) return false;
    }
    return true;
  });
  if (!tokens.length) {
    return [...pool]
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .slice(0, limit)
      .map((entry) => ({ entry, score: 0 }));
  }
  const scored = pool
    .map((entry) => {
      const title = entry.title.toLowerCase();
      const keywords = entry.keywords.join(" ").toLowerCase();
      const headings = entry.headings.join(" ").toLowerCase();
      const tags = entry.tags.join(" ").toLowerCase();
      const summary = entry.summary.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (title.includes(token)) score += title === token ? 12 : 7;
        if (keywords.includes(token)) score += 5;
        if (headings.includes(token)) score += 4;
        if (tags.includes(token)) score += 4;
        if (summary.includes(token)) score += 2;
        if (
          entry.links.some((link) => link.toLowerCase().includes(token))
        ) {
          score += 2;
        }
      }
      return { entry, score };
    })
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.entry.updatedAt - left.entry.updatedAt,
    );
  pool = scored.map((item) => item.entry);
  const scoreMap = new Map(scored.map((item) => [item.entry.id, item.score]));
  return pool.slice(0, limit).map((entry) => ({
    entry,
    score: scoreMap.get(entry.id) ?? 0,
  }));
}

let stopActiveScheduler: (() => void) | null = null;

export function startWikiScheduler() {
  if (typeof window === "undefined") return () => undefined;
  if (stopActiveScheduler) return stopActiveScheduler;
  let stopped = false;
  let checking = false;
  let debounceTimer: number | undefined;

  const run = async () => {
    if (stopped || checking) return;
    const appState = useAppStore.getState();
    if (!isPluginEnabled("wiki", appState.settings.disabledPlugins)) return;
    checking = true;
    try {
      await useWikiStore.getState().load();
      const wiki = useWikiStore.getState();
      if (wiki.compiling) return;
      const current = useWikiStore.getState();
      const index = current.index;
      const signature = computeKnowledgeSignature(appState);
      const stale = !index || index.sourceSignature !== signature;
      const intervalMs =
        Math.max(5, current.settings.intervalMinutes) * 60_000;
      const llmDue =
        !index?.lastLlmAt || Date.now() - index.lastLlmAt >= intervalMs;
      const modelReady =
        !getAgentConfigurationIssue(appState.settings);
      if (!stale && !(current.settings.autoIndex && llmDue && modelReady)) {
        return;
      }
      const useLlm =
        current.settings.autoIndex && modelReady && (!index || llmDue);
      await current.refresh({ useLlm }).catch(() => undefined);
    } finally {
      checking = false;
    }
  };

  const initialTimer = window.setTimeout(() => void run(), 1600);
  const poll = window.setInterval(() => void run(), 30_000);
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (
      state.documents === previous.documents &&
      state.memos === previous.memos &&
      state.dataTables === previous.dataTables
    ) {
      return;
    }
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => void run(), 12_000);
  });

  const stop = () => {
    stopped = true;
    window.clearTimeout(initialTimer);
    window.clearInterval(poll);
    window.clearTimeout(debounceTimer);
    unsubscribe();
    if (stopActiveScheduler === stop) stopActiveScheduler = null;
  };
  stopActiveScheduler = stop;
  return stop;
}
