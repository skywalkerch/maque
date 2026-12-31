import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  ImagePlus,
  LockKeyhole,
  Plus,
  Trash2,
  X,
} from "../components/ui/icons";
import { cn, getMemoTitle } from "../lib/utils";
import { markdownToPlainText } from "../lib/markdown";
import {
  openLocalFile,
  pickImageFiles,
  readImageAsDataUrl,
} from "../lib/desktop";
import { useAppStore } from "../store/useAppStore";
import { decryptText, encryptText } from "./secure";

interface GalleryImage {
  src: string;
  alt: string;
}

interface CalendarEvent {
  date: string;
  title: string;
}

interface PollOption {
  id: string;
  label: string;
  votes: number;
}

interface KanbanCardItem {
  id: string;
  text: string;
}

interface KanbanColumnItem {
  id: string;
  title: string;
  cards: KanbanCardItem[];
}

const DEFAULT_KANBAN_COLUMNS: KanbanColumnItem[] = [
  { id: "todo", title: "待处理", cards: [] },
  { id: "doing", title: "进行中", cards: [] },
  { id: "done", title: "已完成", cards: [] },
];

function parseJsonArray<T>(value: unknown, fallback: T[] = []): T[] {
  if (typeof value !== "string" || !value.trim()) return fallback;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function dateString(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function monthString(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function formatDateLabel(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return `${year}年${month}月${day}日`;
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function formatFileSize(size: number) {
  if (!size || size <= 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function DetailsBlockNodeView({
  node,
  updateAttributes,
  editor,
}: NodeViewProps) {
  const storedSummary = String(node.attrs.summary ?? "折叠内容");
  const storedOpen = node.attrs.open !== false && node.attrs.open !== "false";
  const [summary, setSummary] = useState(storedSummary);
  const [open, setOpen] = useState(storedOpen);

  useEffect(() => {
    setSummary(storedSummary);
  }, [storedSummary]);

  useEffect(() => {
    setOpen(storedOpen);
  }, [storedOpen]);

  const commitSummary = () => {
    const next = summary.trim() || "折叠内容";
    setSummary(next);
    if (next !== storedSummary) updateAttributes({ summary: next });
  };

  return (
    <NodeViewWrapper
      className={cn("details-block-node", open && "is-open")}
      data-type="details-block"
    >
      <div className="details-header" contentEditable={false}>
        <button
          type="button"
          className="details-toggle"
          aria-label={open ? "折叠内容" : "展开内容"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            const next = !open;
            setOpen(next);
            updateAttributes({ open: next });
          }}
        >
          <ChevronDown size={15} />
        </button>
        <input
          className="details-summary-input"
          value={summary}
          placeholder="折叠标题"
          onChange={(event) => setSummary(event.target.value)}
          onBlur={commitSummary}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              commitSummary();
              event.currentTarget.blur();
              editor.commands.focus();
            }
          }}
        />
        <span className="details-hint">折叠块</span>
      </div>
      <div className="details-body" hidden={!open}>
        <NodeViewContent className="details-content" />
      </div>
    </NodeViewWrapper>
  );
}

export function ColumnsBlockNodeView({
  node,
  editor,
  getPos,
}: NodeViewProps) {
  const addColumn = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    const columnType = editor.schema.nodes.column;
    const paragraphType = editor.schema.nodes.paragraph;
    if (!columnType || !paragraphType) return;
    const insertPos = pos + node.nodeSize - 1;
    const tr = editor.state.tr.insert(
      insertPos,
      columnType.create(null, paragraphType.create()),
    );
    editor.view.dispatch(tr);
  };

  const removeColumn = () => {
    if (node.childCount <= 1) return;
    const pos = getPos();
    if (typeof pos !== "number") return;
    const end = pos + node.nodeSize - 1;
    const last = node.lastChild;
    if (!last) return;
    const start = end - last.nodeSize;
    editor.view.dispatch(editor.state.tr.delete(start, end));
  };

  return (
    <NodeViewWrapper className="columns-block-node">
      <div className="columns-block-toolbar" contentEditable={false}>
        <span className="columns-block-label">
          <Columns2 size={14} />
          分栏卡片
        </span>
        <div className="columns-block-actions">
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={addColumn}
          >
            <Plus size={13} />
            添加一栏
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={removeColumn}
            disabled={node.childCount <= 1}
          >
            减少一栏
          </button>
        </div>
      </div>
      <NodeViewContent
        className="columns-block-content"
        style={{ "--column-count": node.childCount } as CSSProperties}
      />
    </NodeViewWrapper>
  );
}

export function GalleryNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const variant = node.attrs.variant === "album" ? "album" : "gallery";
  const images = parseJsonArray<GalleryImage>(node.attrs.images, []);
  const [busy, setBusy] = useState(false);

  const addImages = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const files = await pickImageFiles();
      if (!files.length) return;
      const next: GalleryImage[] = [];
      for (const file of files) {
        if (file.size > 8 * 1024 * 1024) continue;
        try {
          next.push({
            src: await readImageAsDataUrl(file),
            alt: file.name,
          });
        } catch {
          // Skip unreadable images while keeping the rest.
        }
      }
      if (!next.length) return;
      updateAttributes({
        images: JSON.stringify([...images, ...next]),
      });
    } finally {
      setBusy(false);
    }
  };

  const removeImage = (index: number) => {
    updateAttributes({
      images: JSON.stringify(images.filter((_, itemIndex) => itemIndex !== index)),
    });
  };

  return (
    <NodeViewWrapper
      className={cn(
        "gallery-block-node",
        variant === "album" && "is-album",
        !images.length && "is-empty",
      )}
      contentEditable={false}
      data-type="gallery-block"
    >
      <div className="media-node-toolbar">
        <span className="media-node-title">
          {variant === "album" ? "画册" : "图册"}
          {images.length > 0 ? ` · ${images.length} 张` : ""}
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action"
            onClick={() => void addImages()}
            disabled={busy}
          >
            <ImagePlus size={14} />
            添加图片
          </button>
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除图册"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {images.length ? (
        <div className={cn("gallery-grid", variant === "album" && "is-album")}>
          {images.map((image, index) => (
            <figure className="gallery-item" key={`${image.src.slice(-24)}-${index}`}>
              <img src={image.src} alt={image.alt || `图片 ${index + 1}`} />
              <button
                type="button"
                className="gallery-remove"
                onClick={() => removeImage(index)}
                title="移除图片"
                aria-label="移除图片"
              >
                <X size={13} />
              </button>
              {image.alt && <figcaption>{image.alt}</figcaption>}
            </figure>
          ))}
        </div>
      ) : (
        <button
          type="button"
          className="gallery-empty"
          onClick={() => void addImages()}
          disabled={busy}
        >
          <ImagePlus size={18} />
          选择图片，创建{variant === "album" ? "画册" : "图册"}
        </button>
      )}
    </NodeViewWrapper>
  );
}

