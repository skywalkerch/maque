import { api } from "../api";
import type { McpServerConfig } from "../../types";
import { uid } from "../utils";

export interface McpToolDescriptor {
  serverId: string;
  serverName: string;
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface JsonRpcError {
  code?: number;
  message?: string;
  data?: unknown;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
}

interface HttpSession {
  initialized: boolean;
  sessionId: string | null;
  nextId: number;
}

const httpSessions = new Map<string, HttpSession>();
const PROTOCOL_VERSION = "2025-06-18";

function rpcError(response: JsonRpcResponse): Error | null {
  if (!response.error) return null;
  return new Error(
    response.error.message ||
      `MCP 请求失败${response.error.code ? `（${response.error.code}）` : ""}`,
  );
}

function parseBody(text: string, contentType: string): JsonRpcResponse[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (
    contentType.includes("text/event-stream") ||
    trimmed.startsWith("event:") ||
    trimmed.startsWith("data:")
  ) {
    const results: JsonRpcResponse[] = [];
    trimmed.split(/\r?\n/).forEach((line) => {
      const value = line.trim();
      if (!value.startsWith("data:")) return;
      const payload = value.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      try {
        results.push(JSON.parse(payload) as JsonRpcResponse);
      } catch {
        // Ignore keep-alive or malformed SSE frames from third-party servers.
      }
    });
    return results;
  }
  try {
    const parsed = JSON.parse(trimmed) as
      | JsonRpcResponse
      | JsonRpcResponse[];
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

async function postHttp(
  server: McpServerConfig,
  body: unknown,
  options: { sessionId?: string | null; notification?: boolean; signal?: AbortSignal } = {},
) {
  if (!server.url.trim()) throw new Error(`MCP 服务「${server.name}」缺少地址`);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    ...server.headers,
  };
  if (options.sessionId) headers["Mcp-Session-Id"] = options.sessionId;
  if (!options.notification) headers["MCP-Protocol-Version"] = PROTOCOL_VERSION;
  const response = await fetch(server.url.trim(), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `MCP 服务返回 HTTP ${response.status}${detail ? `：${detail.slice(0, 160)}` : ""}`,
    );
  }
  const text = await response.text();
  const messages = parseBody(text, response.headers.get("content-type") || "");
  return {
    sessionId: response.headers.get("mcp-session-id"),
    messages,
  };
}

async function ensureHttpSession(
  server: McpServerConfig,
  force = false,
  signal?: AbortSignal,
) {
  let session = httpSessions.get(server.id);
  if (force) {
    session = undefined;
    httpSessions.delete(server.id);
  }
  if (session?.initialized) return session;
  const initialize = await postHttp(
    server,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "maque",
          version:
            typeof __MAQUE_VERSION__ === "string" ? __MAQUE_VERSION__ : "0.0.0",
        },
      },
    },
    { signal },
  );
  const response = initialize.messages.find((item) => item.id === 1) ??
    initialize.messages[0];
  if (!response) {
    throw new Error("MCP 服务没有返回 initialize 响应");
  }
  const error = rpcError(response);
  if (error) throw error;
  const sessionId = initialize.sessionId || response.result && typeof response.result === "object"
    ? initialize.sessionId
    : null;
  await postHttp(
    server,
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { sessionId, notification: true, signal },
  ).catch(() => undefined);
  session = {
    initialized: true,
    sessionId,
    nextId: 2,
  };
  httpSessions.set(server.id, session);
  return session;
}

