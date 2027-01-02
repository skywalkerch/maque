import type { ReactNode } from "react";
import { Button } from "antd";
import { DatabaseView } from "../components/DatabaseView";
import { DocumentView } from "../components/DocumentView";
import { GraphView } from "../components/GraphView";
import { KnowledgeBaseView } from "../components/KnowledgeBaseView";
import { LibraryView } from "../components/LibraryView";
import { MemoView } from "../components/MemoView";
import { useAppStore } from "../store/useAppStore";
import type { Navigation } from "../types";
import { getPluginManifest } from "./registry";
import { isPluginEnabled } from "./registry";
import { TodoView } from "./todos/TodoView";
import { WikiIndexView } from "./wiki/WikiIndexView";
import { WhiteboardView } from "./whiteboard/WhiteboardView";

export function navigationViewKey(navigation: Navigation): string {
  if (navigation.type === "doc") return "document";
  if (
    navigation.type === "home" ||
    navigation.type === "recent" ||
    navigation.type === "favorites" ||
    navigation.type === "trash"
  ) {
    return "library";
  }
  return navigation.type;
}

function PluginDisabledView({ pluginId }: { pluginId: string }) {
  const setOverlay = useAppStore((state) => state.setOverlay);
  const manifest = getPluginManifest(pluginId);
  return (
    <div className="plugin-disabled-view">
      <span>插件已关闭</span>
      <h2>{manifest?.name ?? "该功能"}当前未启用</h2>
      <p>本地数据仍然保留，可在设置 → 插件中重新开启。</p>
      <Button type="primary" onClick={() => setOverlay("settings")}>
        打开插件设置
      </Button>
    </div>
  );
}

export function resolveNavigationView(
  navigation: Navigation,
  disabledPlugins: readonly string[],
): ReactNode {
  switch (navigation.type) {
    case "doc":
      return <DocumentView />;
    case "books":
      return <KnowledgeBaseView />;
    case "memos":
      return isPluginEnabled("memos", disabledPlugins) ? (
        <MemoView />
      ) : (
        <PluginDisabledView pluginId="memos" />
      );
    case "todos":
      return isPluginEnabled("todos", disabledPlugins) ? (
        <TodoView />
      ) : (
        <PluginDisabledView pluginId="todos" />
      );
    case "databases":
      return isPluginEnabled("databases", disabledPlugins) ? (
        <DatabaseView />
      ) : (
        <PluginDisabledView pluginId="databases" />
      );
    case "graph":
      return isPluginEnabled("graph", disabledPlugins) ? (
        <GraphView />
      ) : (
        <PluginDisabledView pluginId="graph" />
      );
    case "wiki":
      return isPluginEnabled("wiki", disabledPlugins) ? (
        <WikiIndexView />
      ) : (
        <PluginDisabledView pluginId="wiki" />
      );
    case "whiteboard":
      return isPluginEnabled("whiteboard", disabledPlugins) ? (
        <WhiteboardView />
      ) : (
        <PluginDisabledView pluginId="whiteboard" />
      );
    default:
      return <LibraryView />;
  }
}
