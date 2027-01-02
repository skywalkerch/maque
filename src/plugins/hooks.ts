import { useAppStore } from "../store/useAppStore";
import type { PluginId } from "./manifests";
import { isPluginEnabled } from "./registry";

export function useDisabledPlugins(): readonly string[] {
  return useAppStore((state) => state.settings.disabledPlugins);
}

export function usePluginEnabled(id: PluginId): boolean {
  return useAppStore((state) =>
    isPluginEnabled(id, state.settings.disabledPlugins),
  );
}
