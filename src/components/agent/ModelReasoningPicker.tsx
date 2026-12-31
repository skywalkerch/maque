import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Input, Popover, type InputRef } from "antd";
import {
  CheckOutlined,
  DownOutlined,
  RobotOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { openAgentSettings } from "../../lib/agent/events";
import {
  listSelectableModels,
  type SelectableModel,
} from "../../lib/agent/providers";
import {
  REASONING_OPTIONS,
  reasoningLabel,
} from "../../lib/agent/reasoning";
import {
  formatBinding,
  resolveShortcuts,
  type ShortcutActionId,
} from "../../lib/shortcuts";
import type {
  AgentReasoningLevel,
  EditorSettings,
} from "../../types";

export function ModelReasoningPicker({
  open,
  onOpenChange,
  settings,
  onSelectModel,
  onSelectReasoning,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: EditorSettings;
  onSelectModel: (model: SelectableModel) => void;
  onSelectReasoning: (level: AgentReasoningLevel) => void;
}) {
  const [query, setQuery] = useState("");
  const [alignOffset, setAlignOffset] = useState(0);
  const inputRef = useRef<InputRef>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const models = useMemo(
    () => listSelectableModels(settings.modelProviders),
    [settings.modelProviders],
  );
  const selectedKey = useMemo(() => {
    if (settings.selectedModel) {
      const key = `${settings.selectedModel.providerId}::${settings.selectedModel.modelId}`;
      if (models.some((model) => model.key === key)) return key;
    }
    return models[0]?.key ?? "";
  }, [models, settings.selectedModel]);
  const selectedModel = models.find((model) => model.key === selectedKey) ?? null;
  const shortcuts = useMemo(
    () => resolveShortcuts(settings.shortcuts),
    [settings.shortcuts],
  );
  const filteredModels = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return models;
    return models.filter(
      (model) =>
        model.modelId.toLowerCase().includes(keyword) ||
        model.providerName.toLowerCase().includes(keyword),
    );
  }, [models, query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  const updateAlignment = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popupWidth = Math.min(510, window.innerWidth - 24);
    const desiredLeft = Math.max(
      12,
      Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 12),
    );
    setAlignOffset(Math.round(desiredLeft - rect.left));
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updateAlignment();
    window.addEventListener("resize", updateAlignment);
    return () => window.removeEventListener("resize", updateAlignment);
  }, [open, updateAlignment]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
      window.setTimeout(() => triggerRef.current?.focus(), 0);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onOpenChange, open]);

  const content = (
    <div className="agent-model-picker">
      <div className="agent-model-picker-column agent-model-picker-models">
        <Input
          ref={inputRef}
          className="agent-model-search"
          variant="borderless"
          size="small"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索模型…"
          prefix={<SearchOutlined />}
          allowClear
          aria-label="搜索模型"
        />
        <div className="agent-model-picker-list">
          {filteredModels.length ? (
            filteredModels.map((model) => {
              const index = models.findIndex((item) => item.key === model.key);
              const shortcut =
                index >= 0 && index < 5
                  ? shortcuts[`model${index + 1}` as ShortcutActionId]
                  : "";
              const active = model.key === selectedKey;
              return (
                <button
                  key={model.key}
                  type="button"
                  className={`agent-picker-model${active ? " is-active" : ""}`}
                  onClick={() => onSelectModel(model)}
                >
                  <span className="agent-picker-avatar">
                    {model.providerName.slice(0, 1).toUpperCase() || (
                      <RobotOutlined />
                    )}
                  </span>
                  <span className="agent-picker-model-copy">
                    <strong>{model.modelId}</strong>
                    <small>{model.providerName}</small>
                  </span>
                  {active && <CheckOutlined className="agent-picker-check" />}
                  {shortcut && (
                    <kbd className="agent-picker-shortcut">
                      {formatBinding(shortcut, true)}
                    </kbd>
                  )}
                </button>
              );
            })
          ) : (
            <div className="agent-picker-empty">
              <span>
                {models.length
                  ? "没有匹配的模型"
                  : "还没有可用模型，请先配置供应商"}
              </span>
              {!models.length && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    openAgentSettings("agent");
                  }}
                >
                  打开 Agent 设置
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="agent-model-picker-column agent-model-picker-reasoning">
        <div className="agent-picker-reasoning-head">
          <span>Reasoning</span>
          <strong title={selectedModel?.modelId}>
            {selectedModel?.modelId ?? "未选择模型"}
          </strong>
        </div>
        <div className="agent-picker-reasoning-list">
          {REASONING_OPTIONS.map((option) => {
            const active = settings.agentReasoning === option.value;
            return (
              <button
                key={option.value}
                type="button"
                className={`agent-picker-reasoning-item${active ? " is-active" : ""}`}
                onClick={() => onSelectReasoning(option.value)}
                aria-pressed={active}
              >
                <span className="agent-picker-reasoning-copy">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
                {active && <CheckOutlined className="agent-picker-check" />}
              </button>
            );
          })}
        </div>
        <div className="agent-picker-reasoning-foot">
          当前：{reasoningLabel(settings.agentReasoning)}
        </div>
      </div>
    </div>
  );

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      trigger="click"
      placement="topLeft"
      align={{ offset: [alignOffset, -4] }}
      autoAdjustOverflow={{ adjustX: 0, adjustY: 1 }}
      arrow={false}
      overlayClassName="agent-model-picker-overlay"
      content={content}
    >
      <button
        ref={triggerRef}
        type="button"
        className="agent-model-picker-trigger"
        aria-label="选择模型与思考强度"
        aria-expanded={open}
      >
        <RobotOutlined className="agent-picker-trigger-icon" />
        <span className="agent-picker-trigger-model">
          {selectedModel?.modelId ?? "选择模型"}
        </span>
        <span className="agent-picker-trigger-reasoning">
          {reasoningLabel(settings.agentReasoning)}
        </span>
        <DownOutlined
          className={`agent-picker-trigger-caret${open ? " is-open" : ""}`}
        />
      </button>
    </Popover>
  );
}
