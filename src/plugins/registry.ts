import type { Navigation } from "../types";
import {
  BUILTIN_PLUGINS,
  type PluginId,
  type PluginManifest,
} from "./manifests";

const PLUGIN_MAP = new Map<string, PluginManifest>(
  BUILTIN_PLUGINS.map((plugin) => [plugin.id, plugin]),
);

export const ALL_PLUGIN_IDS = BUILTIN_PLUGINS.map((plugin) => plugin.id);

export function isPluginId(value: unknown): value is PluginId {
  return typeof value === "string" && PLUGIN_MAP.has(value);
}

export function getPluginManifest(id: string): PluginManifest | null {
  return PLUGIN_MAP.get(id) ?? null;
}

export function normalizeDisabledPlugins(value: unknown): PluginId[] {
  let raw: unknown = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      raw = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<PluginId>();
  for (const entry of raw) {
    if (!isPluginId(entry)) continue;
    const manifest = PLUGIN_MAP.get(entry);
    if (!manifest || manifest.core) continue;
    seen.add(entry);
  }
  return Array.from(seen);
}

export function isPluginEnabled(
  id: PluginId,
  disabledPlugins: readonly string[],
): boolean {
  const manifest = PLUGIN_MAP.get(id);
  if (!manifest) return false;
  if (manifest.core) return true;
  return !disabledPlugins.includes(id);
}

export function getEnabledPlugins(
  disabledPlugins: readonly string[],
): PluginManifest[] {
  return BUILTIN_PLUGINS.filter((plugin) =>
    isPluginEnabled(plugin.id, disabledPlugins),
  );
}

export function togglePluginInList(
  disabledPlugins: readonly string[],
  id: PluginId,
  enabled: boolean,
): PluginId[] {
  const manifest = PLUGIN_MAP.get(id);
  if (!manifest || manifest.core) return [...disabledPlugins].filter(isPluginId);
  const next = new Set(disabledPlugins.filter(isPluginId));
  if (enabled) next.delete(id);
  else next.add(id);
  return Array.from(next);
}

export function pluginForNavigation(
  navigation: Navigation,
): PluginId | null {
  if (navigation.type === "memos") return "memos";
  if (navigation.type === "todos") return "todos";
  if (navigation.type === "databases") return "databases";
  if (navigation.type === "graph") return "graph";
  if (navigation.type === "wiki") return "wiki";
  if (navigation.type === "whiteboard") return "whiteboard";
  return null;
}

export function isNavigationAllowed(
  navigation: Navigation,
  disabledPlugins: readonly string[],
): boolean {
  const pluginId = pluginForNavigation(navigation);
  return !pluginId || isPluginEnabled(pluginId, disabledPlugins);
}

export function pluginForAgentCapability(name: string): PluginId | null {
  if (name === "list_memos" || name.endsWith("_memo")) return "memos";
  if (name.includes("data_table")) return "databases";
  if (name.includes("todo")) return "todos";
  if (name.includes("sticker")) return "stickers";
  if (name.includes("whiteboard")) return "whiteboard";
  if (
    name.includes("knowledge_index") ||
    name === "read_indexed_entry" ||
    name === "list_knowledge_links"
  ) {
    return "wiki";
  }
  if (
    name === "get_agent_permissions" ||
    name === "list_skills" ||
    name === "read_skill" ||
    name.startsWith("list_agent_") ||
    name.startsWith("read_agent_") ||
    name.startsWith("write_agent_") ||
    name.startsWith("import_agent_")
  ) {
    return "agent";
  }
  return null;
}

export function isCapabilityAvailable(
  name: string,
  disabledPlugins: readonly string[],
): boolean {
  const pluginId = pluginForAgentCapability(name);
  if (!pluginId) return true;
  return isPluginEnabled(pluginId, disabledPlugins);
}

export function pluginSettingsTab(id: PluginId): "ai" | "mcp" | null {
  return PLUGIN_MAP.get(id)?.settingsTab ?? null;
}
