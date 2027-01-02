import { api } from "../../lib/api";
import { uid } from "../../lib/utils";
import type { TodoItem, TodoPriority } from "../../types";

export interface TodoSnapshot {
  items: TodoItem[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

const PLUGIN_ID = "todos";
const STORAGE_KEY = "items";
const listeners = new Set<() => void>();
let snapshot: TodoSnapshot = {
  items: [],
  loaded: false,
  loading: false,
  error: null,
};
let loadPromise: Promise<TodoItem[]> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function emit() {
  listeners.forEach((listener) => listener());
}

function setSnapshot(next: TodoSnapshot) {
  snapshot = next;
  emit();
}

function normalizePriority(value: unknown): TodoPriority {
  return value === "low" || value === "medium" || value === "high"
    ? value
    : "none";
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value) {
    const tag = String(raw ?? "").trim().replace(/^#+/, "");
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag.slice(0, 24));
    if (tags.length >= 12) break;
  }
  return tags;
}

function normalizeTodo(raw: unknown): TodoItem | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Partial<TodoItem>;
  const title = String(record.title ?? "").trim().slice(0, 500);
  if (!title) return null;
  const now = Date.now();
  const done = Boolean(record.done);
  return {
    id: String(record.id ?? "").trim() || uid(),
    title,
    done,
    priority: normalizePriority(record.priority),
    dueDate:
      typeof record.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.dueDate)
        ? record.dueDate
        : "",
    tags: normalizeTags(record.tags),
    createdAt: Number(record.createdAt) || now,
    updatedAt: Number(record.updatedAt) || now,
    completedAt:
      done && typeof record.completedAt === "number"
        ? record.completedAt
        : null,
  };
}

function normalizeTodos(value: unknown): TodoItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: TodoItem[] = [];
  for (const raw of value) {
    const item = normalizeTodo(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return items;
}

export function getTodoSnapshot() {
  return snapshot;
}

export function subscribeTodos(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadTodos(force = false): Promise<TodoItem[]> {
  if (snapshot.loaded && !force) return snapshot.items;
  if (loadPromise) return loadPromise;
  setSnapshot({ ...snapshot, loading: true, error: null });
  loadPromise = api
    .getPluginData(PLUGIN_ID, STORAGE_KEY)
    .then((raw) => {
      let parsed: unknown = [];
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = [];
        }
      }
      const items = normalizeTodos(parsed);
      setSnapshot({ items, loaded: true, loading: false, error: null });
      return items;
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      setSnapshot({ ...snapshot, loading: false, error: message });
      return snapshot.items;
    })
    .finally(() => {
      loadPromise = null;
    });
  return loadPromise;
}

function persistTodos(items: TodoItem[]) {
  const serialized = JSON.stringify(items);
  writeChain = writeChain
    .catch(() => undefined)
    .then(() => api.setPluginData(PLUGIN_ID, STORAGE_KEY, serialized))
    .catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      setSnapshot({ ...snapshot, error: message });
      throw error;
    });
  return writeChain;
}

async function commitTodos(
  updater: (items: TodoItem[]) => TodoItem[],
): Promise<TodoItem[]> {
  await loadTodos();
  const next = normalizeTodos(updater(snapshot.items));
  setSnapshot({ items: next, loaded: true, loading: false, error: null });
  await persistTodos(next);
  return next;
}

export async function createTodo(input: {
  title: string;
  priority?: TodoPriority;
  dueDate?: string;
  tags?: string[];
}): Promise<TodoItem> {
  const now = Date.now();
  const item = normalizeTodo({
    id: uid(),
    title: input.title,
    done: false,
    priority: input.priority ?? "none",
    dueDate: input.dueDate ?? "",
    tags: input.tags ?? [],
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  });
  if (!item) throw new Error("待办内容不能为空");
  await commitTodos((items) => [item, ...items]);
  return item;
}

export async function updateTodo(
  id: string,
  patch: Partial<
    Pick<
      TodoItem,
      "title" | "done" | "priority" | "dueDate" | "tags"
    >
  >,
): Promise<TodoItem | null> {
  let updated: TodoItem | null = null;
  await commitTodos((items) =>
    items.map((item) => {
      if (item.id !== id) return item;
      const now = Date.now();
      const done = patch.done ?? item.done;
      const next = normalizeTodo({
        ...item,
        ...patch,
        done,
        updatedAt: now,
        completedAt:
          patch.done === undefined
            ? item.completedAt
            : done
              ? item.completedAt ?? now
              : null,
      });
      if (next) updated = next;
      return next ?? item;
    }),
  );
  return updated;
}

export async function deleteTodo(id: string): Promise<void> {
  await commitTodos((items) => items.filter((item) => item.id !== id));
}

export async function clearCompletedTodos(): Promise<number> {
  let removed = 0;
  await commitTodos((items) => {
    const next = items.filter((item) => !item.done);
    removed = items.length - next.length;
    return next;
  });
  return removed;
}

export function parseTodoTags(value: string): string[] {
  return normalizeTags(value.split(/[\s,，]+/).filter(Boolean));
}
