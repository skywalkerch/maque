import { useMemo, useState, type ComponentType } from "react";
import { Button, Input, Segmented, Switch, Tag, Tooltip } from "antd";
import {
  CheckCircle2,
  Database,
  Globe,
  LayoutGrid,
  List,
  ListTodo,
  Network,
  BookOpen,
  PencilRuler,
  Search,
  Settings,
  ShieldCheck,
  Smile,
  Sparkles,
  StickyNote,
} from "../ui/icons";
import { useAppStore } from "../../store/useAppStore";
import {
  BUILTIN_PLUGINS,
  PLUGIN_CATEGORY_LABELS,
  type PluginCategory,
  type PluginIconId,
  type PluginManifest,
} from "../../plugins/manifests";
import {
  isPluginEnabled,
  togglePluginInList,
} from "../../plugins/registry";
import { cn } from "../../lib/utils";

const PLUGIN_ICONS: Record<
  PluginIconId,
  ComponentType<{ size?: number; className?: string }>
> = {
  memo: StickyNote,
  todo: ListTodo,
  table: Database,
  graph: Network,
  wiki: BookOpen,
  board: PencilRuler,
  agent: Sparkles,
  mcp: Globe,
  sticker: Smile,
};

type CategoryFilter = "all" | PluginCategory;
type PluginView = "card" | "list";

const CATEGORY_OPTIONS: Array<{ value: CategoryFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "productivity", label: "效率与记录" },
  { value: "data", label: "数据与关系" },
  { value: "intelligence", label: "智能与连接" },
  { value: "editor", label: "编辑增强" },
];

