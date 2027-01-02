import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import {
  Button,
  Checkbox,
  DatePicker,
  Empty,
  Input,
  Popconfirm,
  Progress,
  Segmented,
  Select,
  Spin,
  Tag,
  Tooltip,
} from "antd";
import dayjs from "dayjs";
import {
  CalendarDays,
  CheckCheck,
  ListTodo,
  Plus,
  Trash2,
} from "../../components/ui/icons";
import { useAppStore } from "../../store/useAppStore";
import type { TodoItem, TodoPriority } from "../../types";
import { cn } from "../../lib/utils";
import {
  clearCompletedTodos,
  createTodo,
  deleteTodo,
  getTodoSnapshot,
  loadTodos,
  parseTodoTags,
  subscribeTodos,
  updateTodo,
} from "./store";

type TodoFilter = "all" | "open" | "done";

const PRIORITY_OPTIONS: Array<{ value: TodoPriority; label: string }> = [
  { value: "none", label: "无优先级" },
  { value: "high", label: "高优先级" },
  { value: "medium", label: "中优先级" },
  { value: "low", label: "低优先级" },
];

const PRIORITY_META: Record<
  TodoPriority,
  { label: string; short: string; color: string; className: string }
> = {
  none: { label: "无优先级", short: "普通", color: "#8a8f8d", className: "none" },
  low: { label: "低优先级", short: "低", color: "#4b8bf5", className: "low" },
  medium: { label: "中优先级", short: "中", color: "#ed8b2b", className: "medium" },
  high: { label: "高优先级", short: "高", color: "#e5484d", className: "high" },
};

const PRIORITY_WEIGHT: Record<TodoPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((left, right) => {
    if (left.done !== right.done) return Number(left.done) - Number(right.done);
    if (left.done) {
      return (right.completedAt ?? 0) - (left.completedAt ?? 0);
    }
    const priority = PRIORITY_WEIGHT[right.priority] - PRIORITY_WEIGHT[left.priority];
    if (priority !== 0) return priority;
    if (left.dueDate && right.dueDate && left.dueDate !== right.dueDate) {
      return left.dueDate.localeCompare(right.dueDate);
    }
    if (left.dueDate && !right.dueDate) return -1;
    if (!left.dueDate && right.dueDate) return 1;
    return right.createdAt - left.createdAt;
  });
}

function dueLabel(dueDate: string) {
  if (!dueDate) return "";
  const target = dayjs(dueDate);
  if (!target.isValid()) return dueDate;
  const today = dayjs().startOf("day");
  const diff = target.startOf("day").diff(today, "day");
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff === -1) return "昨天";
  if (diff < 0) return `逾期 ${Math.abs(diff)} 天`;
  if (diff <= 7) return `${diff} 天后`;
  return target.format("M月D日");
}

