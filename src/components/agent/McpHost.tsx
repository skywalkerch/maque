import { useEffect } from "react";
import { isTauri } from "../../lib/api";
import {
  installOutboundMcpBridge,
  restartOutboundMcp,
} from "../../lib/agent/outboundMcp";
import { useAppStore } from "../../store/useAppStore";
import { usePluginEnabled } from "../../plugins/hooks";

export function McpHost() {
  const enabled = useAppStore((state) => state.settings.outboundMcpEnabled);
  const port = useAppStore((state) => state.settings.outboundMcpPort);
  const token = useAppStore((state) => state.settings.outboundMcpToken);
  const pluginEnabled = usePluginEnabled("outbound-mcp");
  const active = pluginEnabled && enabled;

  useEffect(() => {
    if (!isTauri || !pluginEnabled) return;
    let dispose: (() => void) | null = null;
    let cancelled = false;
    void installOutboundMcpBridge()
      .then((unlisten) => {
        if (cancelled) unlisten();
        else dispose = unlisten;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [pluginEnabled]);

  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setTimeout(() => {
      void restartOutboundMcp(active, port, token).catch(() => undefined);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [active, port, token]);

  return null;
}
