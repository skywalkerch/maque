import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Input,
  Select,
  Switch,
  Tag,
  Tooltip,
} from "antd";
import {
  ApiOutlined,
  DeleteOutlined,
  DownOutlined,
  ExperimentOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { invalidateMcpCache } from "../../lib/agent/runtime";
import {
  listMcpTools,
  type McpToolDescriptor,
} from "../../lib/agent/mcp";
import { uid } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import type { McpServerConfig } from "../../types";

interface TestState {
  loading: boolean;
  tools?: McpToolDescriptor[];
  error?: string;
}

function createMcpServer(transport: McpServerConfig["transport"]): McpServerConfig {
  return {
    id: `mcp-${uid()}`,
    name: transport === "http" ? "HTTP MCP 服务" : "本地进程 MCP 服务",
    transport,
    url: "",
    command: "",
    args: [],
    headers: {},
    env: {},
    enabled: true,
  };
}

function formatHeaders(headers: Record<string, string>) {
  return Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
}

function formatEnv(env: Record<string, string>) {
  return Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function parseKeyValueLines(text: string, separator: ":" | "=") {
  const result: Record<string, string> = {};
  text.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const index = trimmed.indexOf(separator);
    if (index <= 0) return;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (key && value) result[key] = value;
  });
  return result;
}