function TodoRow({
  todo,
  onError,
}: {
  todo: TodoItem;
  onError: (error: unknown) => void;
}) {
  const [title, setTitle] = useState(todo.title);
  const [tagDraft, setTagDraft] = useState(todo.tags.join(" "));
  const composingRef = useRef(false);

  useEffect(() => {
    setTitle(todo.title);
  }, [todo.title]);
  useEffect(() => {
    setTagDraft(todo.tags.join(" "));
  }, [todo.tags]);

  const commitTitle = () => {
    const clean = title.trim();
    if (!clean) {
      setTitle(todo.title);
      return;
    }
    if (clean === todo.title) return;
    void updateTodo(todo.id, { title: clean }).catch(onError);
  };

  const commitTags = () => {
    const tags = parseTodoTags(tagDraft);
    setTagDraft(tags.join(" "));
    if (tags.join("|") === todo.tags.join("|")) return;
    void updateTodo(todo.id, { tags }).catch(onError);
  };

  const overdue =
    !todo.done &&
    Boolean(todo.dueDate) &&
    dayjs(todo.dueDate).startOf("day").isBefore(dayjs().startOf("day"));

  const priorityMeta = PRIORITY_META[todo.priority];

  return (
    <div
      className={cn(
        "todo-row",
        todo.done && "is-done",
        todo.priority !== "none" && `priority-${todo.priority}`,
      )}
    >
      <Checkbox
        checked={todo.done}
        onChange={(event) =>
          void updateTodo(todo.id, { done: event.target.checked }).catch(onError)
        }
        aria-label={todo.done ? "标记为未完成" : "标记为已完成"}
      />
      <div className="todo-row-main">
        <Input
          className="todo-title-input"
          variant="borderless"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={commitTitle}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              (event.target as HTMLInputElement).blur();
            } else if (event.key === "Escape") {
              setTitle(todo.title);
              (event.target as HTMLInputElement).blur();
            }
          }}
        />
        <div className="todo-row-meta">
          <Select
            className={cn("todo-meta-select", `is-${priorityMeta.className}`)}
            size="small"
            variant="borderless"
            value={todo.priority}
            options={PRIORITY_OPTIONS}
            onChange={(priority: TodoPriority) =>
              void updateTodo(todo.id, { priority }).catch(onError)
            }
            aria-label="优先级"
            popupMatchSelectWidth={false}
          />
          <DatePicker
            className={cn("todo-date-picker", overdue && "is-overdue")}
            size="small"
            variant="borderless"
            value={todo.dueDate ? dayjs(todo.dueDate) : null}
            format="MM月DD日"
            placeholder="截止日期"
            allowClear
            suffix={<CalendarDays size={13} />}
            onChange={(date) =>
              void updateTodo(todo.id, {
                dueDate: date ? date.format("YYYY-MM-DD") : "",
              }).catch(onError)
            }
          />
          {todo.dueDate && (
            <span className={cn("todo-due-hint", overdue && "is-overdue")}>
              {dueLabel(todo.dueDate)}
            </span>
          )}
          <Input
            className="todo-tags-input"
            size="small"
            variant="borderless"
            prefix={<span className="todo-hash">#</span>}
            placeholder="标签"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onBlur={commitTags}
            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                (event.target as HTMLInputElement).blur();
              }
            }}
          />
          {todo.tags.map((tag) => (
            <Tag key={tag} className="todo-tag" bordered={false}>
              #{tag}
            </Tag>
          ))}
        </div>
      </div>
      <Tooltip title="删除待办">
        <Button
          className="todo-row-delete"
          type="text"
          shape="circle"
          size="small"
          icon={<Trash2 size={15} />}
          onClick={() => void deleteTodo(todo.id).catch(onError)}
          aria-label="删除待办"
        />
      </Tooltip>
    </div>
  );
}

