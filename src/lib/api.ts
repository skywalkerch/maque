import { invoke } from "@tauri-apps/api/core";
import type {
  AgentSkill,
  Book,
  BootstrapPayload,
  CreateDocumentInput,
  CreateDataTableInput,
  CreateMemoInput,
  DataTable,
  DocumentDetail,
  DocumentSummary,
  DocumentVersion,
  Memo,
  MoveDocumentInput,
  OutboundMcpStatus,
  SaveDocumentInput,
  SearchResult,
  SnapshotInput,
  UpdateBookInput,
  UpdateDataTableInput,
  UpdateDownloadProgress,
  UpdateDownloadResult,
  UpdateDownloadSource,
  UpdateInfo,
  UpdateInstallResult,
  UpdateMemoInput,
} from "../types";
import { localInvoke } from "./localAdapter";
import {
  previewNextVersion,
  previewUpdateAsset,
} from "./updatePreview";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (isTauri) {
    return invoke<T>(command, args);
  }
  return localInvoke<T>(command, args);
}

function wait(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

async function simulateDownloadUpdate(
  source: UpdateDownloadSource,
  customMirror: string,
): Promise<UpdateDownloadResult> {
  const version = previewNextVersion();
  const assetName = previewUpdateAsset(version).name;
  const total = 24_800_000;
  const sourceLabel =
    source === "github"
      ? "GitHub 官方"
      : source === "custom"
        ? "自定义镜像"
        : "gh-proxy.com 镜像";
  const mirror =
    source === "custom"
      ? customMirror.trim() || "https://gh-proxy.com"
      : source === "auto"
        ? "https://gh-proxy.com/"
        : null;
  const emit = (
    phase: UpdateDownloadProgress["phase"],
    percent: number,
    downloaded: number,
    label = sourceLabel,
  ) => {
    window.dispatchEvent(
      new CustomEvent<UpdateDownloadProgress>("maque-update-progress", {
        detail: {
          assetName,
          downloaded,
          total,
          percent,
          phase,
          source: label,
          mirror,
        },
      }),
    );
  };

  emit("probing", 0, 0, "正在探测可用 GitHub 镜像");
  await wait(280);
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    await wait(110);
    const downloaded = Math.round((total * step) / steps);
    emit(
      step === steps ? "verifying" : "downloading",
      (step / steps) * 100,
      downloaded,
    );
  }
  await wait(180);
  return {
    version,
    assetName,
    fileSize: total,
    sha256: "browser-preview",
    source: sourceLabel,
    mirror,
  };
}

