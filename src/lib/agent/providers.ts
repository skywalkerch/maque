import type {
  McpServerConfig,
  ModelApiKind,
  ModelProviderConfig,
  ModelProviderPreset,
  ProviderApiKey,
} from "../../types";
import { uid } from "../utils";

export interface ProviderPreset {
  id: ModelProviderPreset;
  name: string;
  description: string;
  api: ModelApiKind;
  baseUrl: string;
  keyRequired: boolean;
  exampleModels: string[];
}

export interface SelectableModel {
  key: string;
  providerId: string;
  providerName: string;
  providerPreset: ModelProviderPreset;
  modelId: string;
}

export function listSelectableModels(
  providers: ModelProviderConfig[],
): SelectableModel[] {
  return providers
    .filter((provider) => provider.enabled && provider.models.length > 0)
    .flatMap((provider) =>
      provider.models.map((modelId) => ({
        key: `${provider.id}::${modelId}`,
        providerId: provider.id,
        providerName: provider.name,
        providerPreset: provider.preset,
        modelId,
      })),
    );
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    description: "OpenAI 官方及兼容工作区接口",
    api: "openai-completions",
    baseUrl: "https://api.openai.com/v1",
    keyRequired: true,
    exampleModels: ["gpt-4o-mini", "gpt-4.1-mini"],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    description: "Claude 系列模型原生 Messages 接口",
    api: "anthropic-messages",
    baseUrl: "https://api.anthropic.com",
    keyRequired: true,
    exampleModels: ["claude-sonnet-4-5", "claude-haiku-4-5"],
  },
  {
    id: "google",
    name: "Google Gemini",
    description: "Gemini 原生生成接口",
    api: "google-generative-ai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyRequired: true,
    exampleModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "通过统一接口访问多家模型",
    api: "openai-completions",
    baseUrl: "https://openrouter.ai/api/v1",
    keyRequired: true,
    exampleModels: ["openai/gpt-4o-mini", "anthropic/claude-sonnet-4"],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    description: "DeepSeek 开放平台",
    api: "openai-completions",
    baseUrl: "https://api.deepseek.com/v1",
    keyRequired: true,
    exampleModels: ["deepseek-chat", "deepseek-reasoner"],
  },
  {
    id: "siliconflow",
    name: "硅基流动",
    description: "OpenAI 兼容模型中转服务",
    api: "openai-completions",
    baseUrl: "https://api.siliconflow.cn/v1",
    keyRequired: true,
    exampleModels: ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen2.5-72B-Instruct"],
  },
  {
    id: "ollama",
    name: "Ollama 本地模型",
    description: "连接本机 Ollama 或其他本地兼容服务",
    api: "openai-completions",
    baseUrl: "http://127.0.0.1:11434/v1",
    keyRequired: false,
    exampleModels: ["qwen2.5:7b", "llama3.1:8b"],
  },
  {
    id: "custom",
    name: "自定义供应商",
    description: "自行填写接口协议、地址与模型",
    api: "openai-completions",
    baseUrl: "",
    keyRequired: false,
    exampleModels: [],
  },
];

const PRESET_IDS = new Set<ModelProviderPreset>(
  PROVIDER_PRESETS.map((preset) => preset.id),
);
const API_KINDS = new Set<ModelApiKind>([
  "openai-completions",
  "anthropic-messages",
  "google-generative-ai",
]);

export function getProviderPreset(preset: ModelProviderPreset) {
  return (
    PROVIDER_PRESETS.find((item) => item.id === preset) ?? PROVIDER_PRESETS[0]
  );
}

export function createProviderConfig(
  presetId: ModelProviderPreset,
  name?: string,
): ModelProviderConfig {
  const preset = getProviderPreset(presetId);
  return {
    id: `provider-${uid()}`,
    name: name?.trim() || preset.name,
    preset: preset.id,
    api: preset.api,
    baseUrl: preset.baseUrl,
    enabled: true,
    apiKeys: [],
    activeKeyId: null,
    models: [...preset.exampleModels],
    fetchedAt: null,
  };
}

export function createProviderFromLegacy(input: {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}): ModelProviderConfig {
  const baseUrl = normalizeBaseUrl(
    input.baseUrl?.trim() || "https://api.openai.com/v1",
    "openai-completions",
  );
  const model = input.model?.trim() || "";
  const key = input.apiKey?.trim() || "";
  const keyEntry: ProviderApiKey | null = key
    ? { id: `key-${uid()}`, label: "默认密钥", key }
    : null;
  return {
    id: "provider-openai-compatible",
    name: "OpenAI 兼容接口",
    preset: "custom",
    api: "openai-completions",
    baseUrl,
    enabled: true,
    apiKeys: keyEntry ? [keyEntry] : [],
    activeKeyId: keyEntry?.id ?? null,
    models: model ? [model] : [],
    fetchedAt: null,
  };
}

