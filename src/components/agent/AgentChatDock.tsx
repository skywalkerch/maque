import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Button, Tooltip } from "antd";
import { AnimatePresence, motion } from "motion/react";
import {
  CloseOutlined,
  DeleteOutlined,
  DoubleRightOutlined,
  DragOutlined,
  HistoryOutlined,
  LeftOutlined,
  MessageOutlined,
  PlusOutlined,
  RobotOutlined,
  SendOutlined,
  SettingOutlined,
  StopOutlined,
} from "@ant-design/icons";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { useAppStore } from "../../store/useAppStore";
import type { AgentReasoningLevel } from "../../types";
import {
  AGENT_CHAT_OPEN_EVENT,
  AGENT_CHAT_TOGGLE_EVENT,
  openAgentSettings,
} from "../../lib/agent/events";
import {
  listSelectableModels,
  type SelectableModel,
} from "../../lib/agent/providers";
import { reasoningLabel } from "../../lib/agent/reasoning";
import {
  createAgentSession,
  deriveSessionTitle,
  getAgentConfigurationIssue,
  loadActiveSessionId,
  loadAgentSessions,
  messageText,
  messageToolCalls,
  saveActiveSessionId,
  saveAgentSessions,
  startAgentTurn,
  type AgentSession,
  type LiveToolState,
} from "../../lib/agent/runtime";
import { formatBinding, shortcutFor } from "../../lib/shortcuts";
import { cn } from "../../lib/utils";
import {
  collapseVariants,
  dockVariants,
  drawerHandleVariants,
  listItemVariants,
  menuVariants,
} from "../../lib/motion";
import { ChatMarkdown } from "./ChatMarkdown";
import {
  ThinkingBlock,
  ToolActivityBlock,
  type ToolActivityItem,
} from "./ChatActivity";
import { ModelReasoningPicker } from "./ModelReasoningPicker";

const DOCK_OPEN_KEY = "maque-agent-dock-open";
const DOCK_POS_KEY = "maque-agent-dock-position";
const DOCK_WIDTH = 424;

interface DockPosition {
  x: number;
  y: number;
}

interface SlashCommand {
  id: string;
  command: string;
  label: string;
  description: string;
  icon: ReactNode;
}

function currentDockSize() {
  return {
    width: Math.min(DOCK_WIDTH, Math.max(280, window.innerWidth - 16)),
    height: Math.min(660, Math.max(240, window.innerHeight - 32)),
  };
}

function clampPosition(position: DockPosition): DockPosition {
  const size = currentDockSize();
  const maxX = Math.max(8, window.innerWidth - size.width - 8);
  const maxY = Math.max(8, window.innerHeight - size.height - 8);
  return {
    x: Math.max(8, Math.min(position.x, maxX)),
    y: Math.max(8, Math.min(position.y, maxY)),
  };
}

function defaultPosition() {
  const size = currentDockSize();
  return clampPosition({
    x: window.innerWidth - size.width - 20,
    y: Math.min(76, Math.max(8, Math.round((window.innerHeight - size.height) / 2))),
  });
}

function readDockOpen() {
  try {
    return window.localStorage.getItem(DOCK_OPEN_KEY) === "true";
  } catch {
    return false;
  }
}

function writeDockOpen(open: boolean) {
  try {
    window.localStorage.setItem(DOCK_OPEN_KEY, String(open));
  } catch {
    // Ignore storage errors.
  }
}

