import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Checkbox, ColorPicker, DatePicker, Input, Popover, Select } from "antd";
import dayjs from "dayjs";
import { motion } from "motion/react";
import {
  CalendarDays,
  Check,
  CheckSquare2,
  ChevronDown,
  Database,
  ExternalLink,
  FilePlus2,
  FileText,
  Filter,
  Hash,
  LayoutGrid,
  Link2,
  ListChecks,
  Maximize2,
  Pencil,
  Plus,
  Rows3,
  Search,
  Table2,
  Trash2,
  Type,
  X,
} from "./ui/icons";
import { useAppStore } from "../store/useAppStore";
import type {
  DataCellValue,
  DataColumn,
  DataColumnOption,
  DataColumnType,
  DataRow,
  DataTable,
  DocumentSummary,
} from "../types";
import { cn, formatDateTime, makeExcerpt, uid } from "../lib/utils";
import {
  flushPendingEditors,
  registerPendingFlush,
} from "../editor/bridge";
import { AppIcon } from "./ui/Icon";
import { ConfirmDialog, Modal } from "./ui/Modal";
import { useViewReady } from "../lib/viewTransition";
import { revealVariants } from "../lib/motion";

function DatabaseEditorSkeleton() {
  return (
    <div className="db-editor db-editor-skeleton" aria-label="正在打开数据表">
      <div className="view-skeleton-db-head">
        <div className="view-skeleton-db-title">
          <span className="view-skeleton-title" />
          <span className="view-skeleton-line short" />
        </div>
        <span className="view-skeleton-chip" />
      </div>
      <div className="view-skeleton-db-context">
        <span className="view-skeleton-chip wide" />
        <span className="view-skeleton-chip" />
        <span className="view-skeleton-chip" />
      </div>
      <div className="view-skeleton-grid" aria-hidden>
        <div className="view-skeleton-grid-row header">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} className="view-skeleton-cell" />
          ))}
        </div>
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className="view-skeleton-grid-row">
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="view-skeleton-cell" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const COLUMN_TYPES: Array<{
  value: DataColumnType;
  label: string;
  icon: typeof Type;
}> = [
  { value: "text", label: "单行文本", icon: Type },
  { value: "longText", label: "多行文本", icon: Rows3 },
  { value: "number", label: "数字", icon: Hash },
  { value: "select", label: "单选", icon: ListChecks },
  { value: "multiSelect", label: "多选", icon: ListChecks },
  { value: "date", label: "日期", icon: CalendarDays },
  { value: "checkbox", label: "复选框", icon: CheckSquare2 },
  { value: "url", label: "链接", icon: Link2 },
];

const OPTION_COLORS = [
  "#8a8f8d",
  "#3370ff",
  "#00a870",
  "#ed740c",
  "#df2a3f",
  "#7e45e8",
  "#0b7dda",
  "#e93d82",
];

function columnTypeMeta(type: DataColumnType) {
  return COLUMN_TYPES.find((item) => item.value === type) ?? COLUMN_TYPES[0];
}

function emptyCellValue(type: DataColumnType): DataCellValue {
  if (type === "checkbox") return false;
  if (type === "multiSelect") return [];
  return "";
}

function getOption(column: DataColumn, value: unknown) {
  if (typeof value !== "string") return null;
  return (
    column.options.find((option) => option.id === value) ??
    column.options.find((option) => option.label === value) ??
    null
  );
}

function formatCellValue(column: DataColumn, value: DataCellValue | undefined) {
  if (value === undefined || value === null) return "";
  switch (column.type) {
    case "checkbox":
      return value ? "已完成" : "";
    case "select": {
      const option = getOption(column, value);
      return option?.label ?? (typeof value === "string" ? value : "");
    }
    case "multiSelect": {
      const values = Array.isArray(value) ? value : [];
      return values
        .map((item) => getOption(column, item)?.label ?? item)
        .filter(Boolean)
        .join("、");
    }
    case "number":
      return value === "" ? "" : String(value);
    default:
      return Array.isArray(value) ? value.join("、") : String(value);
  }
}

function rowDisplayTitle(row: DataRow, columns: DataColumn[]) {
  const primary =
    columns.find((column) => column.type === "text") ??
    columns.find((column) => column.type === "longText") ??
    columns[0];
  const title = primary ? formatCellValue(primary, row.cells[primary.id]) : "";
  return title.trim() || "未命名记录";
}

function coerceCellValue(
  column: DataColumn,
  value: DataCellValue | undefined,
  previousColumn?: DataColumn | null,
): DataCellValue {
  const sourceChoice =
    previousColumn &&
    (previousColumn.type === "select" || previousColumn.type === "multiSelect")
      ? previousColumn
      : null;
  const optionLabel = (item: string) =>
    sourceChoice
      ? getOption(sourceChoice, item)?.label ?? item
      : item;
  const asText = () => {
    if (typeof value === "string") return optionLabel(value);
    if (Array.isArray(value)) {
      return value
        .map((item) => optionLabel(String(item)))
        .filter(Boolean)
        .join("、");
    }
    return String(value ?? "");
  };
  switch (column.type) {
    case "checkbox":
      return Boolean(value);
    case "number": {
      if (value === "" || value === undefined || value === null) return "";
      const numeric = Number(value);
      return Number.isFinite(numeric) ? numeric : "";
    }
    case "select": {
      const candidates = Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? [value]
          : [];
      for (const candidate of candidates) {
        const option = getOption(column, candidate);
        if (option) return option.id;
      }
      return "";
    }
    case "multiSelect": {
      const values = Array.isArray(value)
        ? value
        : typeof value === "string" && value
          ? [value]
          : [];
      return Array.from(
        new Set(
          values
            .map((item) => getOption(column, item)?.id ?? "")
            .filter(Boolean),
        ),
      );
    }
    default:
      return asText();
  }
}

function cloneTable(table: DataTable): DataTable {
  return JSON.parse(JSON.stringify(table)) as DataTable;
}