export function CalendarNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const today = dateString(new Date());
  const initialMonth =
    typeof node.attrs.month === "string" && /^\d{4}-\d{2}$/.test(node.attrs.month)
      ? node.attrs.month
      : monthString(new Date());
  const [month, setMonth] = useState(initialMonth);
  const [selectedDate, setSelectedDate] = useState(() => {
    if (initialMonth === monthString(new Date())) return today;
    return `${initialMonth}-01`;
  });
  const [draft, setDraft] = useState("");
  const events = parseJsonArray<CalendarEvent>(node.attrs.events, []);

  useEffect(() => {
    if (
      typeof node.attrs.month === "string" &&
      /^\d{4}-\d{2}$/.test(node.attrs.month)
    ) {
      setMonth(node.attrs.month);
    }
  }, [node.attrs.month]);

  const [year, monthIndex] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthIndex, 0).getDate();
  const firstWeekday = new Date(year, monthIndex - 1, 1).getDay();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedEvents = events.filter((event) => event.date === selectedDate);

  const shiftMonth = (delta: number) => {
    const base = new Date(year, monthIndex - 1 + delta, 1);
    const next = monthString(base);
    setMonth(next);
    setSelectedDate(`${next}-01`);
    updateAttributes({ month: next });
  };

  const addEvent = () => {
    const title = draft.trim();
    if (!title) return;
    updateAttributes({
      events: JSON.stringify([...events, { date: selectedDate, title }]),
    });
    setDraft("");
  };

  const removeEvent = (index: number) => {
    updateAttributes({
      events: JSON.stringify(events.filter((_, itemIndex) => itemIndex !== index)),
    });
  };

  return (
    <NodeViewWrapper
      className="calendar-block-node"
      contentEditable={false}
      data-type="calendar-block"
    >
      <div className="widget-block-head">
        <span className="media-node-title">
          <CalendarDays size={14} />
          日历
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action"
            onClick={() => {
              const next = monthString(new Date());
              setMonth(next);
              setSelectedDate(today);
              updateAttributes({ month: next });
            }}
          >
            回到本月
          </button>
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除日历"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="calendar-head">
        <button
          type="button"
          className="calendar-nav"
          onClick={() => shiftMonth(-1)}
          aria-label="上个月"
        >
          <ChevronLeft size={15} />
        </button>
        <strong>
          {year}年{monthIndex}月
        </strong>
        <button
          type="button"
          className="calendar-nav"
          onClick={() => shiftMonth(1)}
          aria-label="下个月"
        >
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="calendar-weekdays">
        {["日", "一", "二", "三", "四", "五", "六"].map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="calendar-grid">
        {cells.map((day, index) => {
          if (!day) return <span key={`empty-${index}`} className="calendar-empty" />;
          const date = `${month}-${pad(day)}`;
          const hasEvents = events.some((event) => event.date === date);
          return (
            <button
              key={date}
              type="button"
              className={cn(
                "calendar-day",
                date === today && "is-today",
                date === selectedDate && "is-selected",
                hasEvents && "has-items",
              )}
              onClick={() => setSelectedDate(date)}
            >
              {day}
              {hasEvents && <span className="calendar-dot" />}
            </button>
          );
        })}
      </div>
      <div className="calendar-events">
        <div className="calendar-events-title">
          <strong>{formatDateLabel(selectedDate)}</strong>
          <span>{selectedEvents.length ? `${selectedEvents.length} 项日程` : "暂无日程"}</span>
        </div>
        {selectedEvents.length > 0 && (
          <div className="calendar-event-list">
            {selectedEvents.map((event) => {
              const eventIndex = events.indexOf(event);
              return (
                <span className="calendar-event-chip" key={`${event.date}-${eventIndex}`}>
                  {event.title}
                  <button
                    type="button"
                    onClick={() => removeEvent(eventIndex)}
                    aria-label="删除日程"
                  >
                    <X size={11} />
                  </button>
                </span>
              );
            })}
          </div>
        )}
        <div className="calendar-event-form">
          <input
            value={draft}
            placeholder="添加日程…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === "Enter") {
                event.preventDefault();
                addEvent();
              }
            }}
          />
          <button type="button" onClick={addEvent} disabled={!draft.trim()}>
            添加
          </button>
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export function DateInlineNodeView({ node, updateAttributes }: NodeViewProps) {
  const value = String(node.attrs.date ?? "");
  return (
    <NodeViewWrapper
      as="span"
      className="date-inline-node"
      contentEditable={false}
      data-type="date-inline"
      title={`日期：${formatDateLabel(value)}`}
    >
      <CalendarDays size={13} />
      <input
        type="date"
        className="date-inline-input"
        value={value}
        aria-label="选择日期"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => updateAttributes({ date: event.target.value })}
      />
    </NodeViewWrapper>
  );
}

