import { api, isTauri } from "../api";
import { loadAgentSkills } from "./skills";
import {
  invokeBuiltinCapability,
  listBuiltinCapabilities,
} from "./tools";

export const OUTBOUND_MCP_BRIDGE_EVENT = "maque-mcp-bridge-request";
export const OUTBOUND_MCP_STATUS_EVENT = "maque-outbound-mcp-status";

interface BridgeRequest {
  id: string;
  method: string;
  params: Record<string, unknown> | null;
}

async function handleBridgeRequest(
  request: BridgeRequest,
  version: string,
): Promise<unknown> {
  const params = request.params ?? {};
  if (request.method === "initialize") {
    const requestedVersion =
      typeof params.protocolVersion === "string"
        ? params.protocolVersion
        : "2025-06-18";
    return {
      protocolVersion: requestedVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "maque", title: "麻雀文档", version },
    };
  }
  if (request.method === "ping") return {};
  if (request.method === "tools/list") {
    const skills = await loadAgentSkills();
    const capabilities = listBuiltinCapabilities(skills);
    return {
      tools: capabilities.map((capability) => ({
        name: capability.name,
        title: capability.label,
        description: capability.description,
        inputSchema: capability.inputSchema,
      })),
    };
  }
  if (request.method === "resources/list") return { resources: [] };
  if (request.method === "prompts/list") return { prompts: [] };
  if (request.method === "tools/call") {
    const name = String(params.name ?? "").trim();
    const args =
      params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
    const skills = await loadAgentSkills();
    const result = await invokeBuiltinCapability(name, args, {
      skills,
      timeoutMs: 80_000,
    });
    return {
      content: result.content,
      ...(result.isError ? { isError: true } : {}),
    };
  }
  throw new Error(`MCP 方法不受支持：${request.method}`);
}

export async function installOutboundMcpBridge() {
  if (!isTauri) return () => undefined;
  let appVersion =
    typeof __MAQUE_VERSION__ === "string" ? __MAQUE_VERSION__ : "0.0.0";
  try {
    appVersion = await api.getAppVersion();
  } catch {
    // Version is informational for MCP serverInfo.
  }
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<BridgeRequest>(
    OUTBOUND_MCP_BRIDGE_EVENT,
    (event) => {
      const request = event.payload;
      void handleBridgeRequest(request, appVersion)
        .then((result) =>
          api.mcpBridgeRespond(
            request.id,
            JSON.parse(JSON.stringify(result)),
            null,
          ),
        )
        .catch((error) =>
          api.mcpBridgeRespond(
            request.id,
            null,
            error instanceof Error ? error.message : String(error),
          ),
        );
    },
  );
  return unlisten;
}

export async function restartOutboundMcp(
  enabled: boolean,
  port: number,
  token: string,
) {
  const status = await api.outboundMcpRestart({ enabled, port, token });
  window.dispatchEvent(
    new CustomEvent(OUTBOUND_MCP_STATUS_EVENT, { detail: status }),
  );
  return status;
}
