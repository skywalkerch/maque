import type { EditorSettings } from "../types";

export type ShortcutActionId =
  | "toggleAgent"
  | "search"
  | "commandPalette"
  | "newDocument"
  | "openLocalDocument"
  | "save"
  | "toggleSidebar"
  | "openSettings"
  | "model1"
  | "model2"
  | "model3"
  | "model4"
  | "model5";

export interface ShortcutAction {
  id: ShortcutActionId;
  label: string;
  description: string;
  group: string;
  defaultBinding: string;
}

export const SHORTCUT_ACTIONS: ShortcutAction[] = [
  {
    id: "toggleAgent",
    label: "呼出 / 收起 AI 助手",
    description: "在任意页面切换麻雀助手抽屉，已打开时再次按下即收起",
    group: "AI 助手",
    defaultBinding: "Mod+Shift+A",
  },
  {
    id: "model1",
    label: "切换到模型 1",
    description: "快速选择模型列表中的第 1 个模型",
    group: "AI 助手",
    defaultBinding: "Mod+1",
  },
  {
    id: "model2",
    label: "切换到模型 2",
    description: "快速选择模型列表中的第 2 个模型",
    group: "AI 助手",
    defaultBinding: "Mod+2",
  },
  {
    id: "model3",
    label: "切换到模型 3",
    description: "快速选择模型列表中的第 3 个模型",
    group: "AI 助手",
    defaultBinding: "Mod+3",
  },
  {
    id: "model4",
    label: "切换到模型 4",
    description: "快速选择模型列表中的第 4 个模型",
    group: "AI 助手",
    defaultBinding: "Mod+4",
  },
  {
    id: "model5",
    label: "切换到模型 5",
    description: "快速选择模型列表中的第 5 个模型",
    group: "AI 助手",
    defaultBinding: "Mod+5",
  },
  {
    id: "search",
    label: "搜索内容",
    description: "打开全局搜索面板",
    group: "全局",
    defaultBinding: "Mod+K",
  },
  {
    id: "commandPalette",
    label: "光标处功能面板",
    description: "在文档编辑光标处打开快捷插入面板",
    group: "全局",
    defaultBinding: "Mod+/",
  },
  {
    id: "newDocument",
    label: "新建文档",
    description: "打开模板面板创建新文档",
    group: "文件",
    defaultBinding: "Mod+N",
  },
  {
    id: "openLocalDocument",
    label: "打开本地文档",
    description: "选择本地文档并以只读方式预览，不写入知识库",
    group: "文件",
    defaultBinding: "Mod+O",
  },
  {
    id: "save",
    label: "立即保存",
    description: "立即将当前编辑器内容写入本机数据库",
    group: "文件",
    defaultBinding: "Mod+S",
  },
  {
    id: "toggleSidebar",
    label: "收起 / 展开侧栏",
    description: "切换左侧导航栏的显示状态",
    group: "界面",
    defaultBinding: "Mod+\\",
  },
  {
    id: "openSettings",
    label: "打开设置",
    description: "打开全局设置面板",
    group: "界面",
    defaultBinding: "Mod+,",
  },
];

export const DEFAULT_SHORTCUTS = Object.fromEntries(
  SHORTCUT_ACTIONS.map((action) => [action.id, action.defaultBinding]),
) as Record<ShortcutActionId, string>;

const MODIFIER_KEYS = new Set([
  "Control",
  "Meta",
  "Alt",
  "Shift",
  "OS",
  "AltGraph",
  "CapsLock",
]);

function normalizeEventKey(key: string) {
  if (!key || MODIFIER_KEYS.has(key) || key === "Escape") return "";
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export function isMacPlatform() {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(
    `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`,
  );
}

export function bindingFromEvent(event: KeyboardEvent): string | null {
  const key = normalizeEventKey(event.key);
  if (!key) return null;
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("Mod");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
}

export function matchesBinding(event: KeyboardEvent, binding: string) {
  if (!binding) return false;
  const parts = binding.split("+");
  const key = parts.pop();
  if (!key) return false;
  const needMod = parts.includes("Mod");
  const needAlt = parts.includes("Alt");
  const needShift = parts.includes("Shift");
  if (Boolean(event.ctrlKey || event.metaKey) !== needMod) return false;
  if (Boolean(event.altKey) !== needAlt) return false;
  if (Boolean(event.shiftKey) !== needShift) return false;
  return normalizeEventKey(event.key).toUpperCase() === key.toUpperCase();
}

export function formatBinding(binding: string, compact = false) {
  if (!binding) return "";
  const parts = binding.split("+");
  const key = parts.pop() ?? "";
  const modLabel = isMacPlatform() ? "⌘" : "Ctrl";
  const labels = parts.map((part) => {
    if (part === "Mod") return modLabel;
    if (part === "Alt") return isMacPlatform() ? "⌥" : "Alt";
    if (part === "Shift") return isMacPlatform() ? "⇧" : "Shift";
    return part;
  });
  labels.push(key === "Space" ? "Space" : key);
  return labels.join(compact ? "+" : " + ");
}

export function resolveShortcuts(
  overrides?: Record<string, string> | null,
): Record<ShortcutActionId, string> {
  const result = { ...DEFAULT_SHORTCUTS };
  if (!overrides) return result;
  for (const action of SHORTCUT_ACTIONS) {
    const override = overrides[action.id];
    if (typeof override === "string") {
      result[action.id] = override.trim();
    }
  }
  return result;
}

export function parseShortcutOverrides(raw: string | undefined) {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

export function shortcutFor(settings: EditorSettings, id: ShortcutActionId) {
  return resolveShortcuts(settings.shortcuts)[id];
}
