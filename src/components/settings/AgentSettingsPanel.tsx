import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Alert,
  Button,
  Collapse,
  Empty,
  Input,
  InputNumber,
  Modal as AntModal,
  Select,
  Switch,
  Tag,
  Tooltip,
} from "antd";
import {
  CheckOutlined,
  CopyOutlined,
  DeleteOutlined,
  EyeOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { api, isTauri } from "../../lib/api";
import {
  PROVIDER_PRESETS,
  createProviderConfig,
  fetchProviderModels,
  getProviderPreset,
} from "../../lib/agent/providers";
import { loadAgentSkills } from "../../lib/agent/skills";
import {
  listBuiltinCapabilities,
  type BuiltinCapabilityDescriptor,
} from "../../lib/agent/tools";
import {
  OUTBOUND_MCP_STATUS_EVENT,
  restartOutboundMcp,
} from "../../lib/agent/outboundMcp";
import { uid } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import type {
  AgentFileScope,
  AgentReasoningLevel,
  AgentSkill,
  ModelApiKind,
  ModelProviderConfig,
  ModelProviderPreset,
  OutboundMcpStatus,
  ProviderApiKey,
} from "../../types";
import { ConfirmDialog } from "../ui/Modal";
import { ExternalMcpPanel } from "./ExternalMcpPanel";
import { REASONING_OPTIONS } from "../../lib/agent/reasoning";

const API_OPTIONS: Array<{ value: ModelApiKind; label: string }> = [
  { value: "openai-completions", label: "OpenAI 兼容 / Chat Completions" },
  { value: "anthropic-messages", label: "Anthropic Messages" },
  { value: "google-generative-ai", label: "Google Generative AI" },
];

function providerModelsForSelect(providers: ModelProviderConfig[]) {
  return providers
    .filter((provider) => provider.enabled && provider.models.length)
    .map((provider) => ({
      label: provider.name,
      title: provider.name,
      options: provider.models.map((modelId) => ({
        value: `${provider.id}::${modelId}`,
        label: modelId,
      })),
    }));
}

function generateToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function AgentSettingsPanel() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [providers, setProviders] = useState<ModelProviderConfig[]>(
    settings.modelProviders,
  );
  const [expandedProvider, setExpandedProvider] = useState<string | null>(
    settings.modelProviders[0]?.id ?? null,
  );
  const [presetToAdd, setPresetToAdd] =
    useState<ModelProviderPreset>("openai");
  const [fetchingId, setFetchingId] = useState<string | null>(null);
  const [skills, setSkills] = useState<AgentSkill[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [viewingSkill, setViewingSkill] = useState<AgentSkill | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    "system-scope" | "write-access" | null
  >(null);

  useEffect(() => {
    setProviders(settings.modelProviders);
  }, [settings.modelProviders]);

  const refreshSkills = useCallback(async () => {
    setSkillsLoading(true);
    try {
      const loaded = await loadAgentSkills();
      setSkills(loaded);
    } finally {
      setSkillsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSkills();
  }, [refreshSkills]);

  const commitProviders = useCallback(
    (next: ModelProviderConfig[]) => {
      setProviders(next);
      void updateSetting("modelProviders", next);
      const current = settings.selectedModel;
      const currentProvider = current
        ? next.find((item) => item.id === current.providerId)
        : undefined;
      const currentValid =
        currentProvider?.enabled &&
        currentProvider.models.includes(current?.modelId ?? "");
      if (!currentValid) {
        const fallback =
          next.find((item) => item.enabled && item.models.length) ?? next[0];
        if (fallback?.models[0]) {
          void updateSetting("selectedModel", {
            providerId: fallback.id,
            modelId: fallback.models[0],
          });
        }
      }
    },
    [settings.selectedModel, updateSetting],
  );

  const updateProviderLocal = (
    id: string,
    patch: Partial<ModelProviderConfig>,
  ) => {
    setProviders((current) =>
      current.map((provider) =>
        provider.id === id ? { ...provider, ...patch } : provider,
      ),
    );
  };

  const updateProviderPersist = (
    id: string,
    patch: Partial<ModelProviderConfig>,
  ) => {
    const next = providers.map((provider) =>
      provider.id === id ? { ...provider, ...patch } : provider,
    );
    commitProviders(next);
  };

  const addProvider = () => {
    const next = createProviderConfig(presetToAdd);
    const list = [...providers, next];
    commitProviders(list);
    setExpandedProvider(next.id);
    showToast(`已添加 ${next.name}`, "success");
  };

  const removeProvider = (id: string) => {
    const list = providers.filter((provider) => provider.id !== id);
    commitProviders(list);
    if (expandedProvider === id) {
      setExpandedProvider(list[0]?.id ?? null);
    }
  };

  const fetchModels = async (provider: ModelProviderConfig) => {
    setFetchingId(provider.id);
    try {
      const models = await fetchProviderModels(provider);
      const next = providers.map((item) =>
        item.id === provider.id
          ? { ...item, models, fetchedAt: Date.now() }
          : item,
      );
      commitProviders(next);
      const selected = settings.selectedModel;
      if (
        !selected ||
        selected.providerId === provider.id ||
        !next.some(
          (item) =>
            item.id === selected.providerId &&
            item.enabled &&
            item.models.includes(selected.modelId),
        )
      ) {
        void updateSetting("selectedModel", {
          providerId: provider.id,
          modelId: models[0],
        });
      }
      showToast(`已获取 ${models.length} 个模型`, "success");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      setFetchingId(null);
    }
  };

  const addApiKey = (provider: ModelProviderConfig) => {
    const entry: ProviderApiKey = {
      id: `key-${uid()}`,
      label: `密钥 ${provider.apiKeys.length + 1}`,
      key: "",
    };
    updateProviderPersist(provider.id, {
      apiKeys: [...provider.apiKeys, entry],
      activeKeyId: provider.activeKeyId ?? entry.id,
    });
  };

  const updateApiKey = (
    provider: ModelProviderConfig,
    keyId: string,
    patch: Partial<ProviderApiKey>,
    persist = true,
  ) => {
    const apiKeys = provider.apiKeys.map((item) =>
      item.id === keyId ? { ...item, ...patch } : item,
    );
    if (persist) updateProviderPersist(provider.id, { apiKeys });
    else updateProviderLocal(provider.id, { apiKeys });
  };

  const removeApiKey = (provider: ModelProviderConfig, keyId: string) => {
    const apiKeys = provider.apiKeys.filter((item) => item.id !== keyId);
    updateProviderPersist(provider.id, {
      apiKeys,
      activeKeyId:
        provider.activeKeyId === keyId
          ? apiKeys[0]?.id ?? null
          : provider.activeKeyId,
    });
  };

  const selectedValue = settings.selectedModel
    ? `${settings.selectedModel.providerId}::${settings.selectedModel.modelId}`
    : undefined;
  const modelOptions = useMemo(
    () => providerModelsForSelect(providers),
    [providers],
  );

  const handleSelectedModelChange = (value: string) => {
    const [providerId, ...rest] = value.split("::");
    const modelId = rest.join("::");
    if (!providerId || !modelId) return;
    void updateSetting("selectedModel", { providerId, modelId });
  };

  const setScope = (scope: AgentFileScope) => {
    void updateSetting("agentFileScope", scope).then(() => {
      showToast(
        scope === "system" ? "已开启系统目录访问权限" : "已恢复为仅麻雀工作区",
        scope === "system" ? "default" : "success",
      );
    });
    setConfirmAction(null);
  };

  return (
    <div className="agent-settings">
      <div className="agent-settings-section-head">
        <div>
          <h3>模型供应商</h3>
          <p>
            支持多个供应商与多个 API Key，当前使用的 Key 可在同一供应商下切换。
          </p>
        </div>
      </div>
      <div className="agent-provider-add">
        <Select
          value={presetToAdd}
          options={PROVIDER_PRESETS.map((preset) => ({
            value: preset.id,
            label: preset.name,
          }))}
          onChange={(value) => setPresetToAdd(value as ModelProviderPreset)}
          style={{ minWidth: 200 }}
        />
        <Button type="primary" icon={<PlusOutlined />} onClick={addProvider}>
          添加供应商
        </Button>
      </div>

      {!providers.length && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="还没有模型供应商，先添加一个"
        />
      )}
      <div className="agent-provider-list">
        {providers.map((provider) => {
          const expanded = expandedProvider === provider.id;
          const preset = getProviderPreset(provider.preset);
          return (
            <section
              key={provider.id}
              className={`agent-provider-card ${expanded ? "expanded" : ""}`}
            >
              <header
                className="agent-provider-card-head"
                onClick={() =>
                  setExpandedProvider(expanded ? null : provider.id)
                }
              >
                <div className="agent-provider-card-title">
                  <span className="agent-provider-logo">
                    <ThunderboltOutlined />
                  </span>
                  <div>
                    <strong>{provider.name}</strong>
                    <small>
                      {preset.name} · {provider.models.length} 个模型 ·{" "}
                      {provider.apiKeys.length} 个密钥
                    </small>
                  </div>
                </div>
                <div
                  className="agent-provider-card-actions"
                  onClick={(event) => event.stopPropagation()}
                >
                  {!provider.enabled && <Tag>已停用</Tag>}
                  <Switch
                    size="small"
                    checked={provider.enabled}
                    onChange={(checked) =>
                      updateProviderPersist(provider.id, { enabled: checked })
                    }
                    aria-label="启用供应商"
                  />
                  <Tooltip title="删除供应商">
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => removeProvider(provider.id)}
                    />
                  </Tooltip>
                </div>
              </header>
              {expanded && (
                <div className="agent-provider-card-body">
                  <div className="agent-form-grid">
                    <label className="field">
                      <span>显示名称</span>
                      <Input
                        value={provider.name}
                        onChange={(event) =>
                          updateProviderLocal(provider.id, {
                            name: event.target.value,
                          })
                        }
                        onBlur={(event) =>
                          updateProviderPersist(provider.id, {
                            name:
                              event.target.value.trim() ||
                              getProviderPreset(provider.preset).name,
                          })
                        }
                      />
                    </label>
                    <label className="field">
                      <span>接口协议</span>
                      <Select
                        value={provider.api}
                        options={API_OPTIONS}
                        onChange={(value) =>
                          updateProviderPersist(provider.id, {
                            api: value as ModelApiKind,
                          })
                        }
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span>接口地址（Base URL）</span>
                    <Input
                      value={provider.baseUrl}
                      placeholder={preset.baseUrl || "https://example.com/v1"}
                      onChange={(event) =>
                        updateProviderLocal(provider.id, {
                          baseUrl: event.target.value,
                        })
                      }
                      onBlur={(event) =>
                        updateProviderPersist(provider.id, {
                          baseUrl: event.target.value.trim(),
                        })
                      }
                      spellCheck={false}
                    />
                    <small className="field-hint">
                      兼容接口会自动处理 /v1 和 /chat/completions 路径。
                    </small>
                  </label>

                  <div className="agent-subsection-head">
                    <div>
                      <strong>API Keys</strong>
                      <small>所有 Key 仅保存在本机 SQLite 中</small>
                    </div>
                    <Button
                      size="small"
                      icon={<KeyOutlined />}
                      onClick={() => addApiKey(provider)}
                    >
                      添加 Key
                    </Button>
                  </div>
                  {!provider.apiKeys.length && (
                    <div className="agent-inline-empty">
                      {preset.keyRequired
                        ? "该供应商需要 API Key，点击“添加 Key”填写。"
                        : "本机服务可不填 Key；需要鉴权时再添加。"}
                    </div>
                  )}
                  <div className="agent-key-list">
                    {provider.apiKeys.map((item) => {
                      const active = provider.activeKeyId === item.id;
                      return (
                        <div
                          key={item.id}
                          className={`agent-key-row ${active ? "active" : ""}`}
                        >
                          <Tooltip title={active ? "当前使用中" : "设为当前 Key"}>
                            <button
                              type="button"
                              className="agent-key-active"
                              onClick={() =>
                                updateProviderPersist(provider.id, {
                                  activeKeyId: item.id,
                                })
                              }
                              aria-label={active ? "当前使用中" : "设为当前 Key"}
                            >
                              {active && <CheckOutlined />}
                            </button>
                          </Tooltip>
                          <Input
                            size="small"
                            value={item.label}
                            placeholder="备注名称"
                            onChange={(event) =>
                              updateApiKey(
                                provider,
                                item.id,
                                { label: event.target.value },
                                false,
                              )
                            }
                            onBlur={(event) =>
                              updateApiKey(provider, item.id, {
                                label:
                                  event.target.value.trim() ||
                                  `密钥 ${provider.apiKeys.indexOf(item) + 1}`,
                              })
                            }
                          />
                          <Input.Password
                            size="small"
                            value={item.key}
                            placeholder="API Key"
                            visibilityToggle
                            iconRender={(visible) =>
                              visible ? <EyeOutlined /> : <KeyOutlined />
                            }
                            onChange={(event) =>
                              updateApiKey(
                                provider,
                                item.id,
                                { key: event.target.value },
                                false,
                              )
                            }
                            onBlur={(event) =>
                              updateApiKey(provider, item.id, {
                                key: event.target.value.trim(),
                              })
                            }
                          />
                          <Button
                            type="text"
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => removeApiKey(provider, item.id)}
                            aria-label="删除密钥"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="agent-subsection-head">
                    <div>
                      <strong>模型</strong>
                      <small>可自动获取，也可以手动输入模型 ID 后回车</small>
                    </div>
                    <Button
                      size="small"
                      icon={<ReloadOutlined />}
                      loading={fetchingId === provider.id}
                      onClick={() => void fetchModels(provider)}
                    >
                      获取模型
                    </Button>
                  </div>
                  <Select
                    mode="tags"
                    value={provider.models}
                    placeholder="输入模型 ID 后回车，或点击“获取模型”"
                    options={provider.models.map((modelId) => ({
                      value: modelId,
                      label: modelId,
                    }))}
                    onChange={(models) =>
                      updateProviderPersist(provider.id, {
                        models: Array.from(
                          new Set(
                            models.map((item) => String(item).trim()).filter(Boolean),
                          ),
                        ),
                      })
                    }
                    tokenSeparators={[",", "\n"]}
                    style={{ width: "100%" }}
                  />
                  {provider.fetchedAt && (
                    <small className="field-hint">
                      上次获取：{new Date(provider.fetchedAt).toLocaleString("zh-CN")}
                    </small>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <div className="agent-settings-section-head">
        <div>
          <h3>默认聊天模型</h3>
          <p>聊天窗口底部也可以随时切换模型和思考强度。</p>
        </div>
      </div>
      <div className="agent-form-grid">
        <label className="field">
          <span>当前模型</span>
          <Select
            value={selectedValue}
            options={modelOptions}
            onChange={handleSelectedModelChange}
            placeholder="请选择模型"
            style={{ width: "100%" }}
          />
        </label>
        <label className="field">
          <span>默认思考强度</span>
          <Select
            value={settings.agentReasoning}
            options={REASONING_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
            }))}
            onChange={(value) =>
              void updateSetting(
                "agentReasoning",
                value as AgentReasoningLevel,
              )
            }
            style={{ width: "100%" }}
          />
        </label>
      </div>

      <div className="agent-settings-section-head">
        <div>
          <h3>本地 Skills</h3>
          <p>
            自动扫描 <code>~/.agent</code> 目录中的 Markdown 技能文件，聊天时可按需读取。
          </p>
        </div>
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={skillsLoading}
          onClick={() => void refreshSkills()}
        >
          刷新
        </Button>
      </div>
      {!skills.length ? (
        <div className="agent-settings-empty">
          <RobotOutlined />
          <span>未在 ~/.agent 发现 Skills，可添加 skills 文件夹或 SKILL.md</span>
        </div>
      ) : (
        <div className="agent-skill-list">
          {skills.map((skill) => (
            <button
              key={skill.id}
              type="button"
              className="agent-skill-item"
              onClick={() => setViewingSkill(skill)}
            >
              <strong>{skill.name}</strong>
              <span>{skill.description}</span>
              <small>{skill.path}</small>
            </button>
          ))}
        </div>
      )}

      <ExternalMcpPanel />

      <div className="agent-settings-section-head">
        <div>
          <h3>本地文件权限</h3>
          <p>权限由桌面端后端强制校验，而不是仅靠界面提示。</p>
        </div>
      </div>
      <Alert
        type={settings.agentFileScope === "system" ? "warning" : "info"}
        showIcon
        icon={<SafetyCertificateOutlined />}
        message={
          settings.agentFileScope === "system"
            ? "已开启系统目录危险权限"
            : "默认仅允许访问麻雀工作区（安全）"
        }
        description={
          settings.agentFileScope === "system"
            ? "Agent 可以读取系统文件。仅当你需要导入外部文档或素材时保持开启；写入权限仍单独控制。"
            : "范围限制在麻雀应用数据目录下的 workspace 文件夹，默认只读。需要导入其他目录的文件时，才开启系统目录权限。"
        }
      />
      <div className="agent-scope-options">
        <button
          type="button"
          className={`agent-scope-card ${
            settings.agentFileScope === "workspace" ? "active" : ""
          }`}
          onClick={() => setScope("workspace")}
        >
          <strong>仅麻雀工作区</strong>
          <span>推荐默认 · 安全隔离，适合保存待导入素材</span>
        </button>
        <button
          type="button"
          className={`agent-scope-card danger ${
            settings.agentFileScope === "system" ? "active" : ""
          }`}
          onClick={() => {
            if (settings.agentFileScope !== "system") {
              setConfirmAction("system-scope");
            }
          }}
        >
          <strong>系统目录（危险权限）</strong>
          <span>允许按需读取电脑上的文件夹和文件</span>
        </button>
      </div>
      <div className="agent-permission-row">
        <div>
          <strong>允许写入本地文件</strong>
          <span>
            {settings.agentFileWrite
              ? "已开启写权限，Agent 可在当前范围内创建或修改文件。"
              : "当前为只读最低权限，Agent 只能读取和导入，不能修改磁盘文件。"}
          </span>
        </div>
        <Switch
          checked={settings.agentFileWrite}
          onChange={(checked) => {
            if (checked) setConfirmAction("write-access");
            else void updateSetting("agentFileWrite", false);
          }}
          aria-label="允许写入本地文件"
        />
      </div>

      <AntModal
        open={Boolean(viewingSkill)}
        title={viewingSkill?.name}
        footer={null}
        width={720}
        onCancel={() => setViewingSkill(null)}
        destroyOnHidden
      >
        <div className="agent-skill-modal-path">{viewingSkill?.path}</div>
        <pre className="agent-skill-modal-content">
          {viewingSkill?.content}
        </pre>
      </AntModal>

      {confirmAction && (
        <ConfirmDialog
          title={
            confirmAction === "system-scope"
              ? "开启系统目录访问权限？"
              : "允许 Agent 写入本地文件？"
          }
          message={
            confirmAction === "system-scope"
              ? "开启后，Agent 可以读取麻雀工作区之外的文件和文件夹。仅在需要导入外部资料时开启，完成后建议切回“仅麻雀工作区”。"
              : "开启后，Agent 可以在当前允许的目录范围内创建、覆盖或修改文本文件。默认最低权限为只读，建议只在明确需要时开启。"
          }
          confirmLabel="确认开启"
          tone="danger"
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            if (confirmAction === "system-scope") {
              setScope("system");
            } else {
              void updateSetting("agentFileWrite", true).then(() => {
                showToast("已开启本地文件写入权限", "default");
              });
              setConfirmAction(null);
            }
          }}
        />
      )}
    </div>
  );
}

export function OutboundMcpPanel() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [port, setPort] = useState(settings.outboundMcpPort);
  const [token, setToken] = useState(settings.outboundMcpToken);
  const [status, setStatus] = useState<OutboundMcpStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [capabilities, setCapabilities] = useState<
    BuiltinCapabilityDescriptor[]
  >([]);
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(false);

  useEffect(() => {
    setPort(settings.outboundMcpPort);
    setToken(settings.outboundMcpToken);
  }, [settings.outboundMcpPort, settings.outboundMcpToken]);

  const refreshCapabilities = useCallback(async () => {
    setCapabilitiesLoading(true);
    try {
      setCapabilities(listBuiltinCapabilities(await loadAgentSkills()));
    } finally {
      setCapabilitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  useEffect(() => {
    void api
      .outboundMcpStatus(settings.outboundMcpPort)
      .then(setStatus)
      .catch(() => undefined);
    const handleStatus = (event: Event) => {
      const detail = (event as CustomEvent<OutboundMcpStatus>).detail;
      if (detail) setStatus(detail);
    };
    window.addEventListener(OUTBOUND_MCP_STATUS_EVENT, handleStatus);
    return () =>
      window.removeEventListener(OUTBOUND_MCP_STATUS_EVENT, handleStatus);
  }, [settings.outboundMcpPort]);

  const restart = async (
    enabled: boolean,
    nextPort: number,
    nextToken: string,
  ) => {
    setBusy(true);
    try {
      const nextStatus = await restartOutboundMcp(
        enabled,
        nextPort,
        nextToken,
      );
      setStatus(nextStatus);
      if (nextStatus.error) {
        showToast(nextStatus.error, "error");
      } else if (enabled) {
        showToast("对外 MCP 服务已启动", "success");
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const commitToken = async (value: string) => {
    const trimmed = value.trim();
    setToken(trimmed);
    await updateSetting("outboundMcpToken", trimmed);
    if (settings.outboundMcpEnabled) {
      await restart(true, port, trimmed);
    }
  };

  const commitPort = async (value: number | null) => {
    const next = Math.max(1024, Math.min(65535, Number(value) || 37821));
    setPort(next);
    await updateSetting("outboundMcpPort", next);
    if (settings.outboundMcpEnabled) {
      await restart(true, next, token);
    } else {
      setStatus(await api.outboundMcpStatus(next).catch(() => null));
    }
  };

  const toggleEnabled = async (enabled: boolean) => {
    const activeToken = token.trim() || generateToken();
    if (activeToken !== token) {
      setToken(activeToken);
      await updateSetting("outboundMcpToken", activeToken);
    }
    await updateSetting("outboundMcpEnabled", enabled);
    await restart(enabled, port, activeToken);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label}已复制`, "success");
    } catch {
      showToast("复制失败，请手动选择文本复制", "error");
    }
  };

  const endpoint =
    status?.endpoint ?? `http://127.0.0.1:${settings.outboundMcpPort}/mcp`;

  return (
    <div className="agent-settings mcp-outbound-panel">
      <div className="agent-settings-section-head">
        <div>
          <h3>对外 MCP 服务</h3>
          <p>
            让外部 Agent 通过标准 MCP 控制麻雀文档。服务与内置 Agent
            共用同一套原子能力，不会出现两套实现漂移。
          </p>
        </div>
        <Button
          size="small"
          icon={<CopyOutlined />}
          disabled={!isTauri}
          onClick={() => void api.outboundMcpStatus(port).then(setStatus)}
        >
          刷新状态
        </Button>
      </div>

      {!isTauri && (
        <Alert
          type="info"
          showIcon
          message="浏览器预览不启动本地监听"
          description="请在打包后的麻雀桌面应用中使用对外 MCP 服务。"
        />
      )}

      <div className="agent-mcp-control-card">
        <div className="agent-mcp-toggle-row">
          <div>
            <strong>启用本地 MCP 服务</strong>
            <span>
              仅监听 127.0.0.1，不对外网开放。启用后外部 Agent
              即可列出并调用下方全部能力。
            </span>
          </div>
          <Switch
            checked={settings.outboundMcpEnabled}
            loading={busy}
            onChange={(checked) => void toggleEnabled(checked)}
            aria-label="启用对外 MCP 服务"
          />
        </div>
        <div className="agent-form-grid">
          <label className="field">
            <span>监听端口</span>
            <InputNumber
              min={1024}
              max={65535}
              value={port}
              disabled={settings.outboundMcpEnabled}
              onChange={(value) => setPort(Number(value) || 37821)}
              onBlur={() => void commitPort(port)}
              style={{ width: "100%" }}
            />
          </label>
          <label className="field">
            <span>服务状态</span>
            <div className="agent-mcp-status">
              <Tag color={status?.running ? "success" : "default"}>
                {status?.running ? "运行中" : "未启动"}
              </Tag>
              <span>{status?.running ? endpoint : "启用后开始监听"}</span>
            </div>
          </label>
        </div>
        <label className="field">
          <span>MCP 接口地址</span>
          <Input
            value={endpoint}
            readOnly
            addonAfter={
              <Button
                type="text"
                size="small"
                icon={<CopyOutlined />}
                onClick={() => void copyText(endpoint, "接口地址")}
              >
                复制
              </Button>
            }
          />
        </label>
        <label className="field">
          <span>访问令牌（Bearer Token）</span>
          <div className="agent-mcp-token-row">
            <Input.Password
              value={token}
              onChange={(event) => setToken(event.target.value)}
              onBlur={() => void commitToken(token)}
              placeholder="启用时自动生成，也可自定义"
              spellCheck={false}
            />
            <Button
              icon={<KeyOutlined />}
              onClick={() => {
                const next = generateToken();
                void commitToken(next);
              }}
            >
              重新生成
            </Button>
            <Button
              icon={<CopyOutlined />}
              disabled={!token}
              onClick={() => void copyText(token, "访问令牌")}
            >
              复制
            </Button>
          </div>
          <small className="field-hint">
            外部 MCP 客户端请求时携带{" "}
            <code>Authorization: Bearer 访问令牌</code>。留空会关闭鉴权，不建议在共享电脑上留空。
          </small>
        </label>
      </div>

      {status?.error && (
        <Alert type="error" showIcon message="MCP 服务启动失败" description={status.error} />
      )}

      <div className="agent-settings-section-head">
        <div>
          <h3>暴露的原子能力</h3>
          <p>
            与聊天窗口中的 Pi Agent 完全一致，共 {capabilities.length} 项。
            能力粒度按读取、写入、排版、绘图、整理、版本、文件权限拆分。
          </p>
        </div>
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={capabilitiesLoading}
          onClick={() => void refreshCapabilities()}
        >
          刷新能力
        </Button>
      </div>
      <div className="agent-capability-list">
        {capabilities.map((tool) => (
          <div key={tool.name} className="agent-capability-item">
            <code>{tool.name}</code>
            <div>
              <div className="agent-capability-title">
                <strong>{tool.label}</strong>
                <Tag className="agent-capability-category">{tool.category}</Tag>
              </div>
              <span>{tool.description}</span>
            </div>
          </div>
        ))}
      </div>

      <Collapse
        ghost
        items={[
          {
            key: "usage",
            label: "外部客户端接入说明",
            children: (
              <div className="agent-mcp-usage">
                <p>
                  在支持 Streamable HTTP 的 MCP 客户端中新增服务器，地址填写上方接口地址，请求头加入{" "}
                  <code>Authorization: Bearer 访问令牌</code>。连接后可先调用{" "}
                  <code>get_workspace_overview</code> 了解工作区，再按需读取或修改。
                </p>
                <p>
                  所有写入操作都会立即更新本地 SQLite 与前端状态；文档、小记、知识库、画板、公式、Mermaid、表格和版本能力与内置聊天完全共享。
                </p>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