function CellTextInput({
  column,
  value,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onRegisterCommit,
  multiline = false,
}: {
  column: DataColumn;
  value: DataCellValue | undefined;
  onChange: (value: DataCellValue) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onRegisterCommit?: (handler: (() => void) | null) => void;
  multiline?: boolean;
}) {
  const externalValue = value === undefined || value === null ? "" : String(value);
  const [local, setLocal] = useState(externalValue);
  const focusedRef = useRef(false);
  const skipCommitRef = useRef(false);
  const composingLocalRef = useRef(false);
  const commitTimerRef = useRef<number | null>(null);
  const localRef = useRef(local);
  const externalRef = useRef(externalValue);
  const originalRef = useRef(externalValue);
  const onChangeRef = useRef(onChange);
  localRef.current = local;
  externalRef.current = externalValue;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!focusedRef.current) setLocal(externalValue);
  }, [externalValue]);

  useEffect(
    () => () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
    },
    [],
  );

  const commit = () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    const nextLocal = localRef.current;
    if (nextLocal === externalRef.current) return;
    if (column.type === "number") {
      if (!nextLocal.trim()) {
        onChangeRef.current("");
        return;
      }
      const numeric = Number(nextLocal);
      onChangeRef.current(Number.isFinite(numeric) ? numeric : "");
      return;
    }
    onChangeRef.current(nextLocal);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const scheduleCommit = () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = null;
      commitRef.current();
    }, 450);
  };
  const scheduleCommitRef = useRef(scheduleCommit);
  scheduleCommitRef.current = scheduleCommit;

  const sharedProps = {
    className: "db-cell-input",
    value: local,
    placeholder: multiline ? "输入内容…" : "",
    spellCheck: false,
    onFocus: () => {
      focusedRef.current = true;
      originalRef.current = externalRef.current;
      onRegisterCommit?.(() => commitRef.current());
    },
    onBlur: () => {
      focusedRef.current = false;
      onRegisterCommit?.(null);
      if (skipCommitRef.current) {
        skipCommitRef.current = false;
        if (commitTimerRef.current !== null) {
          window.clearTimeout(commitTimerRef.current);
          commitTimerRef.current = null;
        }
        setLocal(externalValue);
        return;
      }
      commit();
    },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const nextValue = event.target.value;
      localRef.current = nextValue;
      setLocal(nextValue);
      const nativeEvent = event.nativeEvent;
      if (
        !composingLocalRef.current &&
        !(nativeEvent instanceof InputEvent && nativeEvent.isComposing)
      ) {
        scheduleCommitRef.current();
      }
    },
    onCompositionStart: () => {
      composingLocalRef.current = true;
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      onCompositionStart();
    },
    onCompositionEnd: () => {
      composingLocalRef.current = false;
      onCompositionEnd();
      scheduleCommitRef.current();
    },
    onKeyDown: (
      event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === "Enter" && (!multiline || (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        event.currentTarget.blur();
      }
      if (event.key === "Escape") {
        skipCommitRef.current = true;
        if (commitTimerRef.current !== null) {
          window.clearTimeout(commitTimerRef.current);
          commitTimerRef.current = null;
        }
        const original = originalRef.current;
        localRef.current = original;
        setLocal(original);
        if (original !== externalRef.current) {
          onChangeRef.current(original);
        }
        event.currentTarget.blur();
      }
    },
  };

  if (multiline) {
    return <textarea {...sharedProps} rows={4} />;
  }
  const inputType =
    column.type === "number"
      ? "number"
      : column.type === "url"
        ? "url"
        : "text";
  return <input {...sharedProps} type={inputType} />;
}

function CellDateInput({
  value,
  onChange,
}: {
  value: DataCellValue | undefined;
  onChange: (value: DataCellValue) => void;
}) {
  const text = value === undefined || value === null ? "" : String(value);
  const parsed = text ? dayjs(text) : null;
  return (
    <DatePicker
      className="db-cell-date"
      variant="borderless"
      size="small"
      allowClear
      format="YYYY-MM-DD"
      placeholder="选择日期"
      value={parsed && parsed.isValid() ? parsed : null}
      onChange={(date) => onChange(date ? date.format("YYYY-MM-DD") : "")}
    />
  );
}

function CellMultiSelect({
  column,
  value,
  onChange,
}: {
  column: DataColumn;
  value: DataCellValue | undefined;
  onChange: (value: DataCellValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = Array.isArray(value)
    ? value.map((item) => getOption(column, item)?.id ?? item).filter(Boolean)
    : [];
  const toggle = (optionId: string) => {
    onChange(
      selected.includes(optionId)
        ? selected.filter((item) => item !== optionId)
        : [...selected, optionId],
    );
  };
  const trigger = (
    <button
      type="button"
      className="db-multi-cell"
      onClick={() => setOpen(true)}
    >
      {selected.length ? (
        selected.slice(0, 2).map((optionId) => {
          const option = getOption(column, optionId);
          if (!option) return null;
          return (
            <span
              key={option.id}
              className="db-option-pill"
              style={{
                color: option.color,
                backgroundColor: `${option.color}18`,
              }}
            >
              {option.label}
            </span>
          );
        })
      ) : (
        <span className="db-cell-placeholder">选择</span>
      )}
      {selected.length > 2 && (
        <span className="db-more-count">+{selected.length - 2}</span>
      )}
    </button>
  );
  if (!open) return trigger;
  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) setOpen(false);
      }}
      trigger="click"
      placement="bottomLeft"
      arrow={false}
      content={
        <div className="db-multi-menu">
          {column.options.length ? (
            column.options.map((option) => (
              <div
                key={option.id}
                className="db-multi-option"
                onClick={() => toggle(option.id)}
              >
                <Checkbox
                  checked={selected.includes(option.id)}
                  onClick={(event) => event.stopPropagation()}
                  onChange={() => toggle(option.id)}
                />
                <i style={{ backgroundColor: option.color }} />
                <span>{option.label}</span>
              </div>
            ))
          ) : (
            <span className="db-multi-empty">请先在字段设置中添加选项</span>
          )}
        </div>
      }
    >
      {trigger}
    </Popover>
  );
}

