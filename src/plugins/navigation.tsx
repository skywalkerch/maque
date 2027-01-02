import type { ComponentType } from "react";
import type { Navigation } from "../types";
import {
  Clock3,
  Database,
  Home,
  LibraryBig,
  ListTodo,
  Network,
  Star,
  StickyNote,
  Trash2,
  BookOpen,
  PencilRuler,
} from "../components/ui/icons";
import type { PluginId } from "./manifests";
import { BUILTIN_PLUGINS } from "./manifests";
import { isPluginEnabled } from "./registry";

export type NavigablePageType = Exclude<Navigation["type"], "doc">;

export interface NavigationContribution {
  type: NavigablePageType;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  pluginId: PluginId | null;
  order: number;
  primary: boolean;
}

const ICONS: Record<Navigation["type"], NavigationContribution["icon"]> = {
  home: Home,
  books: LibraryBig,
  memos: StickyNote,
  todos: ListTodo,
  databases: Database,
  graph: Network,
  wiki: BookOpen,
  whiteboard: PencilRuler,
  recent: Clock3,
  favorites: Star,
  trash: Trash2,
  doc: Home,
};

const CORE_NAVIGATIONS: NavigationContribution[] = [
  {
    type: "home",
    label: "首页",
    icon: Home,
    pluginId: null,
    order: 0,
    primary: true,
  },
  {
    type: "books",
    label: "知识库",
    icon: LibraryBig,
    pluginId: null,
    order: 10,
    primary: true,
  },
  {
    type: "recent",
    label: "最近",
    icon: Clock3,
    pluginId: null,
    order: 50,
    primary: false,
  },
  {
    type: "favorites",
    label: "收藏",
    icon: Star,
    pluginId: null,
    order: 60,
    primary: false,
  },
  {
    type: "trash",
    label: "回收站",
    icon: Trash2,
    pluginId: null,
    order: 70,
    primary: false,
  },
];

const PLUGIN_NAVIGATIONS: NavigationContribution[] = BUILTIN_PLUGINS.flatMap(
  (plugin) =>
    plugin.navigation
      ? [
          {
            type: plugin.navigation.type,
            label: plugin.navigation.label,
            icon: ICONS[plugin.navigation.type],
            pluginId: plugin.id,
            order: plugin.navigation.order,
            primary: plugin.navigation.primary,
          } satisfies NavigationContribution,
        ]
      : [],
);

export const ALL_NAVIGATIONS = [...CORE_NAVIGATIONS, ...PLUGIN_NAVIGATIONS].sort(
  (left, right) => left.order - right.order,
);

export function getNavigationItems(
  disabledPlugins: readonly string[],
): NavigationContribution[] {
  return ALL_NAVIGATIONS.filter(
    (item) =>
      !item.pluginId || isPluginEnabled(item.pluginId, disabledPlugins),
  );
}

export function navigationLabel(type: Navigation["type"]): string {
  return ALL_NAVIGATIONS.find((item) => item.type === type)?.label ?? "页面";
}