async function httpRpc(
  server: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const session = await ensureHttpSession(server, attempt > 0, signal);
    const id = session.nextId;
    session.nextId += 1;
    let payload: Awaited<ReturnType<typeof postHttp>>;
    try {
      payload = await postHttp(
        server,
        { jsonrpc: "2.0", id, method, params },
        { sessionId: session.sessionId, signal },
      );
    } catch (error) {
      if (attempt === 0) {
        httpSessions.delete(server.id);
        continue;
      }
      throw error;
    }
    if (payload.sessionId && payload.sessionId !== session.sessionId) {
      session.sessionId = payload.sessionId;
    }
    const response = payload.messages.find((item) => item.id === id) ??
      payload.messages.find((item) => item.id !== undefined);
    if (!response) {
      if (attempt === 0) {
        httpSessions.delete(server.id);
        continue;
      }
      throw new Error(`MCP 方法 ${method} 没有返回响应`);
    }
    const error = rpcError(response);
    if (error) throw error;
    return response.result;
  }
  throw new Error(`MCP 方法 ${method} 调用失败`);
}

async function stdioRpc(
  server: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  const messages = [
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "maque",
          version:
            typeof __MAQUE_VERSION__ === "string" ? __MAQUE_VERSION__ : "0.0.0",
        },
      },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method, params },
  ];
  const responses = (await api.mcpStdioExchange({
    command: server.command,
    args: server.args,
    env: server.env,
    messages,
    timeoutMs: 20000,
  })) as JsonRpcResponse[];
  const initializeResponse = responses.find((item) => item.id === 1);
  if (initializeResponse) {
    const error = rpcError(initializeResponse);
    if (error) throw error;
  }
  const response = responses.find((item) => item.id === 2);
  if (!response) {
    const failed = responses.find((item) => item.error);
    if (failed?.error) throw rpcError(failed) as Error;
    throw new Error(`MCP 方法 ${method} 没有返回响应`);
  }
  const error = rpcError(response);
  if (error) throw error;
  return response.result;
}

async function rpc(
  server: McpServerConfig,
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal,
) {
  if (server.transport === "stdio") {
    return stdioRpc(server, method, params);
  }
  return httpRpc(server, method, params, signal);
}

export async function listMcpTools(
  server: McpServerConfig,
  signal?: AbortSignal,
): Promise<McpToolDescriptor[]> {
  if (server.transport === "http" && !/^https?:\/\//i.test(server.url.trim())) {
    throw new Error("MCP HTTP 地址必须以 http:// 或 https:// 开头");
  }
  if (server.transport === "stdio" && !server.command.trim()) {
    throw new Error("MCP 本地命令不能为空");
  }
  const result = (await rpc(server, "tools/list", {}, signal)) as {
    tools?: Array<Record<string, unknown>>;
  };
  const tools = Array.isArray(result?.tools) ? result.tools : [];
  return tools
    .map((tool) => {
      const name = String(tool.name ?? "").trim();
      if (!name) return null;
      const schema =
        tool.inputSchema && typeof tool.inputSchema === "object"
          ? (tool.inputSchema as Record<string, unknown>)
          : { type: "object", properties: {} };
      return {
        serverId: server.id,
        serverName: server.name,
        name,
        title: String(tool.title ?? tool.name ?? name),
        description: String(tool.description ?? ""),
        inputSchema: schema,
      } satisfies McpToolDescriptor;
    })
    .filter((tool): tool is McpToolDescriptor => Boolean(tool));
}

export async function callMcpTool(
  server: McpServerConfig,
  toolName: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
) {
  return rpc(
    server,
    "tools/call",
    { name: toolName, arguments: args },
    signal,
  );
}

export async function discoverMcpTools(
  servers: McpServerConfig[],
  signal?: AbortSignal,
) {
  const enabled = servers.filter((server) => server.enabled);
  const tools: McpToolDescriptor[] = [];
  const errors: Array<{ server: string; message: string }> = [];
  for (const server of enabled) {
    if (tools.length >= 80) break;
    try {
      const items = await listMcpTools(server, signal);
      tools.push(...items.slice(0, Math.max(0, 80 - tools.length)));
    } catch (error) {
      errors.push({
        server: server.name,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { tools, errors };
}

export function mcpToolName(server: McpServerConfig, toolName: string) {
  const safeServer = server.id.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 18);
  const safeTool = toolName.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 38);
  return `mcp__${safeServer}__${safeTool || uid().slice(0, 6)}`;
}