function readDockPosition(): DockPosition | null {
  try {
    const raw = window.localStorage.getItem(DOCK_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DockPosition>;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return null;
    return clampPosition({ x: parsed.x, y: parsed.y });
  } catch {
    return null;
  }
}

function writeDockPosition(position: DockPosition) {
  try {
    window.localStorage.setItem(DOCK_POS_KEY, JSON.stringify(position));
  } catch {
    // Ignore storage errors.
  }
}

function assistantBlocks(message: AgentMessage) {
  if (!("content" in message) || !Array.isArray(message.content)) {
    return { text: messageText(message), thinking: "" };
  }
  const textParts: string[] = [];
  const thinkingParts: string[] = [];
  for (const block of message.content) {
    if (!block || typeof block !== "object") continue;
    const record = block as unknown as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") {
      textParts.push(record.text);
    } else if (
      record.type === "thinking" &&
      typeof record.thinking === "string"
    ) {
      thinkingParts.push(record.thinking);
    }
  }
  return {
    text: textParts.join("\n"),
    thinking: thinkingParts.join("\n"),
  };
}

function buildToolItems(
  calls: ReturnType<typeof messageToolCalls>,
  results: Array<{ toolName: string; text: string; isError: boolean }>,
): ToolActivityItem[] {
  if (calls.length) {
    return calls.map((call, index) => {
      const result = results[index];
      return {
        id: call.id || `call-${index}`,
        name: call.name,
        status: result?.isError ? "error" : "done",
        arguments: call.arguments,
        detail: result?.text,
      };
    });
  }
  return results.map((result, index) => ({
    id: `result-${index}`,
    name: result.toolName,
    status: result.isError ? "error" : "done",
    detail: result.text,
  }));
}

function formatSessionTime(time: number) {
  const diff = Date.now() - time;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return new Date(time).toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
  });
}

