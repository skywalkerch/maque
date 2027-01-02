import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button, Input, Select, Switch, Tag, Tooltip } from "antd";
import {
  BookOpen,
  Clock3,
  FileText,
  LoaderCircle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Table2,
} from "../../components/ui/icons";
import { formatRelativeTime } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import { searchWikiEntries, useWikiStore } from "./store";
import type { WikiEntry, WikiEntryKind } from "./types";
import "./wiki.css";

type WikiEntryKindFilter = WikiEntryKind | "all";

const KIND_LABELS: Record<WikiEntry["kind"], string> = {
  doc: "文档",
  memo: "小记",
  table: "数据表",
};

const KIND_ICONS = {
  doc: FileText,
  memo: StickyNote,
  table: Table2,
};

const INTERVAL_OPTIONS = [
  { value: 15, label: "每 15 分钟" },
  { value: 30, label: "每 30 分钟" },
  { value: 60, label: "每 1 小时" },
  { value: 120, label: "每 2 小时" },
  { value: 360, label: "每 6 小时" },
];

export function WikiIndexView() {
  const index = useWikiStore((state) => state.index);
  const settings = useWikiStore((state) => state.settings);
  const loaded = useWikiStore((state) => state.loaded);
  const compiling = useWikiStore((state) => state.compiling);
  const error = useWikiStore((state) => state.error);
  const lastCompileNote = useWikiStore((state) => state.lastCompileNote);
  const load = useWikiStore((state) => state.load);
  const refresh = useWikiStore((state) => state.refresh);
  const saveSettings = useWikiStore((state) => state.saveSettings);
  const showToast = useAppStore((state) => state.showToast);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<WikiEntryKindFilter>("all");
  const [category, setCategory] = useState("all");
  const [configOpen, setConfigOpen] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const results = useMemo(
    () =>
      searchWikiEntries(index, query, {
        kind,
        category: category === "all" ? undefined : category,
        limit: 200,
      }),
    [category, index, kind, query],
  );

  const openEntry = (entry: WikiEntry) => {
    const store = useAppStore.getState();
    if (entry.kind === "doc") {
      void store.openDocument(entry.targetId);
    } else if (entry.kind === "memo") {
      store.setSelectedMemo(entry.targetId);
      store.setNavigation({ type: "memos" });
    } else {
      store.setSelectedDataTable(entry.targetId);
      store.setNavigation({ type: "databases" });
    }
  };

  const compileNow = async () => {
    const result = await refresh({ useLlm: true });
    if (!result) {
      showToast("索引编译失败，请稍后重试", "error");
      return;
    }
    const note = useWikiStore.getState().lastCompileNote;
    if (result.compiledBy === "llm") {
      showToast(
        `知识索引已更新 · ${result.model || result.provider || "模型编译"}`,
        "success",
      );
    } else if (note) {
      showToast(`已更新本地索引：${note}`, "default");
    } else {
      showToast("已更新本地索引", "success");
    }
  };

  const categories = index?.categories ?? [];
  const stats = index?.stats ?? { documents: 0, memos: 0, tables: 0 };

  return (
    <div className="wiki-view">
      <header className="document-topbar wiki-topbar">
        <div className="topbar-left wiki-topbar-title">
          <BookOpen size={16} />
          <span>知识索引</span>
          {index && (
            <span className="wiki-compiled-badge">
              {index.compiledBy === "llm" ? "模型已编译" : "本地索引"}
            </span>
          )}
        </div>
        <div className="topbar-right wiki-topbar-actions">
          <Tooltip title="自动编译周期与开关">
            <Button
              size="small"
              icon={<Settings size={14} />}
              onClick={() => setConfigOpen((open) => !open)}
            >
              索引设置
            </Button>
          </Tooltip>
          <Button
            size="small"
            type="primary"
            icon={
              compiling ? (
                <LoaderCircle size={14} className="spin" />
              ) : (
                <Sparkles size={14} />
              )
            }
            loading={compiling}
            onClick={() => void compileNow()}
          >
            {compiling ? "正在编译…" : "立即编译"}
          </Button>
        </div>
      </header>

      <div className="wiki-scroll">
        <div className="wiki-container">
          <section className="wiki-hero">
            <div className="wiki-hero-copy">
              <span className="wiki-eyebrow">AI 原生知识地图</span>
              <h1>知识索引</h1>
              <p>
                把整个知识库持续编译为「摘要 + 关键词 + 主题分类 + 关联」的索引目录。Agent
                会先查索引定位条目，再按需读取原文，而不是把全部内容塞进上下文。
              </p>
            </div>
            <div className="wiki-hero-meta">
              <div className="wiki-meta-pill">
                <Clock3 size={14} />
                {index
                  ? `更新于 ${formatRelativeTime(index.generatedAt)}`
                  : "尚未编译"}
              </div>
              <div className="wiki-meta-pill">
                <Sparkles size={14} />
                {index?.compiledBy === "llm"
                  ? `${index.provider || "模型"} · ${index.model || ""}`
                  : "本地摘录索引"}
              </div>
            </div>
          </section>

          <AnimatePresence initial={false}>
            {configOpen && (
              <motion.section
                className="wiki-config-panel"
                initial={{ opacity: 0, height: 0, y: -6 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="wiki-config-row">
                  <div>
                    <strong>自动编译</strong>
                    <p>
                      内容变化后自动更新本地索引；配置模型后按设定周期请模型重新整理摘要、关键词与分类。
                    </p>
                  </div>
                  <Switch
                    checked={settings.autoIndex}
                    onChange={(checked) =>
                      void saveSettings({ autoIndex: checked })
                    }
                    aria-label="自动编译知识索引"
                  />
                </div>
                <div className="wiki-config-row">
                  <div>
                    <strong>模型整理周期</strong>
                    <p>仅当配置了可用模型时生效；本地索引本身会随内容变化即时更新。</p>
                  </div>
                  <Select
                    size="small"
                    value={settings.intervalMinutes}
                    options={INTERVAL_OPTIONS}
                    style={{ width: 132 }}
                    onChange={(value) =>
                      void saveSettings({ intervalMinutes: value })
                    }
                  />
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {error && <div className="wiki-error-banner">{error}</div>}
          {lastCompileNote && !compiling && (
            <div className="wiki-note-banner">{lastCompileNote}</div>
          )}

          <section className="wiki-stats">
            <div className="wiki-stat-card">
              <span>文档</span>
              <strong>{stats.documents}</strong>
              <small>已建立摘要条目</small>
            </div>
            <div className="wiki-stat-card">
              <span>小记</span>
              <strong>{stats.memos}</strong>
              <small>含标签与关键词</small>
            </div>
            <div className="wiki-stat-card">
              <span>数据表</span>
              <strong>{stats.tables}</strong>
              <small>结构化内容目录</small>
            </div>
            <div className="wiki-stat-card">
              <span>主题分类</span>
              <strong>{categories.length}</strong>
              <small>由索引自动归纳</small>
            </div>
          </section>

          {index && (
            <section className="wiki-overview-card">
              <div className="wiki-overview-head">
                <span>索引总览</span>
                <button
                  type="button"
                  className="wiki-link-button"
                  onClick={() => void refresh({ useLlm: false })}
                  disabled={compiling}
                >
                  <RefreshCw size={13} />
                  只刷新本地索引
                </button>
              </div>
              <p>{index.overview}</p>
            </section>
          )}

          {categories.length > 0 && (
            <section className="wiki-categories">
              <button
                type="button"
                className={`wiki-category-chip${category === "all" ? " active" : ""}`}
                onClick={() => setCategory("all")}
              >
                全部
                <span>{index?.entries.length ?? 0}</span>
              </button>
              {categories.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={`wiki-category-chip${category === item.name ? " active" : ""}`}
                  onClick={() =>
                    setCategory((current) =>
                      current === item.name ? "all" : item.name,
                    )
                  }
                  title={item.summary}
                >
                  {item.name}
                  <span>{item.entryIds.length}</span>
                </button>
              ))}
            </section>
          )}

          <section className="wiki-toolbar">
            <Input
              allowClear
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              prefix={<Search size={15} />}
              placeholder="搜索索引条目、关键词、标题或标签"
              aria-label="搜索知识索引"
            />
            <Select
              value={kind}
              onChange={(value) => setKind(value as WikiEntryKindFilter)}
              style={{ width: 124 }}
              options={[
                { value: "all", label: "全部类型" },
                { value: "doc", label: "文档" },
                { value: "memo", label: "小记" },
                { value: "table", label: "数据表" },
              ]}
            />
          </section>

          {!loaded ? (
            <div className="wiki-empty">
              <LoaderCircle size={20} className="spin" />
              正在读取知识索引…
            </div>
          ) : !index ? (
            <div className="wiki-empty">
              <Sparkles size={24} />
              <h3>还没有知识索引</h3>
              <p>
                编译后会生成整个知识库的摘要目录，Agent 可以据此快速定位并读取需要的内容。
              </p>
              <Button
                type="primary"
                loading={compiling}
                onClick={() => void compileNow()}
              >
                立即编译
              </Button>
            </div>
          ) : results.length === 0 ? (
            <div className="wiki-empty">
              <Search size={24} />
              <h3>没有匹配的索引条目</h3>
              <p>尝试更换关键词、类型或主题分类。</p>
            </div>
          ) : (
            <div className="wiki-grid">
              {results.map(({ entry }) => {
                const Icon = KIND_ICONS[entry.kind];
                return (
                  <motion.article
                    key={entry.id}
                    layout
                    className="wiki-entry-card"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <header className="wiki-entry-head">
                      <span className={`wiki-kind-badge is-${entry.kind}`}>
                        <Icon size={13} />
                        {KIND_LABELS[entry.kind]}
                      </span>
                      <span className="wiki-entry-updated">
                        {formatRelativeTime(entry.updatedAt)}
                      </span>
                    </header>
                    <h3>{entry.title}</h3>
                    {entry.bookName && (
                      <span className="wiki-entry-book">{entry.bookName}</span>
                    )}
                    <p className="wiki-entry-summary">{entry.summary}</p>
                    {entry.keywords.length > 0 && (
                      <div className="wiki-entry-tags">
                        {entry.keywords.slice(0, 6).map((keyword) => (
                          <Tag key={keyword}>{keyword}</Tag>
                        ))}
                      </div>
                    )}
                    {entry.headings.length > 0 && (
                      <div className="wiki-entry-headings">
                        {entry.headings.slice(0, 4).map((heading) => (
                          <span key={heading}>· {heading}</span>
                        ))}
                      </div>
                    )}
                    <footer className="wiki-entry-foot">
                      {entry.category && (
                        <span className="wiki-entry-category">
                          {entry.category}
                        </span>
                      )}
                      <Button
                        size="small"
                        type="text"
                        onClick={() => openEntry(entry)}
                      >
                        打开原文
                      </Button>
                    </footer>
                  </motion.article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