function CellSelect({
  column,
  value,
  onChange,
}: {
  column: DataColumn;
  value: DataCellValue | undefined;
  onChange: (value: DataCellValue) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = getOption(column, value);
  if (!open) {
    return (
      <button
        type="button"
        className="db-cell-select-trigger"
        onClick={() => setOpen(true)}
      >
        {current ? (
          <span
            className="db-option-pill"
            style={{
              color: current.color,
              backgroundColor: `${current.color}18`,
            }}
          >
            {current.label}
          </span>
        ) : (
          <span className="db-cell-placeholder">选择</span>
        )}
      </button>
    );
  }
  return (
    <Select
      className="db-cell-select"
      variant="borderless"
      size="small"
      allowClear
      autoFocus
      open
      value={typeof value === "string" && value ? value : undefined}
      placeholder="选择"
      popupMatchSelectWidth={false}
      options={column.options.map((option) => ({
        value: option.id,
        label: (
          <span
            className="db-option-pill"
            style={{
              color: option.color,
              backgroundColor: `${option.color}18`,
            }}
          >
            {option.label}
          </span>
        ),
      }))}
      onChange={(next) => {
        onChange(next ?? "");
        setOpen(false);
      }}
      onOpenChange={(next) => {
        if (!next) setOpen(false);
      }}
    />
  );
}

function CellControl({
  column,
  value,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onRegisterCommit,
  multiline = false,
}: {
  column: DataColumn;
  value: DataCellValue | undefined;
  onChange: (value: DataCellValue) => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onRegisterCommit?: (handler: (() => void) | null) => void;
  multiline?: boolean;
}) {
  if (column.type === "checkbox") {
    return (
      <Checkbox
        className="db-cell-checkbox"
        checked={Boolean(value)}
        onChange={(event) => onChange(event.target.checked)}
      >
        {value ? "已完成" : ""}
      </Checkbox>
    );
  }
  if (column.type === "date") {
    return <CellDateInput value={value} onChange={onChange} />;
  }
  if (column.type === "select") {
    return <CellSelect column={column} value={value} onChange={onChange} />;
  }
  if (column.type === "multiSelect") {
    return (
      <CellMultiSelect column={column} value={value} onChange={onChange} />
    );
  }
  return (
    <CellTextInput
      column={column}
      value={value}
      onChange={onChange}
      onCompositionStart={onCompositionStart}
      onCompositionEnd={onCompositionEnd}
      onRegisterCommit={onRegisterCommit}
      multiline={multiline && column.type === "longText"}
    />
  );
}

function FieldEditorDialog({
  column,
  onClose,
  onSave,
  onRequestDelete,
}: {
  column: DataColumn | null;
  onClose: () => void;
  onSave: (column: DataColumn) => void;
  onRequestDelete?: () => void;
}) {
  const [name, setName] = useState(column?.name ?? "新字段");
  const [type, setType] = useState<DataColumnType>(column?.type ?? "text");
  const [options, setOptions] = useState<DataColumnOption[]>(
    () => column?.options ?? [],
  );
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    nameRef.current?.focus();
    nameRef.current?.select();
  }, []);

  const handleTypeChange = (nextType: DataColumnType) => {
    setType(nextType);
    if (
      (nextType === "select" || nextType === "multiSelect") &&
      options.length === 0
    ) {
      setOptions([
        { id: uid(), label: "选项一", color: OPTION_COLORS[1] },
        { id: uid(), label: "选项二", color: OPTION_COLORS[2] },
        { id: uid(), label: "选项三", color: OPTION_COLORS[3] },
      ]);
    }
  };

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入字段名称");
      return;
    }
    const isChoice = type === "select" || type === "multiSelect";
    const normalizedOptions = isChoice
      ? options
          .map((option, index) => ({
            id: option.id || uid(),
            label: option.label.trim(),
            color: option.color || OPTION_COLORS[index % OPTION_COLORS.length],
          }))
          .filter((option) => option.label)
      : [];
    if (isChoice && !normalizedOptions.length) {
      setError("单选/多选字段至少需要保留一个选项");
      return;
    }
    onSave({
      id: column?.id ?? uid(),
      name: trimmed,
      type,
      options: normalizedOptions,
      width: column?.width,
    });
  };

  return (
    <Modal
      title={column ? "编辑字段" : "添加字段"}
      subtitle="字段类型会决定每一行的输入方式，可在之后随时调整"
      onClose={onClose}
      size="small"
      className="db-field-modal"
      footer={
        <>
          {onRequestDelete && (
            <button
              type="button"
              className="button ghost danger-hover"
              onClick={onRequestDelete}
            >
              <Trash2 size={14} />
              删除字段
            </button>
          )}
          <span className="footer-spacer" />
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            onClick={submit}
          >
            <Check size={14} />
            保存字段
          </button>
        </>
      }
    >
      <div className="form-stack db-field-form">
        <label className="field">
          <span>字段名称</span>
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            maxLength={40}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                submit();
              }
            }}
          />
        </label>
        <label className="field">
          <span>字段类型</span>
          <div className="db-type-grid">
            {COLUMN_TYPES.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.value}
                  type="button"
                  className={cn(type === item.value && "active")}
                  onClick={() => handleTypeChange(item.value)}
                >
                  <Icon size={15} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </label>
        {(type === "select" || type === "multiSelect") && (
          <div className="field">
            <span>选项</span>
            <div className="db-option-editor-list">
              {options.map((option, index) => (
                <div key={option.id} className="db-option-editor-row">
                  <ColorPicker
                    className="db-option-color"
                    size="small"
                    value={option.color}
                    disabledAlpha
                    presets={[{ label: "推荐颜色", colors: OPTION_COLORS }]}
                    onChange={(event) =>
                      setOptions((items) =>
                        items.map((item) =>
                          item.id === option.id
                            ? { ...item, color: event.toHexString() }
                            : item,
                        ),
                      )
                    }
                  />
                  <input
                    value={option.label}
                    placeholder={`选项 ${index + 1}`}
                    onChange={(event) =>
                      setOptions((items) =>
                        items.map((item) =>
                          item.id === option.id
                            ? { ...item, label: event.target.value }
                            : item,
                        ),
                      )
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.nativeEvent.isComposing &&
                        event.keyCode !== 229
                      ) {
                        event.preventDefault();
                        submit();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="icon-button subtle danger-hover"
                    onClick={() =>
                      setOptions((items) =>
                        items.filter((item) => item.id !== option.id),
                      )
                    }
                    aria-label="删除选项"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="db-add-option"
                onClick={() =>
                  setOptions((items) => [
                    ...items,
                    {
                      id: uid(),
                      label: `选项 ${items.length + 1}`,
                      color: OPTION_COLORS[items.length % OPTION_COLORS.length],
                    },
                  ])
                }
              >
                <Plus size={14} />
                添加选项
              </button>
            </div>
          </div>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}

function RowDetailDialog({
  row,
  columns,
  onClose,
  onUpdate,
  onDelete,
  onCompositionStart,
  onCompositionEnd,
  onRegisterCommit,
}: {
  row: DataRow;
  columns: DataColumn[];
  onClose: () => void;
  onUpdate: (columnId: string, value: DataCellValue) => void;
  onDelete: () => void;
  onCompositionStart: () => void;
  onCompositionEnd: () => void;
  onRegisterCommit?: (handler: (() => void) | null) => void;
}) {
  return (
    <Modal
      title={rowDisplayTitle(row, columns)}
      subtitle="记录详情 · 修改会实时保存到本机"
      onClose={onClose}
      size="medium"
      className="db-row-modal"
      footer={
        <>
          <button
            type="button"
            className="button ghost danger-hover"
            onClick={onDelete}
          >
            <Trash2 size={14} />
            删除记录
          </button>
          <span className="footer-spacer" />
          <span className="db-row-updated">
            更新于 {formatDateTime(row.updatedAt)}
          </span>
          <button type="button" className="button primary" onClick={onClose}>
            完成
          </button>
        </>
      }
    >
      <div className="db-row-detail">
        {columns.map((column) => {
          const Icon = columnTypeMeta(column.type).icon;
          const value = row.cells[column.id];
          return (
            <div key={column.id} className="db-row-detail-field">
              <div className="db-row-detail-label">
                <Icon size={14} />
                <span>{column.name}</span>
              </div>
              <div className="db-row-detail-control">
                <CellControl
                  column={column}
                  value={value}
                  onChange={(next) => onUpdate(column.id, next)}
                  onCompositionStart={onCompositionStart}
                  onCompositionEnd={onCompositionEnd}
                  onRegisterCommit={onRegisterCommit}
                  multiline
                />
                {column.type === "url" &&
                  typeof value === "string" &&
                  /^https?:\/\//i.test(value) && (
                    <a
                      className="db-url-open"
                      href={value}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={14} />
                      打开
                    </a>
                  )}
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

function DatabaseEditor({
  table,
  backlinks,
  onOpenDocument,
  onDeleteRequest,
}: {
  table: DataTable;
  backlinks: DocumentSummary[];
  onOpenDocument: (id: string) => void;
  onDeleteRequest: () => void;
}) {
  const saveDataTable = useAppStore((state) => state.saveDataTable);
  const patchDataTableLocal = useAppStore((state) => state.patchDataTableLocal);
  const showToast = useAppStore((state) => state.showToast);
  const [draft, setDraft] = useState<DataTable>(() => cloneTable(table));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const revisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const composingRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const pendingCellCommitRef = useRef<(() => void) | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [search, setSearch] = useState("");
  const [filterColumnId, setFilterColumnId] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [groupColumnId, setGroupColumnId] = useState("");
  const [fieldDialog, setFieldDialog] = useState<{
    mode: "add" | "edit";
    columnId?: string;
  } | null>(null);
  const [confirmColumnId, setConfirmColumnId] = useState<string | null>(null);
  const [detailRowId, setDetailRowId] = useState<string | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);

  const selectColumns = useMemo(
    () => draft.columns.filter((column) => column.type === "select"),
    [draft.columns],
  );
  const filterableColumns = useMemo(
    () =>
      draft.columns.filter(
        (column) =>
          column.type === "select" || column.type === "multiSelect",
      ),
    [draft.columns],
  );

  useEffect(() => {
    if (!filterColumnId || !draft.columns.some((column) => column.id === filterColumnId)) {
      setFilterColumnId("");
      setFilterValue("");
    }
  }, [draft.columns, filterColumnId]);

  useEffect(() => {
    if (!filterColumnId || !filterValue) return;
    const column = draft.columns.find((item) => item.id === filterColumnId);
    if (!column || !column.options.some((option) => option.id === filterValue)) {
      setFilterValue("");
    }
  }, [draft.columns, filterColumnId, filterValue]);

  useEffect(() => {
    if (
      !groupColumnId ||
      !draft.columns.some(
        (column) => column.id === groupColumnId && column.type === "select",
      )
    ) {
      setGroupColumnId(selectColumns[0]?.id ?? "");
    }
  }, [draft.columns, groupColumnId, selectColumns]);

  const flushSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (composingRef.current) return;
    pendingCellCommitRef.current?.();
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    for (;;) {
      const targetRevision = revisionRef.current;
      if (targetRevision <= savedRevisionRef.current) return;
      if (inFlightRef.current) {
        await inFlightRef.current.catch(() => undefined);
        continue;
      }
      const snapshot = draftRef.current;
      let failed = false;
      const task = saveDataTable({
        id: snapshot.id,
        name: snapshot.name,
        description: snapshot.description,
        icon: snapshot.icon,
        columns: snapshot.columns,
        rows: snapshot.rows,
      })
        .then((saved) => {
          if (!saved) {
            failed = true;
            return;
          }
          savedRevisionRef.current = targetRevision;
        })
        .finally(() => {
          if (inFlightRef.current === task) inFlightRef.current = null;
        });
      inFlightRef.current = task;
      await task;
      if (failed) return;
    }
  }, [saveDataTable]);

  flushRef.current = flushSave;
  const registerPendingCellCommit = useCallback(
    (handler: (() => void) | null) => {
      pendingCellCommitRef.current = handler;
    },
    [],
  );

  const scheduleSave = useCallback(
    (immediate = false) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (composingRef.current) return;
      if (immediate) {
        void flushRef.current();
        return;
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void flushRef.current();
      }, 650);
    },
    [],
  );

  const commitDraft = useCallback(
    (next: DataTable, immediate = false) => {
      draftRef.current = next;
      setDraft(next);
      revisionRef.current += 1;
      patchDataTableLocal(next.id, {
        name: next.name,
        description: next.description,
        icon: next.icon,
        columns: next.columns,
        rows: next.rows,
      });
      scheduleSave(immediate);
    },
    [patchDataTableLocal, scheduleSave],
  );

  const beginComposition = useCallback(() => {
    composingRef.current = true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const endComposition = useCallback(() => {
    composingRef.current = false;
    if (revisionRef.current > savedRevisionRef.current) scheduleSave();
  }, [scheduleSave]);

  useEffect(() => {
    const unregister = registerPendingFlush(() => flushRef.current());
    return () => {
      unregister();
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (
        !composingRef.current &&
        useAppStore
          .getState()
          .dataTables.some((item) => item.id === table.id)
      ) {
        void flushRef.current();
      }
    };
  }, [table.id]);

  const updateRowCell = (
    rowId: string,
    columnId: string,
    value: DataCellValue,
    immediate = false,
  ) => {
    const current = draftRef.current;
    const next: DataTable = {
      ...current,
      rows: current.rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              cells: { ...row.cells, [columnId]: value },
              updatedAt: Date.now(),
            }
          : row,
      ),
    };
    commitDraft(next, immediate);
  };

  const addRow = (preset?: Record<string, DataCellValue>) => {
    const current = draftRef.current;
    const now = Date.now();
    const row: DataRow = {
      id: uid(),
      cells: Object.fromEntries(
        current.columns.map((column) => [
          column.id,
          preset && column.id in preset
            ? preset[column.id]
            : emptyCellValue(column.type),
        ]),
      ),
      createdAt: now,
      updatedAt: now,
    };
    commitDraft({ ...current, rows: [...current.rows, row] }, true);
  };

  const deleteRow = (rowId: string) => {
    const current = draftRef.current;
    commitDraft(
      { ...current, rows: current.rows.filter((row) => row.id !== rowId) },
      true,
    );
    if (detailRowId === rowId) setDetailRowId(null);
  };

  const saveColumn = (column: DataColumn) => {
    const current = draftRef.current;
    const existingColumn =
      current.columns.find((item) => item.id === column.id) ?? null;
    const exists = Boolean(existingColumn);
    const nextColumns = exists
      ? current.columns.map((item) => (item.id === column.id ? column : item))
      : [...current.columns, column];
    const nextRows = current.rows.map((row) => ({
      ...row,
      cells: {
        ...row.cells,
        [column.id]: coerceCellValue(
          column,
          row.cells[column.id],
          existingColumn,
        ),
      },
    }));
    commitDraft({ ...current, columns: nextColumns, rows: nextRows }, true);
    setFieldDialog(null);
  };

  const deleteColumn = (columnId: string) => {
    const current = draftRef.current;
    if (current.columns.length <= 1) {
      showToast("至少需要保留一个字段", "error");
      setConfirmColumnId(null);
      return;
    }
    const nextColumns = current.columns.filter((column) => column.id !== columnId);
    const nextRows = current.rows.map((row) => {
      const cells = { ...row.cells };
      delete cells[columnId];
      return { ...row, cells };
    });
    commitDraft({ ...current, columns: nextColumns, rows: nextRows }, true);
    setConfirmColumnId(null);
    setFieldDialog(null);
  };

  const filteredRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return draft.rows.filter((row) => {
      if (filterColumnId && filterValue) {
        const column = draft.columns.find((item) => item.id === filterColumnId);
        if (!column) return true;
        const value = row.cells[filterColumnId];
        if (column.type === "multiSelect") {
          if (!Array.isArray(value) || !value.includes(filterValue)) return false;
        } else if (value !== filterValue) {
          return false;
        }
      }
      if (!keyword) return true;
      return draft.columns
        .map((column) => formatCellValue(column, row.cells[column.id]))
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [draft.columns, draft.rows, filterColumnId, filterValue, search]);

  const filterColumn = draft.columns.find(
    (column) => column.id === filterColumnId,
  );
  const groupColumn =
    selectColumns.find((column) => column.id === groupColumnId) ??
    selectColumns[0] ??
    null;
  const kanbanGroups = useMemo(() => {
    if (!groupColumn) return [];
    const groups = [
      ...groupColumn.options.map((option) => ({
        id: option.id,
        label: option.label,
        color: option.color,
        rows: [] as DataRow[],
      })),
      { id: "__empty__", label: "未分组", color: "#8a8f8d", rows: [] as DataRow[] },
    ];
    const byId = new Map(groups.map((group) => [group.id, group]));
    for (const row of filteredRows) {
      const raw = row.cells[groupColumn.id];
      const option = getOption(groupColumn, raw);
      const target = option ? byId.get(option.id) : byId.get("__empty__");
      target?.rows.push(row);
    }
    return groups;
  }, [filteredRows, groupColumn]);

  const detailRow = detailRowId
    ? draft.rows.find((row) => row.id === detailRowId) ?? null
    : null;
  const editingColumn =
    fieldDialog?.mode === "edit" && fieldDialog.columnId
      ? draft.columns.find((column) => column.id === fieldDialog.columnId) ?? null
      : null;
  const totalWidth =
    58 +
    draft.columns.reduce(
      (sum, column) => sum + (column.width ?? 180),
      0,
    ) +
    96 +
    78;

  return (
    <div className="db-editor">
      <div className="db-editor-head">
        <div className="db-title-block">
          <div className="db-title-row">
            <span className="db-title-icon">
              <AppIcon name={draft.icon} size={19} />
            </span>
            <input
              className="db-title-input"
              value={draft.name}
              placeholder="未命名数据表"
              maxLength={60}
              spellCheck={false}
              onCompositionStart={beginComposition}
              onCompositionEnd={endComposition}
              onChange={(event) =>
                commitDraft({ ...draftRef.current, name: event.target.value })
              }
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          </div>
          <input
            className="db-description-input"
            value={draft.description}
            placeholder="添加数据表说明…"
            maxLength={160}
            spellCheck={false}
            onCompositionStart={beginComposition}
            onCompositionEnd={endComposition}
            onChange={(event) =>
              commitDraft({
                ...draftRef.current,
                description: event.target.value,
              })
            }
          />
        </div>
        <div className="db-editor-actions">
          <div className="db-view-switch" role="group" aria-label="视图切换">
            <button
              type="button"
              className={cn(viewMode === "table" && "active")}
              onClick={() => setViewMode("table")}
            >
              <Rows3 size={14} />
              表格
            </button>
            <button
              type="button"
              className={cn(viewMode === "kanban" && "active")}
              onClick={() => setViewMode("kanban")}
            >
              <LayoutGrid size={14} />
              看板
            </button>
          </div>
          <button
            type="button"
            className="icon-button subtle danger-hover"
            onClick={onDeleteRequest}
            title="删除数据表"
            aria-label="删除数据表"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <div className="db-context-bar">
        <div className="db-context-left">
          <div className="db-inline-search">
            <Input
              variant="borderless"
              size="small"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索记录"
              aria-label="搜索记录"
              spellCheck={false}
              prefix={<Search size={14} />}
              suffix={
                search ? (
                  <button
                    type="button"
                    className="db-inline-clear"
                    onClick={() => setSearch("")}
                    aria-label="清空搜索"
                  >
                    <X size={12} />
                  </button>
                ) : null
              }
            />
          </div>
          {filterableColumns.length > 0 && (
            <div className="db-filter-controls">
              <Filter size={14} />
              <Select
                className="db-filter-select"
                size="small"
                variant="borderless"
                value={filterColumnId || undefined}
                placeholder="筛选字段"
                aria-label="筛选字段"
                popupMatchSelectWidth={false}
                options={filterableColumns.map((column) => ({
                  value: column.id,
                  label: column.name,
                }))}
                onChange={(next) => {
                  setFilterColumnId(next ?? "");
                  setFilterValue("");
                }}
              />
              {filterColumn && (
                <Select
                  className="db-filter-select"
                  size="small"
                  variant="borderless"
                  value={filterValue || undefined}
                  placeholder="全部"
                  aria-label="筛选值"
                  popupMatchSelectWidth={false}
                  allowClear
                  options={filterColumn.options.map((option) => ({
                    value: option.id,
                    label: option.label,
                  }))}
                  onChange={(next) => setFilterValue(next ?? "")}
                />
              )}
              {(filterColumnId || filterValue) && (
                <button
                  type="button"
                  className="db-filter-clear"
                  onClick={() => {
                    setFilterColumnId("");
                    setFilterValue("");
                  }}
                >
                  清除
                </button>
              )}
            </div>
          )}
        </div>
        <div className="db-context-right">
          {viewMode === "kanban" && selectColumns.length > 0 && (
            <div className="db-group-select">
              <span>分组</span>
              <Select
                className="db-group-select-input"
                size="small"
                value={groupColumn?.id ?? undefined}
                popupMatchSelectWidth={false}
                options={selectColumns.map((column) => ({
                  value: column.id,
                  label: column.name,
                }))}
                onChange={(next) => setGroupColumnId(next ?? "")}
              />
            </div>
          )}
          <button
            type="button"
            className="button small"
            onClick={() => addRow()}
          >
            <Plus size={14} />
            添加记录
          </button>
          <button
            type="button"
            className="button small"
            onClick={() => setFieldDialog({ mode: "add" })}
          >
            <Plus size={14} />
            添加字段
          </button>
        </div>
      </div>

      {viewMode === "table" ? (
        <div className="db-view-area">
          <div className="db-table-scroll">
            <table className="db-table" style={{ minWidth: totalWidth }}>
              <thead>
                <tr>
                  <th className="db-row-index">#</th>
                  {draft.columns.map((column) => {
                    const Icon = columnTypeMeta(column.type).icon;
                    return (
                      <th
                        key={column.id}
                        style={{ width: column.width ?? 180 }}
                      >
                        <button
                          type="button"
                          className="db-column-header"
                          onClick={() =>
                            setFieldDialog({
                              mode: "edit",
                              columnId: column.id,
                            })
                          }
                          title="点击编辑字段"
                        >
                          <Icon size={13} />
                          <span>{column.name}</span>
                          <Pencil size={12} className="db-column-edit-icon" />
                        </button>
                      </th>
                    );
                  })}
                  <th className="db-column-add-head">
                    <button
                      type="button"
                      onClick={() => setFieldDialog({ mode: "add" })}
                    >
                      <Plus size={14} />
                      字段
                    </button>
                  </th>
                  <th className="db-row-actions-head" />
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, rowIndex) => (
                  <tr key={row.id}>
                    <td className="db-row-index">{rowIndex + 1}</td>
                    {draft.columns.map((column) => (
                      <td
                        key={column.id}
                        style={{ width: column.width ?? 180 }}
                      >
                        <CellControl
                          column={column}
                          value={row.cells[column.id]}
                          onChange={(value) =>
                            updateRowCell(row.id, column.id, value)
                          }
                          onCompositionStart={beginComposition}
                          onCompositionEnd={endComposition}
                          onRegisterCommit={registerPendingCellCommit}
                        />
                      </td>
                    ))}
                    <td className="db-row-open-cell">
                      <button
                        type="button"
                        className="icon-button subtle"
                        onClick={() => setDetailRowId(row.id)}
                        title="展开记录"
                        aria-label="展开记录"
                      >
                        <Maximize2 size={14} />
                      </button>
                    </td>
                    <td className="db-row-delete-cell">
                      <button
                        type="button"
                        className="icon-button subtle danger-hover"
                        onClick={() => deleteRow(row.id)}
                        title="删除记录"
                        aria-label="删除记录"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {!filteredRows.length && (
                  <tr>
                    <td
                      className="db-table-empty"
                      colSpan={draft.columns.length + 3}
                    >
                      {draft.rows.length
                        ? "没有匹配当前搜索或筛选条件的记录"
                        : "还没有记录，点击下方按钮添加第一条"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="db-table-footer">
            <button
              type="button"
              className="db-add-row"
            onClick={() => addRow()}
            >
              <Plus size={15} />
              新建记录
            </button>
            <span>
              {filteredRows.length} / {draft.rows.length} 条记录 ·{" "}
              {draft.columns.length} 个字段
            </span>
          </div>
        </div>
      ) : (
        <div className="db-view-area db-kanban-area">
          {groupColumn ? (
            <div className="db-kanban-board">
              {kanbanGroups.map((group) => (
                <section
                  key={group.id}
                  className={cn(
                    "db-kanban-column",
                    dragOverGroup === group.id && "is-drag-over",
                  )}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverGroup(group.id);
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                      setDragOverGroup((current) =>
                        current === group.id ? null : current,
                      );
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const rowId =
                      dragRowId || event.dataTransfer.getData("text/plain");
                    setDragOverGroup(null);
                    setDragRowId(null);
                    if (!rowId || !groupColumn) return;
                    updateRowCell(
                      rowId,
                      groupColumn.id,
                      group.id === "__empty__" ? "" : group.id,
                      true,
                    );
                  }}
                >
                  <header className="db-kanban-column-head">
                    <span className="db-kanban-title">
                      <i style={{ backgroundColor: group.color }} />
                      <strong>{group.label}</strong>
                      <em>{group.rows.length}</em>
                    </span>
                    <span className="db-kanban-color" style={{ color: group.color }}>
                      {groupColorLabel(group.color)}
                    </span>
                  </header>
                  <div className="db-kanban-cards">
                    {group.rows.map((row) => {
                      const titleColumn =
                        draft.columns.find((column) => column.type === "text") ??
                        draft.columns[0];
                      const extraColumns = draft.columns
                        .filter(
                          (column) =>
                            column.id !== titleColumn?.id &&
                            column.id !== groupColumn.id,
                        )
                        .slice(0, 3);
                      return (
                        <article
                          key={row.id}
                          className="db-kanban-card"
                          draggable
                          onDragStart={(event) => {
                            setDragRowId(row.id);
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", row.id);
                          }}
                          onDragEnd={() => {
                            setDragRowId(null);
                            setDragOverGroup(null);
                          }}
                          onClick={() => setDetailRowId(row.id)}
                        >
                          <div className="db-kanban-card-title">
                            <strong>{rowDisplayTitle(row, draft.columns)}</strong>
                            <Maximize2 size={13} />
                          </div>
                          <div className="db-kanban-card-fields">
                            {extraColumns.map((column) => {
                              const display = formatCellValue(
                                column,
                                row.cells[column.id],
                              );
                              if (!display) return null;
                              if (
                                column.type === "select" &&
                                typeof row.cells[column.id] === "string"
                              ) {
                                const option = getOption(
                                  column,
                                  row.cells[column.id],
                                );
                                if (option) {
                                  return (
                                    <span
                                      key={column.id}
                                      className="db-option-pill"
                                      style={{
                                        color: option.color,
                                        backgroundColor: `${option.color}18`,
                                      }}
                                    >
                                      {option.label}
                                    </span>
                                  );
                                }
                              }
                              return (
                                <span key={column.id} className="db-card-meta">
                                  <em>{column.name}</em>
                                  <span>{makeExcerpt(display, 40)}</span>
                                </span>
                              );
                            })}
                          </div>
                        </article>
                      );
                    })}
                    {!group.rows.length && (
                      <div className="db-kanban-empty">拖动卡片到这里</div>
                    )}
                    <button
                      type="button"
                      className="db-kanban-add"
                      onClick={() => {
                        addRow(
                          group.id === "__empty__"
                            ? undefined
                            : { [groupColumn.id]: group.id },
                        );
                      }}
                    >
                      <Plus size={14} />
                      新建记录
                    </button>
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="db-kanban-needs-select">
              <ListChecks size={25} />
              <strong>看板需要单选字段</strong>
              <p>添加一个“单选”字段后，就可以按状态拖拽分组。</p>
              <button
                type="button"
                className="button primary"
                onClick={() => setFieldDialog({ mode: "add" })}
              >
                <Plus size={15} />
                添加单选字段
              </button>
            </div>
          )}
        </div>
      )}

      {backlinks.length > 0 && (
        <section className="reference-backlinks database-backlinks">
          <h4>
            <Link2 size={13} />
            被引用于
            <span>{backlinks.length}</span>
          </h4>
          <div className="doc-links-list">
            {backlinks.map((doc) => (
              <button
                key={doc.id}
                type="button"
                className="doc-link-item"
                onClick={() => onOpenDocument(doc.id)}
              >
                <span className="doc-link-item-icon backlink">
                  <FileText size={15} />
                </span>
                <span className="doc-link-item-copy">
                  <strong>{doc.title || "无标题文档"}</strong>
                  <small>{doc.bookName}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {fieldDialog && (
        <FieldEditorDialog
          column={editingColumn}
          onClose={() => setFieldDialog(null)}
          onSave={saveColumn}
          onRequestDelete={
            editingColumn
              ? () => setConfirmColumnId(editingColumn.id)
              : undefined
          }
        />
      )}
      {confirmColumnId && (
        <ConfirmDialog
          title="删除这个字段？"
          message="该字段下所有记录的值会一并删除，此操作无法撤销。"
          confirmLabel="删除字段"
          tone="danger"
          onCancel={() => setConfirmColumnId(null)}
          onConfirm={() => deleteColumn(confirmColumnId)}
        />
      )}
      {detailRow && (
        <RowDetailDialog
          row={detailRow}
          columns={draft.columns}
          onClose={() => setDetailRowId(null)}
          onUpdate={(columnId, value) =>
            updateRowCell(detailRow.id, columnId, value)
          }
          onDelete={() => deleteRow(detailRow.id)}
          onCompositionStart={beginComposition}
          onCompositionEnd={endComposition}
          onRegisterCommit={registerPendingCellCommit}
        />
      )}
    </div>
  );
}

function groupColorLabel(color: string) {
  const map: Record<string, string> = {
    "#8a8f8d": "灰",
    "#3370ff": "蓝",
    "#00a870": "绿",
    "#ed740c": "橙",
    "#df2a3f": "红",
    "#7e45e8": "紫",
    "#0b7dda": "青",
    "#e93d82": "粉",
  };
  return map[color.toLowerCase()] ?? "色";
}

export function DatabaseView() {
  const dataTables = useAppStore((state) => state.dataTables);
  const documents = useAppStore((state) => state.documents);
  const links = useAppStore((state) => state.links);
  const openDocument = useAppStore((state) => state.openDocument);
  const selectedDataTableId = useAppStore((state) => state.selectedDataTableId);
  const setSelectedDataTable = useAppStore((state) => state.setSelectedDataTable);
  const createDataTable = useAppStore((state) => state.createDataTable);
  const deleteDataTable = useAppStore((state) => state.deleteDataTable);
  const showToast = useAppStore((state) => state.showToast);
  const setOverlay = useAppStore((state) => state.setOverlay);
  const navigation = useAppStore((state) => state.navigation);
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<DataTable | null>(null);
  const viewReady = useViewReady();

  useEffect(() => {
    if (
      navigation.type === "databases" &&
      navigation.tableId &&
      navigation.tableId !== selectedDataTableId &&
      dataTables.some((table) => table.id === navigation.tableId)
    ) {
      setSelectedDataTable(navigation.tableId);
      return;
    }
    if (dataTables.some((table) => table.id === selectedDataTableId)) return;
    setSelectedDataTable(dataTables[0]?.id ?? null);
  }, [
    dataTables,
    navigation,
    selectedDataTableId,
    setSelectedDataTable,
  ]);

  const filteredTables = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return dataTables;
    return dataTables.filter((table) =>
      `${table.name} ${table.description}`.toLowerCase().includes(keyword),
    );
  }, [dataTables, query]);

  const selectedTable =
    dataTables.find((table) => table.id === selectedDataTableId) ?? null;
  const tableBacklinks = useMemo(() => {
    if (!selectedTable) return [];
    const sourceIds = new Set(
      links
        .filter(
          (link) =>
            link.targetType === "database" &&
            link.targetId === selectedTable.id,
        )
        .map((link) => link.sourceDocId),
    );
    return documents.filter(
      (doc) => sourceIds.has(doc.id) && !doc.isDeleted,
    );
  }, [documents, links, selectedTable]);

  const handleCreate = async () => {
    await flushPendingEditors();
    const table = await createDataTable({ name: "未命名数据表" });
    if (!table) return;
    setQuery("");
    setSelectedDataTable(table.id);
    showToast("数据表已创建", "success");
  };

  const handleSelectTable = (id: string) => {
    if (id === selectedDataTableId) return;
    void flushPendingEditors().finally(() => setSelectedDataTable(id));
  };

  return (
    <div className="database-view">
      <header className="document-topbar database-topbar">
        <div className="topbar-left">
          <Database size={16} />
          <span className="library-topbar-title">多维表格</span>
          <span className="topbar-count">{dataTables.length}</span>
        </div>
        <div className="database-topbar-actions">
          <span className="database-topbar-hint">
            用字段、筛选和看板管理系统化内容
          </span>
          <button
            type="button"
            className="button small"
            onClick={() => setOverlay("templates")}
          >
            <FilePlus2 size={14} />
            从模板创建
          </button>
          <button
            type="button"
            className="button primary small"
            onClick={() => void handleCreate()}
          >
            <Plus size={14} />
            新建数据表
          </button>
        </div>
      </header>

      <div className="database-workspace">
        <aside className="database-list-panel">
          <div className="database-list-heading">
            <div>
              <strong>全部数据表</strong>
              <span>{filteredTables.length} 张</span>
            </div>
            <button
              type="button"
              className="button primary small"
              onClick={() => void handleCreate()}
            >
              <Plus size={14} />
              新建
            </button>
          </div>
          <div className="database-search">
            <Input
              variant="borderless"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索数据表"
              aria-label="搜索数据表"
              spellCheck={false}
              prefix={<Search size={15} />}
              allowClear
            />
          </div>
          <div className="database-list">
            {filteredTables.map((table) => {
              const active = table.id === selectedDataTableId;
              return (
                <button
                  key={table.id}
                  type="button"
                  className={cn("database-list-item", active && "active")}
                  onClick={() => handleSelectTable(table.id)}
                >
                  <span
                    className="database-list-icon"
                    style={{ color: active ? "var(--brand-hover)" : undefined }}
                  >
                    <AppIcon name={table.icon} size={17} />
                  </span>
                  <span className="database-list-copy">
                    <strong>{table.name || "未命名数据表"}</strong>
                    <small>
                      {table.rows.length} 条记录 · {table.columns.length} 个字段
                    </small>
                  </span>
                  {active && <ChevronDown size={13} className="database-list-arrow" />}
                </button>
              );
            })}
            {!filteredTables.length && (
              <div className="database-list-empty">
                <Search size={20} />
                <span>没有匹配的数据表</span>
              </div>
            )}
          </div>
          <button
            type="button"
            className="database-template-entry"
            onClick={() => setOverlay("templates")}
          >
            <FilePlus2 size={15} />
            <span>
              <strong>模板库</strong>
              <small>内容日历、任务追踪、读书清单</small>
            </span>
          </button>
        </aside>

        <main className="database-main-panel">
          {selectedTable ? (
            viewReady ? (
              <motion.div
                className="view-content-reveal"
                variants={revealVariants}
                initial="initial"
                animate="animate"
              >
                <DatabaseEditor
                  key={selectedTable.id}
                  table={selectedTable}
                  backlinks={tableBacklinks}
                  onOpenDocument={(id) => void openDocument(id)}
                  onDeleteRequest={() => setConfirmDelete(selectedTable)}
                />
              </motion.div>
            ) : (
              <DatabaseEditorSkeleton />
            )
          ) : (
            <div className="database-empty-state">
              <div className="empty-state-icon">
                <Table2 size={26} />
              </div>
              <h2>用一张多维表格管理结构化内容</h2>
              <p>支持文本、数字、单选、多选、日期、复选框和链接字段，也可切换为看板。</p>
              <button
                type="button"
                className="button primary"
                onClick={() => void handleCreate()}
              >
                <Plus size={15} />
                新建数据表
              </button>
            </div>
          )}
        </main>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={`删除数据表“${confirmDelete.name}”？`}
          message="表中的字段和全部记录都会从本机移除，此操作无法撤销。"
          confirmLabel="删除数据表"
          tone="danger"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            void deleteDataTable(target.id);
          }}
        />
      )}
    </div>
  );
}