function parseArgs(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function McpServerCard(props: {
  server: McpServerConfig;
  expanded: boolean;
  test?: TestState;
  onToggle: () => void;
  onPersist: (patch: Partial<McpServerConfig>) => void;
  onRemove: () => void;
  onTest: (draft: McpServerConfig) => void;
}) {
  const { server, expanded, test, onToggle, onPersist, onRemove, onTest } =
    props;
  const [name, setName] = useState(server.name);
  const [url, setUrl] = useState(server.url);
  const [command, setCommand] = useState(server.command);
  const [argsText, setArgsText] = useState(server.args.join("\n"));
  const [headersText, setHeadersText] = useState(formatHeaders(server.headers));
  const [envText, setEnvText] = useState(formatEnv(server.env));

  const buildDraft = (): McpServerConfig => ({
    ...server,
    name: name.trim() || "MCP 服务",
    url: url.trim(),
    command: command.trim(),
    args: parseArgs(argsText),
    headers: parseKeyValueLines(headersText, ":"),
    env: parseKeyValueLines(envText, "="),
  });

  return (
    <section
      className={`agent-provider-card agent-mcp-server-card ${
        expanded ? "expanded" : ""
      }`}
    >
      <header className="agent-provider-card-head" onClick={onToggle}>
        <div className="agent-provider-card-title">
          <span className="agent-provider-logo">
            <ApiOutlined />
          </span>
          <div>
            <strong>{name.trim() || "未命名 MCP 服务"}</strong>
            <small>
              {server.transport === "http"
                ? url || "尚未填写服务地址"
                : command || "尚未填写启动命令"}{" "}
              · {server.enabled ? "已启用" : "已停用"}
            </small>
          </div>
        </div>
        <div
          className="agent-provider-card-actions"
          onClick={(event) => event.stopPropagation()}
        >
          <Tag>{server.transport === "http" ? "HTTP" : "stdio"}</Tag>
          <Switch
            size="small"
            checked={server.enabled}
            onChange={(checked) => onPersist({ enabled: checked })}
            aria-label="启用 MCP 服务"
          />
          <Tooltip title="删除 MCP 服务">
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={onRemove}
            />
          </Tooltip>
          <Button
            type="text"
            size="small"
            icon={expanded ? <DownOutlined /> : <RightOutlined />}
            onClick={onToggle}
            aria-label={expanded ? "收起 MCP 配置" : "展开 MCP 配置"}
          />
        </div>
      </header>
      {expanded && (
        <div className="agent-provider-card-body">
          <div className="agent-form-grid">
            <label className="field">
              <span>显示名称</span>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() =>
                  onPersist({ name: name.trim() || "MCP 服务" })
                }
                placeholder="例如：文件系统 MCP"
              />
            </label>
            <label className="field">
              <span>连接方式</span>
              <Select
                value={server.transport}
                options={[
                  { value: "http", label: "Streamable HTTP" },
                  { value: "stdio", label: "本地进程 (stdio)" },
                ]}
                onChange={(value) =>
                  onPersist({
                    transport: value as McpServerConfig["transport"],
                  })
                }
              />
            </label>
          </div>
          {server.transport === "http" ? (
            <>
              <label className="field">
                <span>服务地址</span>
                <Input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  onBlur={() => onPersist({ url: url.trim() })}
                  placeholder="https://example.com/mcp"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>请求头（每行一个 Header: Value）</span>
                <Input.TextArea
                  value={headersText}
                  onChange={(event) => setHeadersText(event.target.value)}
                  onBlur={() =>
                    onPersist({
                      headers: parseKeyValueLines(headersText, ":"),
                    })
                  }
                  autoSize={{ minRows: 2, maxRows: 5 }}
                  placeholder={"Authorization: Bearer ...\nX-API-Key: ..."}
                  spellCheck={false}
                />
              </label>
            </>
          ) : (
            <>
              <label className="field">
                <span>启动命令</span>
                <Input
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  onBlur={() => onPersist({ command: command.trim() })}
                  placeholder="例如：bunx 或 C:\\tools\\mcp-server.exe"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>启动参数（每行一个参数）</span>
                <Input.TextArea
                  value={argsText}
                  onChange={(event) => setArgsText(event.target.value)}
                  onBlur={() => onPersist({ args: parseArgs(argsText) })}
                  autoSize={{ minRows: 2, maxRows: 5 }}
                  placeholder={"-y\n@modelcontextprotocol/server-filesystem\nD:\\workspace"}
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span>环境变量（每行一个 KEY=VALUE）</span>
                <Input.TextArea
                  value={envText}
                  onChange={(event) => setEnvText(event.target.value)}
                  onBlur={() =>
                    onPersist({ env: parseKeyValueLines(envText, "=") })
                  }
                  autoSize={{ minRows: 2, maxRows: 5 }}
                  placeholder={"API_KEY=..."}
                  spellCheck={false}
                />
              </label>
            </>
          )}
          <div className="agent-subsection-head">
            <div>
              <strong>连接测试</strong>
              <small>保存当前配置并调用 tools/list 发现可用工具</small>
            </div>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              loading={test?.loading}
              onClick={() => onTest(buildDraft())}
            >
              测试连接并发现工具
            </Button>
          </div>
          {test?.error && (
            <Alert
              type="error"
              showIcon
              message="连接失败"
              description={test.error}
            />
          )}
          {test?.tools && (
            <div className="agent-mcp-test-result">
              <strong>连接成功，发现 {test.tools.length} 个工具</strong>
              {test.tools.length ? (
                <div className="agent-mcp-tools">
                  {test.tools.map((tool) => (
                    <div key={tool.name} className="agent-mcp-tool">
                      <code>{tool.name}</code>
                      <span>{tool.description || tool.title}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span>该 MCP 服务当前没有暴露工具。</span>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function ExternalMcpPanel() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [servers, setServers] = useState<McpServerConfig[]>(
    settings.mcpServers,
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [tests, setTests] = useState<Record<string, TestState>>({});

  useEffect(() => {
    setServers(settings.mcpServers);
  }, [settings.mcpServers]);

  const commitServers = useCallback(
    (next: McpServerConfig[]) => {
      setServers(next);
      invalidateMcpCache();
      void updateSetting("mcpServers", next);
    },
    [updateSetting],
  );

  const persistServer = (id: string, patch: Partial<McpServerConfig>) => {
    commitServers(
      servers.map((server) =>
        server.id === id ? { ...server, ...patch } : server,
      ),
    );
  };

  const addServer = (transport: McpServerConfig["transport"]) => {
    const next = createMcpServer(transport);
    commitServers([...servers, next]);
    setExpandedId(next.id);
    showToast(
      transport === "http" ? "已添加 HTTP MCP 服务" : "已添加本地进程 MCP 服务",
      "success",
    );
  };

  const removeServer = (id: string) => {
    commitServers(servers.filter((server) => server.id !== id));
    if (expandedId === id) setExpandedId(null);
    setTests((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const testServer = async (draft: McpServerConfig) => {
    commitServers(
      servers.map((server) => (server.id === draft.id ? draft : server)),
    );
    setTests((current) => ({
      ...current,
      [draft.id]: { loading: true },
    }));
    try {
      const tools = await listMcpTools(draft);
      setTests((current) => ({
        ...current,
        [draft.id]: { loading: false, tools },
      }));
      showToast(`连接成功，发现 ${tools.length} 个工具`, "success");
    } catch (error) {
      setTests((current) => ({
        ...current,
        [draft.id]: {
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        },
      }));
    }
  };

  return (
    <>
      <div className="agent-settings-section-head">
        <div>
          <h3>外部 MCP 服务</h3>
          <p>
            让聊天窗口中的 Pi Agent
            调用外部工具（例如文件、搜索、浏览器等）。此处的服务由麻雀主动连接；如需让外部
            Agent 操作麻雀，请到「MCP 服务」设置页开启对外 MCP 服务。
          </p>
        </div>
        <div className="agent-mcp-add">
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => addServer("http")}
          >
            添加 HTTP
          </Button>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => addServer("stdio")}
          >
            添加本地进程
          </Button>
        </div>
      </div>
      {!servers.length ? (
        <div className="agent-settings-empty">
          <ApiOutlined />
          <span>
            还没有配置外部 MCP 服务。添加后，聊天中的 Pi Agent
            会自动发现并调用其工具。
          </span>
        </div>
      ) : (
        <div className="agent-provider-list">
          {servers.map((server) => (
            <McpServerCard
              key={server.id}
              server={server}
              expanded={expandedId === server.id}
              test={tests[server.id]}
              onToggle={() =>
                setExpandedId(expandedId === server.id ? null : server.id)
              }
              onPersist={(patch) => persistServer(server.id, patch)}
              onRemove={() => removeServer(server.id)}
              onTest={(draft) => void testServer(draft)}
            />
          ))}
        </div>
      )}
      <div className="agent-mcp-refresh-row">
        <Button
          size="small"
          icon={<ReloadOutlined />}
          onClick={() => {
            invalidateMcpCache();
            showToast("已清空 MCP 工具缓存，下次对话会重新发现工具", "success");
          }}
        >
          刷新工具缓存
        </Button>
      </div>
    </>
  );
}
