import {
  Agent,
  type AgentMessage,
  type AgentTool,
  type AgentToolResult,
} from "@earendil-works/pi-agent-core";
import {
  createModels,
  createProvider,
  type Model,
  type ProviderStreams,
} from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { googleGenerativeAIApi } from "@earendil-works/pi-ai/api/google-generative-ai.lazy";
import { useAppStore } from "../../store/useAppStore";
import type {
  AgentReasoningLevel,
  AgentSkill,
  EditorSettings,
  ModelProviderConfig,
  SelectedModelRef,
} from "../../types";
import { getActiveApiKey, getOrderedApiKeys, normalizeBaseUrl } from "./providers";
import { createBuiltinAgentTools } from "./tools";
import { loadAgentSkills } from "./skills";
import {
  callMcpTool,
  discoverMcpTools,
  mcpToolName,
  type McpToolDescriptor,
} from "./mcp";

export interface AgentSession {
  id: string;
  title: string;
  messages: AgentMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface LiveToolState {
  id: string;
  name: string;
  label: string;
  status: "running" | "done" | "error";
  detail?: string;
}

export interface AgentTurnCallbacks {
  onText?: (text: string, fullText: string) => void;
  onThinking?: (text: string) => void;
  onToolStart?: (tool: LiveToolState) => void;
  onToolEnd?: (tool: LiveToolState) => void;
  onAgent?: (agent: Agent) => void;
}

export interface AgentTurnResult {
  messages: AgentMessage[];
  assistantText: string;
  error: string | null;
}

export interface AgentTurnHandle {
  promise: Promise<AgentTurnResult>;
  abort: () => void;
}

const SESSIONS_KEY = "maque-agent-sessions-v1";
const ACTIVE_SESSION_KEY = "maque-agent-active-session-v1";
const MAX_SESSIONS = 60;

interface McpDiscoveryCache {
  signature: string;
  tools: McpToolDescriptor[];
  errors: Array<{ server: string; message: string }>;
  at: number;
}

let mcpCache: McpDiscoveryCache | null = null;

function newId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createAgentSession(title = "新对话"): AgentSession {
  const now = Date.now();
  return {
    id: newId("session"),
    title,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function loadAgentSessions(): AgentSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AgentSession =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as AgentSession).id === "string" &&
          Array.isArray((item as AgentSession).messages),
      )
      .map((item) => ({
        ...item,
        title: item.title || "未命名对话",
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now(),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_SESSIONS);
  } catch {
    return [];
  }
}

export function saveAgentSessions(sessions: AgentSession[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SESSIONS_KEY,
      JSON.stringify(sessions.slice(0, MAX_SESSIONS)),
    );
  } catch {
    // History is local convenience data; quota errors must not break chat.
  }
}