export function AgentChatDock() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const [open, setOpen] = useState(readDockOpen);
  const openRef = useRef(open);
  openRef.current = open;
  const [position, setPosition] = useState<DockPosition>(
    () => readDockPosition() ?? defaultPosition(),
  );
  const [sessions, setSessions] = useState<AgentSession[]>(() => {
    const loaded = loadAgentSessions();
    return loaded.length ? loaded : [createAgentSession()];
  });
  const [activeId, setActiveId] = useState<string>(() => {
    const loaded = loadActiveSessionId();
    const list = loadAgentSessions();
    if (loaded && list.some((item) => item.id === loaded)) return loaded;
    return list[0]?.id ?? "";
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [liveText, setLiveText] = useState("");
  const [liveThinking, setLiveThinking] = useState("");
  const [liveTools, setLiveTools] = useState<LiveToolState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const abortRequestedRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    if (!activeId && sessions[0]) {
      setActiveId(sessions[0].id);
    }
  }, [activeId, sessions]);

  useEffect(() => {
    if (!sessions.some((item) => item.id === activeId) && sessions[0]) {
      setActiveId(sessions[0].id);
    }
  }, [activeId, sessions]);

  const activeSession =
    sessions.find((session) => session.id === activeId) ?? sessions[0] ?? null;

  const persistSessions = useCallback((next: AgentSession[]) => {
    const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    setSessions(sorted);
    saveAgentSessions(sorted);
  }, []);

  const updateActiveSession = useCallback(
    (updater: (session: AgentSession) => AgentSession) => {
      setSessions((current) => {
        const next = current.map((session) =>
          session.id === activeSession?.id ? updater(session) : session,
        );
        saveAgentSessions(next);
        return next;
      });
    },
    [activeSession?.id],
  );

  const configIssue = useMemo(
    () => getAgentConfigurationIssue(settings),
    [settings],
  );
  const toggleShortcut = shortcutFor(settings, "toggleAgent");
  const toggleShortcutLabel = formatBinding(toggleShortcut);
  const models = useMemo(
    () => listSelectableModels(settings.modelProviders),
    [settings.modelProviders],
  );

  const commands: SlashCommand[] = useMemo(
    () => [
      {
        id: "new",
        command: "/new",
        label: "新建对话",
        description: "创建一段全新的 Agent 会话",
        icon: <PlusOutlined />,
      },
      {
        id: "clear",
        command: "/clear",
        label: "清空当前对话",
        description: "保留会话但清除当前消息记录",
        icon: <DeleteOutlined />,
      },
      {
        id: "history",
        command: "/history",
        label: "历史会话",
        description: "查看并切换过往聊天记录",
        icon: <HistoryOutlined />,
      },
      {
        id: "model",
        command: "/model",
        label: "选择模型",
        description: "打开模型与思考强度选择面板",
        icon: <RobotOutlined />,
      },
      {
        id: "reasoning",
        command: "/reasoning",
        label: "思考强度",
        description: "调整当前模型的思考强度",
        icon: <SettingOutlined />,
      },
      {
        id: "skills",
        command: "/skills",
        label: "查看 Skills",
        description: "查看 ~/.agent 中的本地技能",
        icon: <SettingOutlined />,
      },
      {
        id: "mcp",
        command: "/mcp",
        label: "MCP 服务",
        description: "管理外部 MCP 连接与对外 MCP 服务",
        icon: <SettingOutlined />,
      },
      {
        id: "files",
        command: "/files",
        label: "文件权限",
        description: "查看当前文件访问范围与写入权限",
        icon: <SettingOutlined />,
      },
      {
        id: "settings",
        command: "/settings",
        label: "打开 Agent 设置",
        description: "配置供应商、API Key、模型和 Skills",
        icon: <SettingOutlined />,
      },
      {
        id: "help",
        command: "/help",
        label: "命令帮助",
        description: "显示可用斜杠命令说明",
        icon: <MessageOutlined />,
      },
    ],
    [],
  );

  const slashOpen = open && input.startsWith("/") && !input.includes("\n");
  const slashQuery = slashOpen ? input.slice(1).trim().toLowerCase() : "";
  const filteredCommands = slashOpen
    ? commands.filter(
        (item) =>
          !slashQuery ||
          item.command.slice(1).includes(slashQuery) ||
          item.label.toLowerCase().includes(slashQuery) ||
          item.description.toLowerCase().includes(slashQuery),
      )
    : [];
  const [commandIndex, setCommandIndex] = useState(0);

  useEffect(() => {
    setCommandIndex(0);
  }, [slashQuery, slashOpen]);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ prefill?: string }>).detail;
      setOpen(true);
      openRef.current = true;
      writeDockOpen(true);
      setPickerOpen(false);
      if (detail?.prefill) {
        setInput((current) =>
          current.trim()
            ? `${current.trimEnd()}\n${detail.prefill}`
            : String(detail.prefill),
        );
      }
      window.setTimeout(() => inputRef.current?.focus(), 60);
    };
    window.addEventListener(AGENT_CHAT_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(AGENT_CHAT_OPEN_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    const handleToggle = () => {
      const next = !openRef.current;
      openRef.current = next;
      setOpen(next);
      writeDockOpen(next);
      setPickerOpen(false);
      if (next) {
        window.setTimeout(() => inputRef.current?.focus(), 90);
      }
    };
    window.addEventListener(AGENT_CHAT_TOGGLE_EVENT, handleToggle);
    return () =>
      window.removeEventListener(AGENT_CHAT_TOGGLE_EVENT, handleToggle);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setPosition((current) => clampPosition(current));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 168)}px`;
  }, [input, open]);

  useEffect(() => {
    if (!open) return;
    messagesEndRef.current?.scrollIntoView({ block: "end" });
  }, [open, activeSession?.messages, liveText, liveThinking, liveTools, error]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, activeId]);

  const createNewSession = useCallback(() => {
    if (running) abortRef.current?.();
    const next = createAgentSession();
    const merged = [next, ...sessions];
    persistSessions(merged);
    setActiveId(next.id);
    saveActiveSessionId(next.id);
    setHistoryOpen(false);
    setPickerOpen(false);
    setError(null);
    setNotice(null);
    setInput("");
  }, [persistSessions, running, sessions]);

  const selectSession = (id: string) => {
    if (running) abortRef.current?.();
    setActiveId(id);
    saveActiveSessionId(id);
    setHistoryOpen(false);
    setError(null);
    setNotice(null);
    setLiveText("");
    setLiveThinking("");
    setLiveTools([]);
  };

  const deleteSession = (id: string) => {
    const next = sessions.filter((session) => session.id !== id);
    if (!next.length) {
      const fresh = createAgentSession();
      persistSessions([fresh]);
      setActiveId(fresh.id);
      saveActiveSessionId(fresh.id);
      return;
    }
    persistSessions(next);
    if (id === activeId) {
      setActiveId(next[0].id);
      saveActiveSessionId(next[0].id);
    }
  };

  const executeCommand = (command: SlashCommand) => {
    setInput("");
    setNotice(null);
    switch (command.id) {
      case "new":
        createNewSession();
        break;
      case "clear":
        updateActiveSession((session) => ({
          ...session,
          title: "新对话",
          messages: [],
          updatedAt: Date.now(),
        }));
        setError(null);
        setLiveText("");
        setLiveThinking("");
        setLiveTools([]);
        break;
      case "history":
        setHistoryOpen(true);
        break;
      case "model":
      case "reasoning":
        setPickerOpen(true);
        break;
      case "skills":
        openAgentSettings("agent");
        break;
      case "mcp":
        openAgentSettings("mcp");
        break;
      case "files":
        openAgentSettings("agent");
        break;
      case "settings":
        openAgentSettings("agent");
        break;
      case "help":
        setNotice(
          `可用命令：${commands.map((item) => item.command).join("、")}。直接输入问题即可让助手操作文档、画板、小记和本地文件。`,
        );
        break;
      default:
        break;
    }
  };

  const sendMessage = async () => {
    const prompt = input.trim();
    if (!prompt || running || !activeSession) return;
    setInput("");
    setPickerOpen(false);
    setError(null);
    setNotice(null);
    setRunning(true);
    setLiveText("");
    setLiveThinking("");
    setLiveTools([]);
    abortRequestedRef.current = false;
    const handle = startAgentTurn(
      {
        messages: activeSession.messages,
        prompt,
      },
      {
        onText: (_delta, fullText) => setLiveText(fullText),
        onThinking: (delta) =>
          setLiveThinking((current) => current + delta),
        onToolStart: (tool) =>
          setLiveTools((current) => [...current, tool]),
        onToolEnd: (tool) =>
          setLiveTools((current) =>
            current.map((item) => (item.id === tool.id ? tool : item)),
          ),
      },
    );
    abortRef.current = handle.abort;
    const result = await handle.promise;
    abortRef.current = null;
    setRunning(false);
    setLiveText("");
    setLiveThinking("");
    setLiveTools([]);
    if (result.error && !abortRequestedRef.current) {
      setError(result.error);
    }
    if (result.messages.length !== activeSession.messages.length) {
      updateActiveSession((session) => ({
        ...session,
        messages: result.messages,
        title:
          session.title === "新对话"
            ? deriveSessionTitle(result.messages)
            : session.title,
        updatedAt: Date.now(),
      }));
    }
  };

  const stopGeneration = () => {
    abortRequestedRef.current = true;
    abortRef.current?.();
  };

  const handleInputKeyDown = (
    event: ReactKeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (slashOpen && filteredCommands.length) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setCommandIndex((index) => (index + 1) % filteredCommands.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setCommandIndex(
          (index) =>
            (index - 1 + filteredCommands.length) % filteredCommands.length,
        );
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        executeCommand(
          filteredCommands[
            Math.min(commandIndex, filteredCommands.length - 1)
          ],
        );
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setInput("");
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    dragStateRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - position.x,
      offsetY: event.clientY - position.y,
    };
    const handleMove = (moveEvent: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== moveEvent.pointerId) return;
      setPosition(
        clampPosition({
          x: moveEvent.clientX - drag.offsetX,
          y: moveEvent.clientY - drag.offsetY,
        }),
      );
    };
    const handleUp = (upEvent: PointerEvent) => {
      if (dragStateRef.current?.pointerId !== upEvent.pointerId) return;
      dragStateRef.current = null;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      setPosition((current) => {
        writeDockPosition(current);
        return current;
      });
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const openDock = () => {
    setOpen(true);
    openRef.current = true;
    writeDockOpen(true);
    setPickerOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 90);
  };

  const hideDock = () => {
    setOpen(false);
    openRef.current = false;
    writeDockOpen(false);
    setPickerOpen(false);
  };

  const handleModelSelect = (model: SelectableModel) => {
    void updateSetting("selectedModel", {
      providerId: model.providerId,
      modelId: model.modelId,
    });
  };

  const handleReasoningSelect = (level: AgentReasoningLevel) => {
    void updateSetting("agentReasoning", level);
  };

  const visibleMessages = (activeSession?.messages ?? []).filter(
    (message) => message.role !== "system",
  );

  const currentModel = useMemo(() => {
    if (settings.selectedModel) {
      const key = `${settings.selectedModel.providerId}::${settings.selectedModel.modelId}`;
      const found = models.find((model) => model.key === key);
      if (found) return found;
    }
    return models[0] ?? null;
  }, [models, settings.selectedModel]);

  const renderedMessages: ReactNode[] = [];
  let renderKey = 0;
  const nextKey = () => `${activeId}-${renderKey++}`;
  for (let index = 0; index < visibleMessages.length; index += 1) {
    const message = visibleMessages[index];
    if (message.role === "user") {
      renderedMessages.push(
        <motion.div
          key={nextKey()}
          className="agent-message user"
          variants={listItemVariants}
          initial="initial"
          animate="animate"
        >
          <ChatMarkdown text={messageText(message)} />
        </motion.div>,
      );
      continue;
    }
    if (message.role === "assistant") {
      const { text, thinking } = assistantBlocks(message);
      const calls = messageToolCalls(message);
      const results: Array<{
        toolName: string;
        text: string;
        isError: boolean;
      }> = [];
      let cursor = index + 1;
      while (cursor < visibleMessages.length) {
        const result = visibleMessages[cursor];
        if (!result || result.role !== "toolResult") break;
        results.push({
          toolName: result.toolName ?? "tool",
          text: messageText(result),
          isError: Boolean(result.isError),
        });
        cursor += 1;
      }
      index = cursor - 1;
      const toolItems = buildToolItems(calls, results);
      if (!text.trim() && !thinking.trim() && !toolItems.length) continue;
      renderedMessages.push(
        <motion.div
          key={nextKey()}
          className="agent-message assistant"
          variants={listItemVariants}
          initial="initial"
          animate="animate"
        >
          {thinking.trim() && <ThinkingBlock text={thinking} />}
          {toolItems.length > 0 && <ToolActivityBlock items={toolItems} />}
          {text.trim() && <ChatMarkdown text={text} />}
        </motion.div>,
      );
      continue;
    }
    if (message.role === "toolResult") {
      const toolItems = buildToolItems([], [
        {
          toolName: message.toolName ?? "tool",
          text: messageText(message),
          isError: Boolean(message.isError),
        },
      ]);
      renderedMessages.push(
        <motion.div
          key={nextKey()}
          className="agent-message assistant"
          variants={listItemVariants}
          initial="initial"
          animate="animate"
        >
          <ToolActivityBlock items={toolItems} />
        </motion.div>,
      );
    }
  }

  const liveToolItems: ToolActivityItem[] = liveTools.map((tool) => ({
    id: tool.id,
    name: tool.name,
    label: tool.label,
    status: tool.status,
    detail: tool.detail,
  }));

  return (
    <>
      <div className="agent-drawer-anchor">
        <AnimatePresence initial={false}>
          {!open && (
            <motion.button
              key="agent-drawer-handle"
              type="button"
              className="agent-drawer-handle"
              onClick={openDock}
              aria-label="打开麻雀助手"
              title={`打开麻雀助手${
                toggleShortcutLabel ? `（${toggleShortcutLabel}）` : ""
              }`}
              variants={drawerHandleVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              whileHover={{ x: -9 }}
              whileTap={{ scale: 0.96 }}
            >
              <RobotOutlined />
              <LeftOutlined className="agent-drawer-arrow" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.section
            key="agent-dock"
            className="agent-chat-dock"
            style={{ left: position.x, top: position.y }}
            aria-label="麻雀助手"
            variants={dockVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <header className="agent-chat-header" onPointerDown={startDrag}>
              <div className="agent-chat-title">
                <span className="agent-chat-avatar">
                  <RobotOutlined />
                </span>
                <div>
                  <strong>麻雀助手</strong>
                  <small>
                    {running
                      ? "正在处理…"
                      : configIssue
                        ? "等待配置"
                        : currentModel
                          ? `${currentModel.modelId} · ${reasoningLabel(settings.agentReasoning)}`
                          : "本地工作区"}
                  </small>
                </div>
              </div>
              <div className="agent-chat-header-actions">
                <Tooltip title="拖动窗口">
                  <span className="agent-chat-drag-hint">
                    <DragOutlined />
                  </span>
                </Tooltip>
                <Tooltip title="新建对话">
                  <Button
                    type="text"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={createNewSession}
                    aria-label="新建对话"
                  />
                </Tooltip>
                <Tooltip title="历史对话">
                  <Button
                    type="text"
                    size="small"
                    icon={<HistoryOutlined />}
                    onClick={() => setHistoryOpen((value) => !value)}
                    aria-label="历史对话"
                  />
                </Tooltip>
                <Tooltip title="Agent 设置">
                  <Button
                    type="text"
                    size="small"
                    icon={<SettingOutlined />}
                    onClick={() => openAgentSettings("agent")}
                    aria-label="Agent 设置"
                  />
                </Tooltip>
                <Tooltip
                  title={`收起到右侧${
                    toggleShortcutLabel ? `（${toggleShortcutLabel}）` : ""
                  }`}
                >
                  <Button
                    type="text"
                    size="small"
                    icon={<DoubleRightOutlined />}
                    onClick={hideDock}
                    aria-label="收起助手"
                  />
                </Tooltip>
              </div>
            </header>

            <AnimatePresence initial={false}>
              {historyOpen && (
                <motion.div
                  key="agent-history"
                  className="agent-chat-history"
                  variants={collapseVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  <div className="agent-chat-history-head">
                    <strong>历史对话</strong>
                    <Button
                      type="text"
                      size="small"
                      icon={<CloseOutlined />}
                      onClick={() => setHistoryOpen(false)}
                      aria-label="关闭历史"
                    />
                  </div>
                  <div className="agent-chat-history-list">
                    {sessions.map((session) => (
                      <div
                        key={session.id}
                        className={cn(
                          "agent-chat-history-item",
                          session.id === activeSession?.id && "active",
                        )}
                      >
                        <button
                          type="button"
                          className="agent-chat-history-main"
                          onClick={() => selectSession(session.id)}
                        >
                          <strong>{session.title || "新对话"}</strong>
                          <small>
                            {session.messages.length} 条消息 ·{" "}
                            {formatSessionTime(session.updatedAt)}
                          </small>
                        </button>
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => deleteSession(session.id)}
                          aria-label="删除对话"
                        />
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="agent-chat-messages">
              {!visibleMessages.length && !running && (
                <div className="agent-chat-empty">
                  <span className="agent-chat-empty-icon">
                    <RobotOutlined />
                  </span>
                  <h3>让我帮你整理与创作</h3>
                  <p>
                    我可以直接读写文档、插入公式与图表、绘制导图和画板、记录小记，也可以按授权范围导入本地文件。
                  </p>
                  <div className="agent-chat-suggestions">
                    {[
                      "帮我总结当前文档并整理成待办",
                      "根据这段话生成一个思维导图",
                      "把这篇文档改得更简洁、层次更清晰",
                    ].map((text) => (
                      <button
                        key={text}
                        type="button"
                        onClick={() => {
                          setInput(text);
                          inputRef.current?.focus();
                        }}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                  {toggleShortcutLabel && (
                    <div className="agent-chat-empty-shortcut">
                      <kbd>{toggleShortcutLabel}</kbd>
                      <span>随时呼出或收起助手</span>
                    </div>
                  )}
                </div>
              )}
              {renderedMessages}
              {(running ||
                liveText ||
                liveThinking ||
                liveToolItems.length > 0) && (
                <motion.div
                  className="agent-message assistant live"
                  variants={listItemVariants}
                  initial="initial"
                  animate="animate"
                >
                  {liveThinking.trim() && (
                    <ThinkingBlock
                      text={liveThinking}
                      streaming={running && !liveText}
                    />
                  )}
                  {liveText && (
                    <ChatMarkdown text={liveText} streaming={running} />
                  )}
                  {liveToolItems.length > 0 && (
                    <ToolActivityBlock items={liveToolItems} />
                  )}
                  {!liveText &&
                    !liveThinking.trim() &&
                    !liveToolItems.length && (
                      <div className="agent-thinking">
                        <span />
                        <span />
                        <span />
                      </div>
                    )}
                </motion.div>
              )}
              {error && (
                <div className="agent-chat-error">
                  <span>{error}</span>
                  <Button
                    size="small"
                    onClick={() => openAgentSettings("agent")}
                  >
                    打开设置
                  </Button>
                </div>
              )}
              {notice && (
                <div className="agent-chat-notice">
                  <span>{notice}</span>
                  <Button
                    type="text"
                    size="small"
                    icon={<CloseOutlined />}
                    onClick={() => setNotice(null)}
                    aria-label="关闭提示"
                  />
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="agent-chat-composer">
              {configIssue && (
                <div className="agent-chat-config-warning">
                  <span>{configIssue}</span>
                  <Button
                    size="small"
                    type="primary"
                    onClick={() => openAgentSettings("agent")}
                  >
                    配置
                  </Button>
                </div>
              )}
              <div className="agent-chat-input-wrap">
                <AnimatePresence initial={false}>
                  {slashOpen && (
                    <motion.div
                      key="agent-commands"
                      className="agent-chat-command-menu"
                      role="listbox"
                      variants={menuVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                    >
                      {filteredCommands.length ? (
                        filteredCommands.map((command, index) => (
                          <button
                            key={command.id}
                            type="button"
                            role="option"
                            aria-selected={index === commandIndex}
                            className={cn(
                              "agent-chat-command-item",
                              index === commandIndex && "active",
                            )}
                            onMouseEnter={() => setCommandIndex(index)}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => executeCommand(command)}
                          >
                            <span className="agent-chat-command-icon">
                              {command.icon}
                            </span>
                            <span className="agent-chat-command-copy">
                              <strong>
                                {command.command}
                                <em>{command.label}</em>
                              </strong>
                              <small>{command.description}</small>
                            </span>
                          </button>
                        ))
                      ) : (
                        <div className="agent-chat-command-empty">
                          没有匹配的命令，输入 / 查看全部
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="向麻雀助手描述任务，输入 / 使用命令…"
                  rows={1}
                  spellCheck={false}
                  aria-label="向麻雀助手输入消息"
                />
                {running ? (
                  <Button
                    danger
                    shape="circle"
                    icon={<StopOutlined />}
                    onClick={stopGeneration}
                    aria-label="停止生成"
                  />
                ) : (
                  <Button
                    type="primary"
                    shape="circle"
                    icon={<SendOutlined />}
                    disabled={!input.trim()}
                    onClick={() => void sendMessage()}
                    aria-label="发送"
                  />
                )}
              </div>
              <div className="agent-chat-footer">
                <ModelReasoningPicker
                  open={pickerOpen}
                  onOpenChange={setPickerOpen}
                  settings={settings}
                  onSelectModel={handleModelSelect}
                  onSelectReasoning={handleReasoningSelect}
                />
                <span className="agent-chat-shortcut-hint">Enter 发送</span>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