export function PollNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const storedQuestion = String(node.attrs.question ?? "你更倾向于哪个方案？");
  const options = parseJsonArray<PollOption>(node.attrs.options, [
    { id: "opt-1", label: "方案 A", votes: 0 },
    { id: "opt-2", label: "方案 B", votes: 0 },
  ]);
  const [question, setQuestion] = useState(storedQuestion);
  const [newOption, setNewOption] = useState("");

  useEffect(() => {
    setQuestion(storedQuestion);
  }, [storedQuestion]);

  const totalVotes = options.reduce((sum, option) => sum + (option.votes || 0), 0);

  const commitOptions = (next: PollOption[]) => {
    updateAttributes({ options: JSON.stringify(next) });
  };

  const vote = (optionId: string) => {
    commitOptions(
      options.map((option) =>
        option.id === optionId
          ? { ...option, votes: (option.votes || 0) + 1 }
          : option,
      ),
    );
  };

  const addOption = () => {
    const label = newOption.trim();
    if (!label) return;
    commitOptions([...options, { id: makeId("opt"), label, votes: 0 }]);
    setNewOption("");
  };

  return (
    <NodeViewWrapper
      className="poll-block-node"
      contentEditable={false}
      data-type="poll-block"
    >
      <div className="widget-block-head">
        <span className="media-node-title">
          <CheckCheck size={14} />
          投票
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除投票"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <input
        className="poll-question-input"
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        onBlur={() => {
          const next = question.trim() || "你更倾向于哪个方案？";
          setQuestion(next);
          if (next !== storedQuestion) updateAttributes({ question: next });
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      <div className="poll-options">
        {options.map((option) => {
          const percent = totalVotes
            ? Math.round(((option.votes || 0) / totalVotes) * 100)
            : 0;
          return (
            <div className="poll-option-row" key={option.id}>
              <button
                type="button"
                className="poll-option"
                onClick={() => vote(option.id)}
                title="点击投票"
              >
                <span
                  className="poll-option-bar"
                  style={{ width: `${percent}%` }}
                />
                <span className="poll-option-label">{option.label}</span>
                <span className="poll-option-meta">
                  {option.votes || 0} 票 · {percent}%
                </span>
              </button>
              {options.length > 1 && (
                <button
                  type="button"
                  className="poll-option-remove"
                  onClick={() =>
                    commitOptions(
                      options.filter((item) => item.id !== option.id),
                    )
                  }
                  aria-label="删除选项"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="poll-add-row">
        <input
          value={newOption}
          placeholder="添加投票选项…"
          onChange={(event) => setNewOption(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              addOption();
            }
          }}
        />
        <button type="button" onClick={addOption} disabled={!newOption.trim()}>
          <Plus size={13} />
          添加选项
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function computeCheckinStreak(records: string[]) {
  const set = new Set(records);
  const cursor = new Date();
  if (!set.has(dateString(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (set.has(dateString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function CheckinNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const storedTitle = String(node.attrs.title ?? "每日打卡");
  const records = parseJsonArray<string>(node.attrs.records, []);
  const [title, setTitle] = useState(storedTitle);
  const today = dateString(new Date());

  useEffect(() => {
    setTitle(storedTitle);
  }, [storedTitle]);

  const recordSet = new Set(records);
  const checkedToday = recordSet.has(today);
  const streak = computeCheckinStreak(records);
  const recentDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - (6 - index));
        return dateString(date);
      }),
    [],
  );

  const toggleDate = (date: string) => {
    const next = recordSet.has(date)
      ? records.filter((item) => item !== date)
      : [...records, date];
    updateAttributes({ records: JSON.stringify(next) });
  };

  return (
    <NodeViewWrapper
      className="checkin-block-node"
      contentEditable={false}
      data-type="checkin-block"
    >
      <div className="widget-block-head">
        <span className="media-node-title">
          <Check size={14} />
          打卡
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除打卡"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="checkin-body">
        <div className="checkin-main">
          <input
            className="checkin-title-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => {
              const next = title.trim() || "每日打卡";
              setTitle(next);
              if (next !== storedTitle) updateAttributes({ title: next });
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
          />
          <span className="checkin-streak">连续 {streak} 天</span>
        </div>
        <button
          type="button"
          className={cn("checkin-today", checkedToday && "is-checked")}
          onClick={() => toggleDate(today)}
        >
          {checkedToday ? <Check size={14} /> : <Plus size={14} />}
          {checkedToday ? "今日已打卡" : "今日打卡"}
        </button>
      </div>
      <div className="checkin-week">
        {recentDays.map((date) => {
          const checked = recordSet.has(date);
          const [, , day] = date.split("-");
          return (
            <button
              key={date}
              type="button"
              className={cn("checkin-day", checked && "is-checked")}
              onClick={() => toggleDate(date)}
              title={`${formatDateLabel(date)}${checked ? " 已打卡" : ""}`}
            >
              <span>{Number(day)}</span>
              {checked && <Check size={11} />}
            </button>
          );
        })}
      </div>
    </NodeViewWrapper>
  );
}

export function EncryptedBlockNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const salt = String(node.attrs.salt ?? "");
  const iv = String(node.attrs.iv ?? "");
  const cipher = String(node.attrs.cipher ?? "");
  const hint = String(node.attrs.hint ?? "");
  const hasCipher = Boolean(cipher && salt && iv);
  const [draftPlain, setDraftPlain] = useState("");
  const [draftPassword, setDraftPassword] = useState("");
  const [draftHint, setDraftHint] = useState(hint);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [showPlain, setShowPlain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraftHint(hint);
  }, [hint]);

  const encrypt = async (reencrypt: boolean) => {
    if (!draftPlain.trim()) {
      setError("请输入要加密的内容");
      return;
    }
    if (draftPassword.length < 4) {
      setError("密码至少需要 4 位");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = await encryptText(draftPlain, draftPassword);
      updateAttributes({
        ...payload,
        hint: draftHint.trim(),
      });
      setDraftPlain("");
      setDraftPassword("");
      setUnlocked(false);
      if (reencrypt) setShowPlain(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "加密失败");
    } finally {
      setBusy(false);
    }
  };

  const unlock = async () => {
    if (!unlockPassword) {
      setError("请输入访问密码");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const plain = await decryptText({ salt, iv, cipher }, unlockPassword);
      setDraftPlain(plain);
      setUnlockPassword("");
      setUnlocked(true);
      setShowPlain(true);
    } catch {
      setError("密码错误或内容已损坏");
    } finally {
      setBusy(false);
    }
  };

  return (
    <NodeViewWrapper
      className="encrypted-block-node"
      contentEditable={false}
      data-type="encrypted-block"
    >
      <div className="widget-block-head">
        <span className="media-node-title">
          <LockKeyhole size={14} />
          加密文本
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除加密文本"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {!hasCipher ? (
        <div className="encrypted-form">
          <textarea
            value={draftPlain}
            rows={3}
            placeholder="输入需要加密保存的文本…"
            onChange={(event) => setDraftPlain(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
          <div className="encrypted-fields">
            <input
              type="password"
              value={draftPassword}
              placeholder="设置访问密码（至少 4 位）"
              onChange={(event) => setDraftPassword(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
            />
            <input
              value={draftHint}
              placeholder="密码提示（可选）"
              onChange={(event) => setDraftHint(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
            />
            <button
              type="button"
              className="button small primary"
              onClick={() => void encrypt(false)}
              disabled={busy}
            >
              <LockKeyhole size={14} />
              {busy ? "加密中…" : "加密内容"}
            </button>
          </div>
        </div>
      ) : unlocked ? (
        <div className="encrypted-form">
          <div className="encrypted-unlocked-head">
            <span>
              <Eye size={14} />
              已解锁内容
            </span>
            <button
              type="button"
              onClick={() => {
                setUnlocked(false);
                setShowPlain(false);
                setDraftPlain("");
                setDraftPassword("");
              }}
            >
              重新锁定
            </button>
          </div>
          <textarea
            value={draftPlain}
            rows={4}
            className="encrypted-plain"
            onChange={(event) => setDraftPlain(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
          />
          <div className="encrypted-fields">
            <input
              type="password"
              value={draftPassword}
              placeholder="输入新密码以保存修改"
              onChange={(event) => setDraftPassword(event.target.value)}
              onKeyDown={(event) => event.stopPropagation()}
            />
            <button
              type="button"
              className="button small primary"
              onClick={() => void encrypt(true)}
              disabled={busy}
            >
              {busy ? "保存中…" : "保存并重新加密"}
            </button>
          </div>
        </div>
      ) : (
        <div className="encrypted-locked">
          <div className="encrypted-lock-badge">
            <LockKeyhole size={18} />
            <div>
              <strong>内容已加密</strong>
              <span>{hint ? `提示：${hint}` : "输入密码查看内容"}</span>
            </div>
          </div>
          <div className="encrypted-fields">
            <input
              type={showPlain ? "text" : "password"}
              value={unlockPassword}
              placeholder="输入访问密码"
              onChange={(event) => setUnlockPassword(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  void unlock();
                }
              }}
            />
            <button
              type="button"
              className="encrypted-eye"
              onClick={() => setShowPlain((value) => !value)}
              aria-label={showPlain ? "隐藏密码" : "显示密码"}
            >
              {showPlain ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button
              type="button"
              className="button small primary"
              onClick={() => void unlock()}
              disabled={busy}
            >
              {busy ? "验证中…" : "解锁"}
            </button>
          </div>
        </div>
      )}
      {error && <div className="encrypted-error">{error}</div>}
    </NodeViewWrapper>
  );
}

export function FileBlockNodeView({
  node,
  deleteNode,
}: NodeViewProps) {
  const name = String(node.attrs.name ?? "本地文件");
  const path = String(node.attrs.path ?? "");
  const size = Number(node.attrs.size ?? 0) || 0;
  const mime = String(node.attrs.mime ?? "");
  const dataUrl = String(node.attrs.dataUrl ?? "");
  const isImage = mime.startsWith("image/") && Boolean(dataUrl);
  const sizeLabel = formatFileSize(size);

  const open = async () => {
    try {
      await openLocalFile(path, dataUrl, name);
    } catch (error) {
      useAppStore.getState().showToast(
        error instanceof Error ? error.message : "无法打开本地文件",
        "error",
      );
    }
  };

  return (
    <NodeViewWrapper
      className="file-block-node"
      contentEditable={false}
      data-type="file-block"
    >
      <div className="file-block-main">
        <span className="file-block-icon">
          {isImage ? (
            <img src={dataUrl} alt={name} />
          ) : (
            <FileText size={20} />
          )}
        </span>
        <span className="file-block-copy">
          <strong>{name}</strong>
          <small>
            本地文件{sizeLabel ? ` · ${sizeLabel}` : ""}
            {path && !dataUrl ? ` · ${path}` : ""}
          </small>
        </span>
      </div>
      <div className="media-node-actions">
        <button
          type="button"
          className="media-node-action"
          onClick={() => void open()}
          disabled={!path && !dataUrl}
        >
          打开文件
        </button>
        <button
          type="button"
          className="media-node-action danger"
          onClick={() => deleteNode?.()}
          title="移除本地文件"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function KanbanColumnView({
  column,
  index,
  total,
  onTitleChange,
  onAddCard,
  onCardChange,
  onCardDelete,
  onCardMove,
  onRemoveColumn,
}: {
  column: KanbanColumnItem;
  index: number;
  total: number;
  onTitleChange: (title: string) => void;
  onAddCard: (text: string) => void;
  onCardChange: (cardId: string, text: string) => void;
  onCardDelete: (cardId: string) => void;
  onCardMove: (cardId: string, direction: -1 | 1) => void;
  onRemoveColumn: () => void;
}) {
  const [title, setTitle] = useState(column.title);
  const [newCard, setNewCard] = useState("");

  useEffect(() => {
    setTitle(column.title);
  }, [column.title]);

  const submitCard = () => {
    const text = newCard.trim();
    if (!text) return;
    onAddCard(text);
    setNewCard("");
  };

  return (
    <div className="kanban-column">
      <div className="kanban-column-head">
        <input
          value={title}
          aria-label="看板分组名称"
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            const next = title.trim() || `分组 ${index + 1}`;
            setTitle(next);
            if (next !== column.title) onTitleChange(next);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
        <span className="kanban-column-count">{column.cards.length}</span>
        {total > 1 && (
          <button
            type="button"
            className="kanban-column-remove"
            onClick={onRemoveColumn}
            title="移除分组"
            aria-label="移除分组"
          >
            <X size={13} />
          </button>
        )}
      </div>
      <div className="kanban-cards">
        {column.cards.map((card) => (
          <KanbanCardView
            key={card.id}
            card={card}
            canMoveLeft={index > 0}
            canMoveRight={index < total - 1}
            onChange={(text) => onCardChange(card.id, text)}
            onDelete={() => onCardDelete(card.id)}
            onMove={(direction) => onCardMove(card.id, direction)}
          />
        ))}
      </div>
      <div className="kanban-add-card">
        <input
          value={newCard}
          placeholder="添加任务…"
          onChange={(event) => setNewCard(event.target.value)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter") {
              event.preventDefault();
              submitCard();
            }
          }}
        />
        <button
          type="button"
          onClick={submitCard}
          disabled={!newCard.trim()}
          aria-label="添加任务"
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function KanbanCardView({
  card,
  canMoveLeft,
  canMoveRight,
  onChange,
  onDelete,
  onMove,
}: {
  card: KanbanCardItem;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onChange: (text: string) => void;
  onDelete: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const [text, setText] = useState(card.text);

  useEffect(() => {
    setText(card.text);
  }, [card.text]);

  return (
    <div className="kanban-card">
      <textarea
        value={text}
        rows={2}
        aria-label="任务内容"
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const next = text.trim();
          if (next && next !== card.text) onChange(next);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      <div className="kanban-card-actions">
        <button
          type="button"
          onClick={() => onMove(-1)}
          disabled={!canMoveLeft}
          title="移到上一栏"
          aria-label="移到上一栏"
        >
          <ArrowLeft size={12} />
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          disabled={!canMoveRight}
          title="移到下一栏"
          aria-label="移到下一栏"
        >
          <ArrowRight size={12} />
        </button>
        <button
          type="button"
          className="danger"
          onClick={onDelete}
          title="删除任务"
          aria-label="删除任务"
        >
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  );
}

export function KanbanNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const columns = parseJsonArray<KanbanColumnItem>(
    node.attrs.columns,
    DEFAULT_KANBAN_COLUMNS,
  );
  const safeColumns = columns.length ? columns : DEFAULT_KANBAN_COLUMNS;
  const commit = (next: KanbanColumnItem[]) => {
    updateAttributes({ columns: JSON.stringify(next) });
  };

  const updateColumn = (
    columnId: string,
    updater: (column: KanbanColumnItem) => KanbanColumnItem,
  ) => {
    commit(
      safeColumns.map((column) =>
        column.id === columnId ? updater(column) : column,
      ),
    );
  };

  const moveCard = (
    sourceColumnId: string,
    cardId: string,
    direction: -1 | 1,
  ) => {
    const sourceIndex = safeColumns.findIndex(
      (column) => column.id === sourceColumnId,
    );
    const targetIndex = sourceIndex + direction;
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= safeColumns.length) {
      return;
    }
    const source = safeColumns[sourceIndex];
    const card = source.cards.find((item) => item.id === cardId);
    if (!card) return;
    const next = safeColumns.map((column, index) => {
      if (index === sourceIndex) {
        return {
          ...column,
          cards: column.cards.filter((item) => item.id !== cardId),
        };
      }
      if (index === targetIndex) {
        return { ...column, cards: [...column.cards, card] };
      }
      return column;
    });
    commit(next);
  };

  return (
    <NodeViewWrapper
      className="kanban-block-node"
      contentEditable={false}
      data-type="kanban-block"
    >
      <div className="widget-block-head">
        <span className="media-node-title">
          <Columns2 size={14} />
          看板
        </span>
        <div className="media-node-actions">
          <button
            type="button"
            className="media-node-action"
            onClick={() =>
              commit([
                ...safeColumns,
                {
                  id: makeId("col"),
                  title: `分组 ${safeColumns.length + 1}`,
                  cards: [],
                },
              ])
            }
          >
            <Plus size={13} />
            添加分组
          </button>
          <button
            type="button"
            className="media-node-action danger"
            onClick={() => deleteNode?.()}
            title="移除看板"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="kanban-columns">
        {safeColumns.map((column, index) => (
          <KanbanColumnView
            key={column.id}
            column={column}
            index={index}
            total={safeColumns.length}
            onTitleChange={(title) =>
              updateColumn(column.id, (item) => ({ ...item, title }))
            }
            onAddCard={(text) =>
              updateColumn(column.id, (item) => ({
                ...item,
                cards: [...item.cards, { id: makeId("card"), text }],
              }))
            }
            onCardChange={(cardId, text) =>
              updateColumn(column.id, (item) => ({
                ...item,
                cards: item.cards.map((card) =>
                  card.id === cardId ? { ...card, text } : card,
                ),
              }))
            }
            onCardDelete={(cardId) =>
              updateColumn(column.id, (item) => ({
                ...item,
                cards: item.cards.filter((card) => card.id !== cardId),
              }))
            }
            onCardMove={(cardId, direction) =>
              moveCard(column.id, cardId, direction)
            }
            onRemoveColumn={() =>
              commit(safeColumns.filter((item) => item.id !== column.id))
            }
          />
        ))}
      </div>
    </NodeViewWrapper>
  );
}

export function MentionNodeView({ node, deleteNode }: NodeViewProps) {
  const targetType = node.attrs.targetType === "memo" ? "memo" : "doc";
  const targetId = String(node.attrs.targetId ?? "");
  const fallbackLabel = String(node.attrs.label ?? "");
  const liveTitle = useAppStore((state) => {
    if (targetType === "doc") {
      return (
        state.documents.find((item) => item.id === targetId && !item.isDeleted)
          ?.title ?? ""
      );
    }
    const memo = state.memos.find((item) => item.id === targetId);
    return memo ? getMemoTitle(memo) : "";
  });
  const liveExcerpt = useAppStore((state) => {
    if (targetType === "doc") {
      return (
        state.documents.find((item) => item.id === targetId && !item.isDeleted)
          ?.excerpt ?? ""
      );
    }
    const memo = state.memos.find((item) => item.id === targetId);
    return memo ? markdownToPlainText(memo.content) : "";
  });
  const open = () => {
    const state = useAppStore.getState();
    if (targetType === "doc") {
      void state.openDocument(targetId);
      return;
    }
    state.setSelectedMemo(targetId);
    state.setNavigation({ type: "memos" });
  };

  return (
    <NodeViewWrapper
      as="span"
      className={cn("mention-node", !liveTitle && "is-missing")}
      contentEditable={false}
      data-type="mention"
      data-target-type={targetType}
      data-target-id={targetId}
      data-label={fallbackLabel}
      title={liveExcerpt || "打开被提及内容"}
    >
      <button
        type="button"
        className="mention-chip"
        onMouseDown={(event) => event.preventDefault()}
        onClick={open}
        disabled={!liveTitle}
      >
        @{liveTitle || fallbackLabel || "已删除内容"}
      </button>
      <button
        type="button"
        className="mention-remove"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => deleteNode?.()}
        aria-label="移除提及"
      >
        <X size={11} />
      </button>
    </NodeViewWrapper>
  );
}