function normalizeApiKey(value: unknown, index: number): ProviderApiKey | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const key = typeof record.key === "string" ? record.key.trim() : "";
  if (!key) return null;
  return {
    id:
      typeof record.id === "string" && record.id
        ? record.id
        : `key-${uid()}-${index}`,
    label:
      typeof record.label === "string" && record.label.trim()
        ? record.label.trim()
        : `密钥 ${index + 1}`,
    key,
  };
}

export function normalizeProviderConfig(
  value: unknown,
  fallback?: ModelProviderConfig,
): ModelProviderConfig | null {
  if (!value || typeof value !== "object") return fallback ?? null;
  const raw = value as Record<string, unknown>;
  const preset: ModelProviderPreset =
    typeof raw.preset === "string" &&
    PRESET_IDS.has(raw.preset as ModelProviderPreset)
      ? (raw.preset as ModelProviderPreset)
      : "custom";
  const presetMeta = getProviderPreset(preset);
  const api: ModelApiKind =
    typeof raw.api === "string" && API_KINDS.has(raw.api as ModelApiKind)
      ? (raw.api as ModelApiKind)
      : presetMeta.api;
  const apiKeys = Array.isArray(raw.apiKeys)
    ? raw.apiKeys
        .map((item, index) => normalizeApiKey(item, index))
        .filter((item): item is ProviderApiKey => Boolean(item))
    : [];
  const requestedActive =
    typeof raw.activeKeyId === "string" ? raw.activeKeyId : null;
  const activeKeyId = apiKeys.some((item) => item.id === requestedActive)
    ? requestedActive
    : apiKeys[0]?.id ?? null;
  const models = Array.isArray(raw.models)
    ? Array.from(
        new Set(
          raw.models
            .map((item) => String(item ?? "").trim())
            .filter(Boolean),
        ),
      )
    : [];
  const baseUrlRaw =
    typeof raw.baseUrl === "string" ? raw.baseUrl.trim() : presetMeta.baseUrl;
  return {
    id:
      typeof raw.id === "string" && raw.id
        ? raw.id
        : fallback?.id ?? `provider-${uid()}`,
    name:
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim()
        : fallback?.name ?? presetMeta.name,
    preset,
    api,
    baseUrl: normalizeBaseUrl(baseUrlRaw, api),
    enabled:
      typeof raw.enabled === "boolean" ? raw.enabled : fallback?.enabled ?? true,
    apiKeys,
    activeKeyId,
    models,
    fetchedAt:
      typeof raw.fetchedAt === "number" && Number.isFinite(raw.fetchedAt)
        ? raw.fetchedAt
        : null,
  };
}

export function parseModelProviders(
  raw: unknown,
  legacy?: {
    baseUrl?: string;
    model?: string;
    apiKey?: string;
  },
): ModelProviderConfig[] {
  let list: ModelProviderConfig[] = [];
  if (Array.isArray(raw)) {
    list = raw
      .map((item) => normalizeProviderConfig(item))
      .filter((item): item is ModelProviderConfig => Boolean(item));
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        list = parsed
          .map((item) => normalizeProviderConfig(item))
          .filter((item): item is ModelProviderConfig => Boolean(item));
      }
    } catch {
      list = [];
    }
  }
  if (list.length) return list;
  return [createProviderFromLegacy(legacy ?? {})];
}

export function normalizeMcpServer(value: unknown): McpServerConfig | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const name =
    typeof raw.name === "string" && raw.name.trim()
      ? raw.name.trim()
      : "MCP 服务";
  const parseRecord = (input: unknown) => {
    if (!input || typeof input !== "object" || Array.isArray(input)) return {};
    return Object.fromEntries(
      Object.entries(input as Record<string, unknown>)
        .map(([key, item]) => [key.trim(), String(item ?? "").trim()])
        .filter(([key, item]) => Boolean(key) && Boolean(item)),
    );
  };
  return {
    id:
      typeof raw.id === "string" && raw.id ? raw.id : `mcp-${uid()}`,
    name,
    transport: raw.transport === "stdio" ? "stdio" : "http",
    url: typeof raw.url === "string" ? raw.url.trim() : "",
    command: typeof raw.command === "string" ? raw.command.trim() : "",
    args: Array.isArray(raw.args)
      ? raw.args.map((item) => String(item ?? "").trim()).filter(Boolean)
      : typeof raw.args === "string"
        ? raw.args
            .split(/\s+/)
            .map((item) => item.trim())
            .filter(Boolean)
        : [],
    headers: parseRecord(raw.headers),
    env: parseRecord(raw.env),
    enabled: raw.enabled !== false,
  };
}