export function loadActiveSessionId() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveActiveSessionId(id: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (id) window.localStorage.setItem(ACTIVE_SESSION_KEY, id);
    else window.localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function deriveSessionTitle(messages: AgentMessage[]) {
  for (const message of messages) {
    if (message.role !== "user") continue;
    const text = messageText(message);
    if (!text.trim()) continue;
    return text.replace(/\s+/g, " ").trim().slice(0, 28);
  }
  return "新对话";
}

export function messageText(message: AgentMessage): string {
  if (!("content" in message)) return "";
  const content = message.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (!block || typeof block !== "object") return "";
      const record = block as unknown as Record<string, unknown>;
      if (record.type === "text" && typeof record.text === "string") {
        return record.text;
      }
      if (record.type === "thinking" && typeof record.thinking === "string") {
        return record.thinking;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

export function messageToolCalls(message: AgentMessage) {
  if (!("content" in message) || !Array.isArray(message.content)) return [];
  return message.content.filter(
    (block): block is Extract<typeof block, { type: "toolCall" }> =>
      Boolean(block) &&
      typeof block === "object" &&
      (block as { type?: string }).type === "toolCall",
  );
}

function modelSupportsReasoning(modelId: string) {
  return /(reason|think|r1|o1|o3|o4|gpt-5|claude.*(sonnet|opus)|gemini-2\.5|qwq)/i.test(
    modelId,
  );
}

function buildSystemPrompt(input: {
  skills: AgentSkill[];
  mcpTools: McpToolDescriptor[];
  mcpErrors: Array<{ server: string; message: string }>;
  settings: EditorSettings;
}) {
  const store = useAppStore.getState();
  const activeDoc = store.document;
  const docLines = store.documents
    .filter((doc) => !doc.isDeleted)
    .slice(0, 12)
    .map(
      (doc) =>
        `- ${doc.title || "无标题"}（id: ${doc.id}，知识库: ${
          doc.bookName || "未归档"
        }）`,
    )
    .join("\n");
  const skillLines =
    input.skills
      .map(
        (skill) =>
          `- ${skill.name}：${skill.description}（使用 read_skill 读取完整说明）`,
      )
      .join("\n") || "（未发现本地 Skills）";
  const mcpLines =
    input.mcpTools
      .map(
        (tool) =>
          `- ${tool.name}（${tool.serverName}）：${tool.description || tool.title}`,
      )
      .join("\n") || "（未发现外部 MCP 工具）";
  const mcpErrorText = input.mcpErrors.length
    ? `\n部分 MCP 连接失败：\n${input.mcpErrors
        .map((item) => `- ${item.server}：${item.message}`)
        .join("\n")}`
    : "";
  return `你是麻雀文档的本地智能助手，帮助用户在一个离线优先的中文知识库里完成写作、整理、绘图、公式、表格、小记和文件导入。

## 核心原则
- 你拥有内置工具，能直接读取和修改麻雀工作区。凡是用户要求写文档、改内容、排版、画图、做思维导图、加公式或图表、记录小记、导入文件，都应优先调用对应工具实际完成，不要只给出操作步骤。
- 这是一个 AI 原生知识库：优先通过知识索引定位内容，再按需读取原文。不要一次读取或粘贴整个知识库，也不要把未读取的文档当作已知事实。
- 修改前先了解当前状态；除非用户明确要求，不要覆盖或删除未提及的内容。追加内容优先用 append，指定位置用 insert，替换选区或全文仅在明确要求时使用。
- 回答使用简洁自然的中文。工具执行完成后，用一两句话说明改了什么、放在哪里；正文内容尽量通过工具写入编辑器，不要在聊天里重复粘贴整篇长文。
- 不要编造未读取的文件、文档或执行结果。工具失败时解释原因并给出可执行的下一步。

## 工具使用
- 工作区与文档：get_workspace_overview / list_books / create_book / update_book / delete_book；list_documents / read_document / create_document / edit_document / organize_document / duplicate_document / search_workspace；list_document_versions / snapshot_document / restore_document_version。
- 排版与块：insert_formula（LaTeX）、insert_mermaid、insert_table、insert_callout；Markdown 支持标题、列表、任务、引用、代码块、链接与图片。
- 绘图：create_diagram 支持 board 和 mindmap，节点与连线请明确填写，默认自动布局；优先用它替代纯文本描述图形。
- 自由画板：list_whiteboards / get_whiteboard / create_whiteboard / update_whiteboard / insert_whiteboard / delete_whiteboard。需要手绘风、可自由拖拽的独立画板或流程图时用 create_whiteboard（可传 nodes、edges 并自动布局）；insertIntoDocument=true 或 insert_whiteboard 可嵌入当前文档，用户在文档里双击即可继续编辑。
- 知识索引：get_knowledge_index 查看总览、统计与主题分类；search_knowledge_index 按关键词/类型/分类检索条目；read_indexed_entry 读取命中的文档、小记或数据表内容；list_knowledge_links 查看关联；rebuild_knowledge_index 重新编译索引。文档正文只在需要时读取，不要一次把全部文档塞入上下文。
- 小记：list_memos / create_memo / update_memo / delete_memo；标签直接写在正文里，使用 #标签 形式，系统会自动提取。
- 多维表格：list_data_tables / get_data_table / create_data_table / update_data_table / append_data_table_rows / update_data_table_row / delete_data_table_row / delete_data_table；记录字段可用字段名或字段 ID 填写。
- 导航：navigate_workspace 可切换首页、知识库、小记、多维表格、知识图谱、知识索引、自由画板或打开文档。
- 本地文件：先查看 get_agent_permissions。默认范围仅限麻雀应用数据目录下的 workspace，且默认只读；只有用户在设置中明确开启“系统目录”危险权限后才能访问系统路径，写文件还需单独开启写权限。使用 list_agent_directory / read_agent_file / import_agent_file / write_agent_file。需要导入文件时优先使用 import_agent_file，而不是假设自己看到了文件内容。
- Skills：通过 list_skills / read_skill 读取 ~/.agent 中用户提供的本地技能说明，并遵循与当前任务匹配的 Skill。
- 外部 MCP：仅用户已启用并成功发现的 MCP 工具会出现在本对话中，按工具描述调用。
- 上述内置工具与对外 MCP 服务共享同一套原子能力实现；调用时以实际工具结果为准，删除、覆盖、回滚等操作必须先获得用户明确意图。

## 当前工作区
- 当前打开的文档：${activeDoc ? `《${activeDoc.title || "无标题"}》id=${activeDoc.id}` : "无"}
- 文档总数：${store.documents.filter((doc) => !doc.isDeleted).length}
- 小记总数：${store.memos.length}
- 数据表总数：${store.dataTables.length}
- 最近文档标题（最多 12 篇，仅作概览；完整目录请先查知识索引）：
${docLines || "（暂无文档）"}

## 本地 Skills
${skillLines}

## 外部 MCP 工具
${mcpLines}${mcpErrorText}

## 文件权限现状
- 访问范围：${input.settings.agentFileScope === "system" ? "系统目录（用户已开启危险权限）" : "仅麻雀工作区（安全默认）"}
- 访问级别：${input.settings.agentFileWrite ? "读写" : "只读"}

请始终以实际工具结果为准，避免一次创建过多重复内容；任务完成后给出清晰、简短的收尾。`;
}

function resolveSelectedModel(settings: EditorSettings): {
  provider: ModelProviderConfig;
  modelId: string;
  ref: SelectedModelRef;
} {
  const providers = settings.modelProviders;
  let provider: ModelProviderConfig | undefined;
  let modelId = "";
  if (settings.selectedModel) {
    provider = providers.find(
      (item) => item.id === settings.selectedModel?.providerId,
    );
    modelId = settings.selectedModel.modelId;
  }
  if (!provider || !provider.enabled) {
    provider = providers.find((item) => item.enabled && item.models.length);
  }
  if (!provider) {
    throw new Error("尚未配置可用的大模型供应商，请先在设置 → Agent 中添加供应商和模型。");
  }
  if (!provider.models.includes(modelId)) {
    modelId = provider.models[0] ?? "";
  }
  if (!modelId) {
    throw new Error(`供应商「${provider.name}」还没有模型，请先获取或填写模型 ID。`);
  }
  return { provider, modelId, ref: { providerId: provider.id, modelId } };
}

function providerRequiresKey(provider: ModelProviderConfig) {
  if (provider.preset === "ollama") return false;
  if (provider.preset !== "custom") return true;
  return !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i.test(
    provider.baseUrl.trim(),
  );
}

export function getAgentConfigurationIssue(
  settings: EditorSettings,
): string | null {
  try {
    const { provider } = resolveSelectedModel(settings);
    const baseUrl = normalizeBaseUrl(provider.baseUrl, provider.api);
    if (!baseUrl) return `供应商「${provider.name}」缺少接口地址`;
    if (!getActiveApiKey(provider) && providerRequiresKey(provider)) {
      return `供应商「${provider.name}」尚未配置 API Key`;
    }
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function createRuntimeModel(provider: ModelProviderConfig, modelId: string) {
  const baseUrl = normalizeBaseUrl(provider.baseUrl, provider.api);
  if (!baseUrl) {
    throw new Error(`供应商「${provider.name}」缺少接口地址。`);
  }
  const reasoning = modelSupportsReasoning(modelId);
  const model = {
    id: modelId,
    name: modelId,
    api: provider.api,
    provider: provider.id,
    baseUrl,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    reasoning,
    contextWindow: 128_000,
    maxTokens: 16_384,
    type: "chat",
  } as Model<any>;
  return model;
}

function providerApi(api: ModelProviderConfig["api"]): ProviderStreams {
  if (api === "anthropic-messages") return anthropicMessagesApi();
  if (api === "google-generative-ai") return googleGenerativeAIApi();
  return openAICompletionsApi();
}

async function discoverMcp(settings: EditorSettings) {
  const enabled = settings.mcpServers.filter((server) => server.enabled);
  const signature = JSON.stringify(enabled);
  if (
    mcpCache &&
    mcpCache.signature === signature &&
    Date.now() - mcpCache.at < 45_000
  ) {
    return mcpCache;
  }
  const result = await discoverMcpTools(enabled).catch((error) => ({
    tools: [] as McpToolDescriptor[],
    errors: [
      {
        server: "MCP",
        message: error instanceof Error ? error.message : String(error),
      },
    ],
  }));
  mcpCache = {
    signature,
    tools: result.tools,
    errors: result.errors,
    at: Date.now(),
  };
  return mcpCache;
}

export function invalidateMcpCache() {
  mcpCache = null;
}

function createMcpAgentTools(
  settings: EditorSettings,
  descriptors: McpToolDescriptor[],
): AgentTool<any>[] {
  const servers = new Map(
    settings.mcpServers.map((server) => [server.id, server]),
  );
  return descriptors
    .map((descriptor) => {
      const server = servers.get(descriptor.serverId);
      if (!server) return null;
      const safeName = mcpToolName(server, descriptor.name);
      const tool: AgentTool<any> = {
        name: safeName,
        label: `${descriptor.serverName} · ${descriptor.title || descriptor.name}`,
        description: `[MCP ${descriptor.serverName}] ${descriptor.description || descriptor.title || descriptor.name}`,
        parameters: descriptor.inputSchema,
        execute: async (_callId, params, signal): Promise<AgentToolResult<any>> => {
          try {
            const result = await callMcpTool(
              server,
              descriptor.name,
              (params ?? {}) as Record<string, unknown>,
              signal,
            );
            return {
              content: [{ type: "text", text: JSON.stringify(result ?? null) }],
              details: { server: descriptor.serverName, tool: descriptor.name },
            };
          } catch (error) {
            return {
              content: [
                {
                  type: "text",
                  text: error instanceof Error ? error.message : String(error),
                },
              ],
              details: { server: descriptor.serverName, tool: descriptor.name },
              isError: true,
            };
          }
        },
      };
      return tool;
    })
    .filter((tool): tool is AgentTool<any> => Boolean(tool));
}

function extractAssistantText(message: AgentMessage) {
  if (message.role !== "assistant" || !Array.isArray(message.content)) return "";
  return message.content
    .map((block) => {
      if (!block || typeof block !== "object") return "";
      const record = block as unknown as Record<string, unknown>;
      return record.type === "text" && typeof record.text === "string"
        ? record.text
        : "";
    })
    .join("");
}

function findToolLabel(tools: AgentTool<any>[], name: string) {
  return tools.find((tool) => tool.name === name)?.label ?? name;
}

function createRuntimeModels(provider: ModelProviderConfig, modelId: string) {
  const baseUrl = normalizeBaseUrl(provider.baseUrl, provider.api);
  if (!baseUrl) {
    throw new Error(`供应商「${provider.name}」缺少接口地址。`);
  }
  const model = createRuntimeModel(provider, modelId);
  const api = providerApi(provider.api);
  const keys = getOrderedApiKeys(provider);
  const providerRuntime = createProvider({
    id: provider.id,
    name: provider.name,
    baseUrl,
    auth: {
      apiKey: {
        name: "API Key",
        resolve: async () => {
          const active = getActiveApiKey({
            ...provider,
            activeKeyId: provider.activeKeyId,
          });
          if (!active) return { auth: {} };
          const ordered = keys.length ? keys : [{ key: active }];
          return { auth: { apiKey: ordered[0]?.key ?? active } };
        },
      },
    },
    models: [model],
    api,
  });
  const models = createModels();
  models.setProvider(providerRuntime);
  return { models, model };
}

export async function generateAssistantText(input: {
  systemPrompt: string;
  userPrompt: string;
  signal?: AbortSignal;
}): Promise<{ text: string; provider: string; model: string }> {
  const settings = useAppStore.getState().settings;
  const { provider, modelId } = resolveSelectedModel(settings);
  const apiKey = getActiveApiKey(provider);
  if (!apiKey && providerRequiresKey(provider)) {
    throw new Error(`供应商「${provider.name}」尚未配置 API Key`);
  }
  const { models, model } = createRuntimeModels(provider, modelId);
  const message = await models.completeSimple(
    model,
    {
      systemPrompt: input.systemPrompt,
      messages: [
        {
          role: "user",
          content: input.userPrompt,
          timestamp: Date.now(),
        },
      ],
    },
    { signal: input.signal },
  );
  const text = extractAssistantText(message as unknown as AgentMessage);
  if (!text.trim()) {
    throw new Error(message.errorMessage || "模型没有返回可用内容");
  }
  return { text, provider: provider.name, model: modelId };
}

export function startAgentTurn(
  input: {
    messages: AgentMessage[];
    prompt: string;
  },
  callbacks: AgentTurnCallbacks = {},
): AgentTurnHandle {
  let activeAgent: Agent | null = null;
  let aborted = false;

  const promise = (async (): Promise<AgentTurnResult> => {
    const state = useAppStore.getState();
    const settings = state.settings;
    const { provider, modelId } = resolveSelectedModel(settings);
    const apiKey = getActiveApiKey(provider);
    if (!apiKey && providerRequiresKey(provider)) {
      throw new Error(
        `供应商「${provider.name}」尚未配置 API Key，请打开设置 → Agent 补充密钥后再试。`,
      );
    }
    const { models, model } = createRuntimeModels(provider, modelId);

    const skills = await loadAgentSkills();
    const mcp = await discoverMcp(settings);
    const builtinTools = createBuiltinAgentTools(skills);
    const mcpTools = createMcpAgentTools(settings, mcp.tools);
    const tools = [...builtinTools, ...mcpTools];
    const systemPrompt = buildSystemPrompt({
      skills,
      mcpTools: mcp.tools,
      mcpErrors: mcp.errors,
      settings,
    });
    const history = input.messages.filter((message) => message.role !== "system");
    const thinking = model.reasoning
      ? (settings.agentReasoning as AgentReasoningLevel)
      : "off";

    const agent = new Agent({
      initialState: {
        systemPrompt,
        model,
        tools,
        messages: history,
        thinkingLevel: thinking,
      },
      streamFn: (requestModel, context, options) =>
        models.streamSimple(requestModel, context as any, options as any),
      toolExecution: "sequential",
      beforeToolCall: async ({ toolCall }) => {
        if (!tools.some((tool) => tool.name === toolCall.name)) {
          return {
            block: true,
            reason: `工具 ${toolCall.name} 不可用，请使用当前对话中提供的工具。`,
          };
        }
        return undefined;
      },
    });
    activeAgent = agent;
    callbacks.onAgent?.(agent);
    if (aborted) agent.abort();

    let latestAssistantText = "";
    const unsubscribe = agent.subscribe((event) => {
      if (event.type === "message_update") {
        const assistantEvent = event.assistantMessageEvent;
        if (assistantEvent.type === "text_delta") {
          latestAssistantText = extractAssistantText(event.message);
          callbacks.onText?.(assistantEvent.delta, latestAssistantText);
        } else if (assistantEvent.type === "thinking_delta") {
          callbacks.onThinking?.(assistantEvent.delta);
        }
      } else if (event.type === "tool_execution_start") {
        callbacks.onToolStart?.({
          id: event.toolCallId,
          name: event.toolName,
          label: findToolLabel(tools, event.toolName),
          status: "running",
        });
      } else if (event.type === "tool_execution_end") {
        const text =
          event.result?.content
            ?.map((item: any) => (item?.type === "text" ? item.text : ""))
            .filter(Boolean)
            .join("\n") ?? "";
        callbacks.onToolEnd?.({
          id: event.toolCallId,
          name: event.toolName,
          label: findToolLabel(tools, event.toolName),
          status: event.isError ? "error" : "done",
          detail: text.slice(0, 240),
        });
      }
    });

    try {
      await agent.prompt(input.prompt);
      await agent.waitForIdle();
      const nextMessages = agent.state.messages.filter(
        (message) => message.role !== "system",
      );
      const lastAssistant = [...nextMessages]
        .reverse()
        .find((message) => message.role === "assistant");
      const assistantText =
        (lastAssistant ? extractAssistantText(lastAssistant) : "") ||
        latestAssistantText;
      return {
        messages: nextMessages,
        assistantText,
        error: agent.state.errorMessage ?? null,
      };
    } finally {
      unsubscribe();
    }
  })().catch((error): AgentTurnResult => ({
    messages: input.messages,
    assistantText: "",
    error: error instanceof Error ? error.message : String(error),
  }));

  return {
    promise,
    abort: () => {
      aborted = true;
      activeAgent?.abort();
    },
  };
}