export function TodoView() {
  const snapshot = useSyncExternalStore(
    subscribeTodos,
    getTodoSnapshot,
    getTodoSnapshot,
  );
  const showToast = useAppStore((state) => state.showToast);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("none");
  const [dueDate, setDueDate] = useState("");
  const [tags, setTags] = useState("");
  const [filter, setFilter] = useState<TodoFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<TodoPriority | "all">("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [adding, setAdding] = useState(false);
  const composingRef = useRef(false);

  useEffect(() => {
    void loadTodos();
  }, []);

  const reportError = (error: unknown) => {
    showToast(error instanceof Error ? error.message : String(error), "error");
  };

  const allTags = useMemo(() => {
    const tagsSet = new Set<string>();
    snapshot.items.forEach((item) =>
      item.tags.forEach((tag) => tagsSet.add(tag)),
    );
    return Array.from(tagsSet).sort((left, right) => left.localeCompare(right));
  }, [snapshot.items]);

  useEffect(() => {
    if (tagFilter !== "all" && !allTags.includes(tagFilter)) {
      setTagFilter("all");
    }
  }, [allTags, tagFilter]);

  const counts = useMemo(() => {
    const total = snapshot.items.length;
    const done = snapshot.items.filter((item) => item.done).length;
    return { total, done, open: total - done };
  }, [snapshot.items]);

  const visibleTodos = useMemo(() => {
    const filtered = snapshot.items.filter((item) => {
      if (filter === "open" && item.done) return false;
      if (filter === "done" && !item.done) return false;
      if (priorityFilter !== "all" && item.priority !== priorityFilter) {
        return false;
      }
      if (tagFilter !== "all" && !item.tags.includes(tagFilter)) return false;
      return true;
    });
    return sortTodos(filtered);
  }, [filter, priorityFilter, snapshot.items, tagFilter]);

  const handleAdd = async () => {
    const clean = title.trim();
    if (!clean || adding) return;
    setAdding(true);
    try {
      await createTodo({
        title: clean,
        priority,
        dueDate,
        tags: parseTodoTags(tags),
      });
      setTitle("");
      setPriority("none");
      setDueDate("");
      setTags("");
    } catch (error) {
      reportError(error);
    } finally {
      setAdding(false);
    }
  };

  const handleClearCompleted = async () => {
    try {
      const removed = await clearCompletedTodos();
      if (removed > 0) showToast(`已清理 ${removed} 条已完成待办`, "success");
    } catch (error) {
      reportError(error);
    }
  };

  const progressPercent =
    counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;

  return (
    <div className="todo-view">
      <div className="todo-view-scroll">
        <div className="todo-container">
          <header className="todo-header">
            <div>
              <span className="todo-eyebrow">
                <ListTodo size={15} />
                本地待办
              </span>
              <h1>待办清单</h1>
              <p>把要做的事放在这里，按优先级和日期逐步完成。</p>
            </div>
            <div className="todo-progress-card">
              <div className="todo-progress-copy">
                <strong>{progressPercent}%</strong>
                <span>
                  已完成 {counts.done} / {counts.total}
                </span>
              </div>
              <Progress
                percent={progressPercent}
                showInfo={false}
                strokeColor="var(--brand)"
                railColor="var(--bg-muted)"
                size="small"
              />
            </div>
          </header>

          <section className="todo-composer">
            <div className="todo-composer-main">
              <Input
                size="large"
                variant="borderless"
                value={title}
                placeholder="添加一条待办，按 Enter 保存"
                onChange={(event) => setTitle(event.target.value)}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={() => {
                  composingRef.current = false;
                }}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) {
                    return;
                  }
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleAdd();
                  }
                }}
              />
              <Button
                type="primary"
                icon={<Plus size={15} />}
                loading={adding}
                disabled={!title.trim()}
                onClick={() => void handleAdd()}
              >
                添加
              </Button>
            </div>
            <div className="todo-composer-meta">
              <Select
                value={priority}
                options={PRIORITY_OPTIONS}
                onChange={(value: TodoPriority) => setPriority(value)}
                popupMatchSelectWidth={false}
                aria-label="新待办优先级"
              />
              <DatePicker
                value={dueDate ? dayjs(dueDate) : null}
                onChange={(date) => setDueDate(date ? date.format("YYYY-MM-DD") : "")}
                placeholder="截止日期"
                format="YYYY年MM月DD日"
                suffix={<CalendarDays size={14} />}
              />
              <Input
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                prefix={<span className="todo-hash">#</span>}
                placeholder="标签，用空格分隔"
                aria-label="新待办标签"
              />
            </div>
          </section>

          <div className="todo-toolbar">
            <Segmented<TodoFilter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: `全部 ${counts.total}` },
                { value: "open", label: `未完成 ${counts.open}` },
                { value: "done", label: `已完成 ${counts.done}` },
              ]}
            />
            <div className="todo-toolbar-filters">
              <Select
                value={priorityFilter}
                onChange={(value: TodoPriority | "all") => setPriorityFilter(value)}
                options={[
                  { value: "all", label: "全部优先级" },
                  ...PRIORITY_OPTIONS,
                ]}
                popupMatchSelectWidth={false}
                aria-label="按优先级筛选"
              />
              <Select
                value={tagFilter}
                onChange={setTagFilter}
                options={[
                  { value: "all", label: "全部标签" },
                  ...allTags.map((tag) => ({ value: tag, label: `#${tag}` })),
                ]}
                popupMatchSelectWidth={false}
                aria-label="按标签筛选"
              />
              <Popconfirm
                title="清理已完成待办"
                description={`将删除 ${counts.done} 条已完成的待办，确定继续吗？`}
                okText="清理"
                cancelText="取消"
                onConfirm={() => void handleClearCompleted()}
                disabled={counts.done === 0}
              >
                <Button
                  icon={<CheckCheck size={15} />}
                  disabled={counts.done === 0}
                >
                  清理已完成
                </Button>
              </Popconfirm>
            </div>
          </div>

          {snapshot.error && (
            <div className="todo-error">保存待办失败：{snapshot.error}</div>
          )}

          {snapshot.loading && !snapshot.loaded ? (
            <div className="todo-loading">
              <Spin />
            </div>
          ) : visibleTodos.length ? (
            <section className="todo-list" aria-label="待办列表">
              {visibleTodos.map((todo) => (
                <TodoRow key={todo.id} todo={todo} onError={reportError} />
              ))}
            </section>
          ) : (
            <div className="todo-empty">
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  counts.total === 0
                    ? "还没有待办，先从一件小事开始吧"
                    : "当前筛选条件下没有待办"
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