export function parseMcpServers(raw: unknown): McpServerConfig[] {
  if (Array.isArray(raw)) {
    return raw
      .map(normalizeMcpServer)
      .filter((item): item is McpServerConfig => Boolean(item));
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .map(normalizeMcpServer)
          .filter((item): item is McpServerConfig => Boolean(item));
      }
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeBaseUrl(url: string, api: ModelApiKind) {
  let value = url.trim().replace(/\/+$/, "");
  if (!value) return "";
  if (api === "openai-completions") {
    value = value
      .replace(/\/chat\/completions$/i, "")
      .replace(/\/models$/i, "");
    if (
      /^https?:\/\/api\.(openai|deepseek)\.com$/i.test(value) ||
      /^https?:\/\/api\.siliconflow\.cn$/i.test(value)
    ) {
      value = `${value}/v1`;
    }
  } else if (api === "anthropic-messages") {
    value = value
      .replace(/\/v1\/messages$/i, "")
      .replace(/\/v1$/i, "")
      .replace(/\/models$/i, "");
  } else {
    value = value.replace(/\/models$/i, "");
    if (
      /^https?:\/\/generativelanguage\.googleapis\.com$/i.test(value)
    ) {
      value = `${value}/v1beta`;
    }
  }
  return value;
}

export function getActiveApiKey(provider: ModelProviderConfig) {
  if (!provider.apiKeys.length) return "";
  return (
    provider.apiKeys.find((item) => item.id === provider.activeKeyId)?.key ??
    provider.apiKeys[0]?.key ??
    ""
  );
}

export function getOrderedApiKeys(provider: ModelProviderConfig) {
  const active = provider.apiKeys.find(
    (item) => item.id === provider.activeKeyId,
  );
  return [
    ...(active ? [active] : []),
    ...provider.apiKeys.filter((item) => item.id !== active?.id),
  ].filter((item) => item.key.trim());
}

function modelsEndpoint(provider: ModelProviderConfig, apiKey: string) {
  const base = normalizeBaseUrl(provider.baseUrl, provider.api);
  if (provider.api === "anthropic-messages") {
    return `${base}/v1/models?limit=1000`;
  }
  if (provider.api === "google-generative-ai") {
    const separator = base.includes("?") ? "&" : "?";
    return `${base}/models${separator}key=${encodeURIComponent(apiKey)}&pageSize=1000`;
  }
  return `${base}/models`;
}

export async function fetchProviderModels(
  provider: ModelProviderConfig,
  signal?: AbortSignal,
): Promise<string[]> {
  const key = getActiveApiKey(provider);
  const localEndpoint =
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i.test(
      provider.baseUrl.trim(),
    );
  if (!key && provider.preset !== "ollama" && !localEndpoint) {
    throw new Error("请先为该供应商添加 API Key");
  }
  const url = modelsEndpoint(provider, key);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (provider.api === "anthropic-messages") {
    if (key) headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
  } else if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  const response = await fetch(url, { method: "GET", headers, signal });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `获取模型失败（HTTP ${response.status}）${detail ? `：${detail.slice(0, 160)}` : ""}`,
    );
  }
  const payload = (await response.json()) as Record<string, unknown>;
  const candidates: unknown[] = [];
  if (Array.isArray(payload.data)) candidates.push(...payload.data);
  if (Array.isArray(payload.models)) candidates.push(...payload.models);
  if (Array.isArray(payload)) candidates.push(...payload);
  const models = candidates
    .map((item) => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") return "";
      const record = item as Record<string, unknown>;
      const idValue =
        record.id ??
        record.model ??
        record.name ??
        record.modelId ??
        "";
      return String(idValue).replace(/^models\//, "").trim();
    })
    .filter(Boolean);
  const sorted = Array.from(new Set(models)).sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  if (!sorted.length) {
    throw new Error("接口返回成功，但没有发现可用模型 ID");
  }
  return sorted;
}