export function PluginsPanel({
  onOpenSettingsTab,
}: {
  onOpenSettingsTab: (tab: "ai" | "mcp") => void;
}) {
  const disabledPlugins = useAppStore(
    (state) => state.settings.disabledPlugins,
  );
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [viewMode, setViewMode] = useState<PluginView>("card");

  const enabledCount = useMemo(
    () =>
      BUILTIN_PLUGINS.filter((plugin) =>
        isPluginEnabled(plugin.id, disabledPlugins),
      ).length,
    [disabledPlugins],
  );

  const visiblePlugins = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return BUILTIN_PLUGINS.filter((plugin) => {
      if (category !== "all" && plugin.category !== category) return false;
      if (!keyword) return true;
      const haystack = [
        plugin.name,
        plugin.description,
        PLUGIN_CATEGORY_LABELS[plugin.category],
        ...plugin.features,
      ]
        .join(" ")
        .toLowerCase();
      return keyword
        .split(/\s+/)
        .filter(Boolean)
        .every((token) => haystack.includes(token));
    });
  }, [category, query]);

  const handleToggle = async (plugin: PluginManifest, enabled: boolean) => {
    const next = togglePluginInList(disabledPlugins, plugin.id, enabled);
    await updateSetting("disabledPlugins", next);
    showToast(
      enabled ? `已启用「${plugin.name}」插件` : `已关闭「${plugin.name}」插件`,
      enabled ? "success" : "default",
    );
  };

  const enableAll = async () => {
    if (disabledPlugins.length === 0) return;
    await updateSetting("disabledPlugins", []);
    showToast("已启用全部内置插件", "success");
  };

  const renderPluginActions = (
    plugin: PluginManifest,
    enabled: boolean,
  ) => {
    const settingsTab = plugin.settingsTab;
    return (
      <div className="plugin-card-actions">
        {settingsTab && (
          <Tooltip title={enabled ? "配置" : "启用插件后即可配置"}>
            <Button
              className="plugin-settings-button"
              type="text"
              size="small"
              icon={<Settings size={14} />}
              disabled={!enabled}
              onClick={() => onOpenSettingsTab(settingsTab)}
              aria-label={`配置${plugin.name}`}
            >
              配置
            </Button>
          </Tooltip>
        )}
        <Tooltip title={enabled ? "关闭插件" : "启用插件"}>
          <Switch
            checked={enabled}
            onChange={(checked) => void handleToggle(plugin, checked)}
            aria-label={`${enabled ? "关闭" : "启用"}${plugin.name}插件`}
          />
        </Tooltip>
      </div>
    );
  };

  return (
    <div className="plugins-panel">
      <div className="plugins-panel-head">
        <div>
          <h3>插件中心</h3>
          <p>
            按需启用内置能力。关闭插件后，对应入口、Agent 工具与设置会一起隐藏，本地数据仍然保留。
          </p>
        </div>
        <div className="plugins-panel-status">
          <div>
            <strong>{enabledCount}</strong>
            <span>/ {BUILTIN_PLUGINS.length} 已启用</span>
          </div>
          <Button
            size="small"
            disabled={disabledPlugins.length === 0}
            onClick={() => void enableAll()}
          >
            全部启用
          </Button>
        </div>
      </div>

      <div className="plugins-panel-tools">
        <Input
          allowClear
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          prefix={<Search size={15} />}
          placeholder="搜索插件或能力，例如：待办、贴纸、MCP"
          aria-label="搜索插件"
        />
        <div className="plugins-toolbar-row">
          <Segmented<CategoryFilter>
            value={category}
            onChange={setCategory}
            options={CATEGORY_OPTIONS}
          />
          <Segmented<PluginView>
            className="plugin-view-switch"
            value={viewMode}
            onChange={setViewMode}
            aria-label="插件展示方式"
            options={[
              {
                value: "card",
                label: (
                  <span className="plugin-view-option">
                    <LayoutGrid size={14} />
                    卡片
                  </span>
                ),
              },
              {
                value: "list",
                label: (
                  <span className="plugin-view-option">
                    <List size={14} />
                    列表
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>

      {visiblePlugins.length ? (
        <div
          className={cn(
            "plugins-collection",
            viewMode === "card" ? "plugins-grid" : "plugins-list",
          )}
        >
          {visiblePlugins.map((plugin) => {
            const Icon = PLUGIN_ICONS[plugin.icon];
            const enabled = isPluginEnabled(plugin.id, disabledPlugins);
            return (
              <article
                key={plugin.id}
                className={cn(
                  viewMode === "card" ? "plugin-card" : "plugin-row",
                  !enabled && "is-disabled",
                )}
              >
                {viewMode === "card" ? (
                  <>
                    <div className="plugin-card-head">
                      <span className="plugin-card-icon">
                        <Icon size={20} />
                      </span>
                      <div className="plugin-card-title">
                        <strong>{plugin.name}</strong>
                        <div className="plugin-card-tags">
                          <Tag>v{plugin.version}</Tag>
                          <Tag>{PLUGIN_CATEGORY_LABELS[plugin.category]}</Tag>
                          {enabled ? (
                            <Tag color="green">运行中</Tag>
                          ) : (
                            <Tag>已关闭</Tag>
                          )}
                        </div>
                      </div>
                      {renderPluginActions(plugin, enabled)}
                    </div>
                    <p className="plugin-card-description">
                      {plugin.description}
                    </p>
                    <ul className="plugin-card-features">
                      {plugin.features.slice(0, 4).map((feature) => (
                        <li key={feature}>
                          <CheckCircle2 size={13} />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="plugin-card-foot">
                      <span className="plugin-card-permission">
                        <ShieldCheck size={13} />
                        <span>{plugin.permissions[0]}</span>
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="plugin-card-icon">
                      <Icon size={20} />
                    </span>
                    <div className="plugin-row-body">
                      <div className="plugin-row-title">
                        <strong>{plugin.name}</strong>
                        <div className="plugin-card-tags">
                          <Tag>v{plugin.version}</Tag>
                          <Tag>{PLUGIN_CATEGORY_LABELS[plugin.category]}</Tag>
                          {enabled ? (
                            <Tag color="green">运行中</Tag>
                          ) : (
                            <Tag>已关闭</Tag>
                          )}
                        </div>
                      </div>
                      <p className="plugin-card-description">
                        {plugin.description}
                      </p>
                    </div>
                    <div className="plugin-row-meta">
                      <span className="plugin-card-permission">
                        <ShieldCheck size={13} />
                        <span>{plugin.permissions[0]}</span>
                      </span>
                      <span className="plugin-row-features">
                        {plugin.features.length} 项能力
                      </span>
                    </div>
                    {renderPluginActions(plugin, enabled)}
                  </>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="plugins-empty">
          没有找到匹配的插件，试试搜索“待办”“贴纸”或“MCP”。
        </div>
      )}

      <section className="plugins-core-card">
        <div className="plugins-core-mark">
          <ShieldCheck size={18} />
        </div>
        <div>
          <strong>核心框架始终启用</strong>
          <p>
            知识库与文档树、富文本编辑器、自研画板与脑图、SQLite
            本地存储、主题外观、快捷键和版本更新属于应用核心，不随插件关闭。
          </p>
        </div>
      </section>
    </div>
  );
}