export const api = {
  bootstrap: () => call<BootstrapPayload>("bootstrap"),
  getDocument: (id: string) => call<DocumentDetail>("get_document", { id }),
  createDocument: (input: CreateDocumentInput) =>
    call<DocumentDetail>("create_document", { input }),
  saveDocument: (input: SaveDocumentInput) =>
    call<DocumentSummary>("save_document", { input }),
  toggleStar: (id: string) => call<boolean>("toggle_star", { id }),
  togglePin: (id: string) => call<boolean>("toggle_pin", { id }),
  trashDocument: (id: string) =>
    call<DocumentSummary[]>("trash_document", { id }),
  restoreDocument: (id: string) =>
    call<DocumentSummary[]>("restore_document", { id }),
  deleteDocumentPermanently: (id: string) =>
    call<void>("delete_document_permanently", { id }),
  duplicateDocument: (id: string) =>
    call<DocumentDetail>("duplicate_document", { id }),
  moveDocument: (input: MoveDocumentInput) =>
    call<DocumentSummary>("move_document", { input }),
  createBook: (name: string, description: string, icon: string, color: string) =>
    call<Book>("create_book", { name, description, icon, color }),
  updateBook: (input: UpdateBookInput) =>
    call<Book>("update_book", { input }),
  deleteBook: (id: string) => call<void>("delete_book", { id }),
  createMemo: (input: CreateMemoInput) =>
    call<Memo>("create_memo", { input }),
  updateMemo: (input: UpdateMemoInput) =>
    call<Memo>("update_memo", { input }),
  deleteMemo: (id: string) => call<void>("delete_memo", { id }),
  toggleMemoPin: (id: string) =>
    call<boolean>("toggle_memo_pin", { id }),
  createDataTable: (input: CreateDataTableInput = {}) =>
    call<DataTable>("create_data_table", { input }),
  updateDataTable: (input: UpdateDataTableInput) =>
    call<DataTable>("update_data_table", { input }),
  deleteDataTable: (id: string) =>
    call<void>("delete_data_table", { id }),
  searchDocuments: (query: string) =>
    call<SearchResult[]>("search_documents", { query }),
  listVersions: (documentId: string) =>
    call<DocumentVersion[]>("list_versions", { documentId }),
  snapshotDocument: (input: SnapshotInput) =>
    call<DocumentVersion>("snapshot_document", { input }),
  restoreVersion: (versionId: string) =>
    call<DocumentDetail>("restore_version", { versionId }),
  setSetting: (key: string, value: string) =>
    call<void>("set_setting", { key, value }),
  getPluginData: (pluginId: string, key: string) =>
    call<string | null>("get_plugin_data", { pluginId, key }),
  setPluginData: (pluginId: string, key: string, value: string) =>
    call<void>("set_plugin_data", { pluginId, key, value }),
  deletePluginData: (pluginId: string, key: string) =>
    call<void>("delete_plugin_data", { pluginId, key }),
  listPluginData: (pluginId: string) =>
    call<Record<string, string>>("list_plugin_data", { pluginId }),
  readTextFile: (path: string) =>
    call<string>("read_text_file", { path }),
  readBinaryFile: (path: string, maxBytes?: number) =>
    call<number[]>("read_binary_file", { path, maxBytes }),
  writeTextFile: (path: string, contents: string) =>
    call<void>("write_text_file", { path, contents }),
  scanAgentSkills: () => call<AgentSkill[]>("scan_agent_skills"),
  agentListDirectory: (path?: string) =>
    call<
      Array<{
        name: string;
        path: string;
        isDir: boolean;
        size: number;
        modifiedAt: number | null;
      }>
    >("agent_list_directory", { path: path ?? null }),
  agentReadFile: (path: string) =>
    call<{
      path: string;
      name: string;
      mime: string;
      size: number;
      encoding: "text" | "base64";
      content: string;
    }>("agent_read_file", { path }),
  agentWriteFile: (path: string, content: string) =>
    call<string>("agent_write_file", { path, content }),
  mcpStdioExchange: (input: {
    command: string;
    args: string[];
    env: Record<string, string>;
    messages: unknown[];
    timeoutMs?: number;
  }) =>
    call<unknown[]>("mcp_stdio_exchange", {
      command: input.command,
      args: input.args,
      env: input.env,
      messages: input.messages,
      timeoutMs: input.timeoutMs ?? 15000,
    }),
  outboundMcpRestart: (input: {
    enabled: boolean;
    port: number;
    token: string;
  }) =>
    call<OutboundMcpStatus>("outbound_mcp_restart", {
      enabled: input.enabled,
      port: input.port,
      token: input.token,
    }),
  outboundMcpStatus: (port?: number) =>
    call<OutboundMcpStatus>("outbound_mcp_status", {
      port: port ?? null,
    }),
  mcpBridgeRespond: (id: string, result: unknown, error?: string | null) =>
    call<void>("mcp_bridge_respond", {
      id,
      result: result ?? null,
      error: error ?? null,
    }),
  getAppVersion: () => call<string>("get_app_version"),
  checkUpdate: (input: {
    source: UpdateDownloadSource;
    customMirror: string;
  }) =>
    call<UpdateInfo>("check_update", {
      source: input.source,
      customMirror: input.customMirror.trim(),
    }),
  downloadUpdate: async (input: {
    source: UpdateDownloadSource;
    customMirror: string;
  }) => {
    if (isTauri) {
      return invoke<UpdateDownloadResult>("download_update", {
        source: input.source,
        customMirror: input.customMirror.trim(),
      });
    }
    return simulateDownloadUpdate(input.source, input.customMirror);
  },
  installUpdate: () => call<UpdateInstallResult>("install_update"),
};
