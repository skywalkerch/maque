use crate::models::{
    Book, BootstrapPayload, CreateDataTableInput, CreateDocumentInput, CreateMemoInput, DataColumn,
    DataTable, DocumentDetail, DocumentLink, DocumentSummary, DocumentVersion, Memo,
    MoveDocumentInput, SaveDocumentInput, SearchResult, SnapshotInput, UpdateBookInput,
    UpdateDataTableInput, UpdateMemoInput, Workspace,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde_json::json;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use uuid::Uuid;

type DbResult<T> = Result<T, String>;

pub const CURRENT_SCHEMA_VERSION: i64 = 2;

const SCHEMA_SQL: &str = r#"
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'sparkles',
    color TEXT NOT NULL DEFAULT '#00b96b',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'book-open',
    color TEXT NOT NULL DEFAULT '#00b96b',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'file-text',
    content_json TEXT NOT NULL DEFAULT '{}',
    content_html TEXT NOT NULL DEFAULT '',
    content_markdown TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    is_starred INTEGER NOT NULL DEFAULT 0,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_books_workspace ON books(workspace_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_documents_book ON documents(book_id, is_deleted, sort_order);
CREATE INDEX IF NOT EXISTS idx_documents_parent ON documents(parent_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_documents_updated ON documents(is_deleted, updated_at DESC);

CREATE TABLE IF NOT EXISTS document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content_json TEXT NOT NULL,
    content_html TEXT NOT NULL,
    content_markdown TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_versions_document
    ON document_versions(document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memos (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_memos_order ON memos(is_pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS data_tables (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'database',
    columns TEXT NOT NULL DEFAULT '[]',
    rows TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_data_tables_updated ON data_tables(updated_at DESC);

CREATE TABLE IF NOT EXISTS plugin_data (
    plugin_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (plugin_id, key)
);

CREATE INDEX IF NOT EXISTS idx_plugin_data_updated
    ON plugin_data(plugin_id, updated_at DESC);
"#;

const SCHEMA_MIGRATIONS_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
);
"#;

const WELCOME_JSON: &str = r##"{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"欢迎使用麻雀文档"}]},{"type":"paragraph","content":[{"type":"text","text":"麻雀","marks":[{"type":"bold"}]},{"type":"text","text":"是一款本地优先、完全离线可用的知识库应用。内容默认保存在本机 SQLite 数据库中，不依赖云端服务。"}]},{"type":"callout","attrs":{"type":"info","emoji":"💡"},"content":[{"type":"paragraph","content":[{"type":"text","text":"所有编辑都会防抖自动保存，并保留本地版本历史。中文输入法组合期间不会触发额外渲染或快捷键。"}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"你可以在这里做什么"}]},{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"创建知识库并整理多层级文档"}]}]},{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"使用富文本、表格、代码块和 Markdown 快捷输入"}]}]},{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"插入画板、脑图、Mermaid 图表与网页嵌入"}]}]},{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"使用模板快速创建文档、小记和数据表"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Markdown 与快捷键"}]},{"type":"paragraph","content":[{"type":"text","text":"输入 "},{"type":"text","text":"#","marks":[{"type":"code"}]},{"type":"text","text":"、 "},{"type":"text","text":"-","marks":[{"type":"code"}]},{"type":"text","text":"、 "},{"type":"text","text":">","marks":[{"type":"code"}]},{"type":"text","text":" 和 "},{"type":"text","text":"```","marks":[{"type":"code"}]},{"type":"text","text":" 即可使用 Markdown 输入规则。按 Ctrl + K 搜索，按 Ctrl + / 打开光标处功能面板，按 Ctrl + S 保存。"}]},{"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"好的工具应该让内容本身成为主角。"}]}]}]}"##;
const WELCOME_HTML: &str = r#"<h1>欢迎使用麻雀文档</h1><p><strong>麻雀</strong>是一款本地优先、完全离线可用的知识库应用。内容默认保存在本机 SQLite 数据库中，不依赖云端服务。</p><div data-type="callout" data-callout-type="info" data-emoji="💡"><p>所有编辑都会防抖自动保存，并保留本地版本历史。中文输入法组合期间不会触发额外渲染或快捷键。</p></div><h2>你可以在这里做什么</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>创建知识库并整理多层级文档</p></div></li><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>使用富文本、表格、代码块和 Markdown 快捷输入</p></div></li><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>插入画板、脑图、Mermaid 图表与网页嵌入</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>使用模板快速创建文档、小记和数据表</p></div></li></ul><h2>Markdown 与快捷键</h2><p>输入 <code>#</code>、<code>-</code>、<code>&gt;</code> 和 <code>```</code> 即可使用 Markdown 输入规则。按 Ctrl + K 搜索，按 Ctrl + / 打开光标处功能面板，按 Ctrl + S 保存。</p><blockquote><p>好的工具应该让内容本身成为主角。</p></blockquote>"#;
const WELCOME_TEXT: &str = "欢迎使用麻雀文档 麻雀是一款本地优先、完全离线可用的知识库应用。内容默认保存在本机 SQLite 数据库中，不依赖云端服务。 所有编辑都会防抖自动保存，并保留本地版本历史。中文输入法组合期间不会触发额外渲染或快捷键。 你可以在这里做什么 创建知识库并整理多层级文档 使用富文本、表格、代码块和 Markdown 快捷输入 插入画板、脑图、Mermaid 图表与网页嵌入 使用模板快速创建文档、小记和数据表 Markdown 与快捷键 输入 #、-、> 和 ``` 即可使用 Markdown 输入规则。按 Ctrl + K 搜索，按 Ctrl + / 打开光标处功能面板，按 Ctrl + S 保存。 好的工具应该让内容本身成为主角。";

const PRD_JSON: &str = r#"{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"麻雀桌面端产品需求文档"}]},{"type":"paragraph","content":[{"type":"text","text":"本文定义麻雀桌面端第一阶段的离线能力、交互边界与验收标准。"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"目标用户与场景"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"需要离线沉淀个人或团队知识的用户"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"关注中文输入体验和长文档编辑性能的用户"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"需要图表、流程图和手绘图混合表达的场景"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"第一阶段能力"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"模块"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"能力"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"状态"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"知识库"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"多知识库、文档树、收藏、回收站"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"本地可用"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"编辑器"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"富文本、Markdown、版本历史"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"本地可用"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"本地工具"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"画板、思维导图、图表与公式"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"本地可用"}]}]}]}]}]}"#;
const PRD_HTML: &str = r#"<h1>麻雀桌面端产品需求文档</h1><p>本文定义麻雀桌面端第一阶段的离线能力、交互边界与验收标准。</p><h2>目标用户与场景</h2><ul><li><p>需要离线沉淀个人或团队知识的用户</p></li><li><p>关注中文输入体验和长文档编辑性能的用户</p></li><li><p>需要图表、流程图和手绘图混合表达的场景</p></li></ul><h2>第一阶段能力</h2><table><tbody><tr><th><p>模块</p></th><th><p>能力</p></th><th><p>状态</p></th></tr><tr><td><p>知识库</p></td><td><p>多知识库、文档树、收藏、回收站</p></td><td><p>本地可用</p></td></tr><tr><td><p>编辑器</p></td><td><p>富文本、Markdown、版本历史</p></td><td><p>本地可用</p></td></tr><tr><td><p>本地工具</p></td><td><p>画板、思维导图、图表与公式</p></td><td><p>本地可用</p></td></tr></tbody></table>"#;
const PRD_TEXT: &str = "麻雀桌面端产品需求文档 本文定义麻雀桌面端第一阶段的离线能力、交互边界与验收标准。 目标用户与场景 需要离线沉淀个人或团队知识的用户 关注中文输入体验和长文档编辑性能的用户 需要图表、流程图和手绘图混合表达的场景 第一阶段能力 模块 能力 状态 知识库 多知识库、文档树、收藏、回收站 本地可用 编辑器 富文本、Markdown、版本历史 本地可用 本地工具 画板、思维导图、图表与公式 本地可用";

const ARCH_JSON: &str = r#"{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"技术架构与离线存储方案"}]},{"type":"paragraph","content":[{"type":"text","text":"桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。"}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"编辑器数据流"}]},{"type":"orderedList","attrs":{"start":1},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"TipTap 维护 ProseMirror 文档模型，输入过程不触发 React 整树重渲染。"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"内容变化后延迟序列化，并在防抖窗口结束后写入 SQLite。"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"版本历史保存 JSON、HTML 与 Markdown，恢复前自动备份当前内容。"}]}]}]},{"type":"codeBlock","attrs":{"language":"typescript"},"content":[{"type":"text","text":"type SaveDocument = {\n  id: string\n  title: string\n  contentJson: string\n  contentMarkdown: string\n}\n\nasync function save(input: SaveDocument) {\n  return invoke('save_document', { input })\n}"}]}]}"#;
const ARCH_HTML: &str = "<h1>技术架构与离线存储方案</h1><p>桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。</p><h2>编辑器数据流</h2><ol><li><p>TipTap 维护 ProseMirror 文档模型，输入过程不触发 React 整树重渲染。</p></li><li><p>内容变化后延迟序列化，并在防抖窗口结束后写入 SQLite。</p></li><li><p>版本历史保存 JSON、HTML 与 Markdown，恢复前自动备份当前内容。</p></li></ol><pre><code class=\"language-typescript\">type SaveDocument = {\n  id: string\n  title: string\n  contentJson: string\n  contentMarkdown: string\n}\n\nasync function save(input: SaveDocument) {\n  return invoke('save_document', { input })\n}</code></pre>";
const ARCH_TEXT: &str = "技术架构与离线存储方案 桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。 编辑器数据流 TipTap 维护 ProseMirror 文档模型，输入过程不触发 React 整树重渲染。 内容变化后延迟序列化，并在防抖窗口结束后写入 SQLite。 版本历史保存 JSON、HTML 与 Markdown，恢复前自动备份当前内容。";

const PERSONAL_JSON: &str = r#"{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"2026 年度个人计划"}]},{"type":"paragraph","content":[{"type":"text","text":"把注意力放在长期有价值的事情上，持续记录，定期复盘。"}]},{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"完成个人知识库的离线化整理"}]}]},{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"每月输出一篇深度技术文章"}]}]},{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"系统学习一本技术书籍并整理读书笔记"}]}]}]}]}"#;
const PERSONAL_HTML: &str = r#"<h1>2026 年度个人计划</h1><p>把注意力放在长期有价值的事情上，持续记录，定期复盘。</p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>完成个人知识库的离线化整理</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>每月输出一篇深度技术文章</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>系统学习一本技术书籍并整理读书笔记</p></div></li></ul>"#;
const PERSONAL_TEXT: &str = "2026 年度个人计划 把注意力放在长期有价值的事情上，持续记录，定期复盘。 完成个人知识库的离线化整理 每月输出一篇深度技术文章 系统学习一本技术书籍并整理读书笔记";

const CHANGELOG_JSON: &str = r#"{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"版本迭代记录"}]},{"type":"paragraph","content":[{"type":"text","text":"当前阶段：本地离线 MVP。"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"0.1.0：完成桌面壳、SQLite 数据层、富文本编辑、绘图与嵌入基础能力。"}]}]}]}]}"#;
const CHANGELOG_HTML: &str = r#"<h1>版本迭代记录</h1><p>当前阶段：本地离线 MVP。</p><ul><li><p>0.1.0：完成桌面壳、SQLite 数据层、富文本编辑、绘图与嵌入基础能力。</p></li></ul>"#;
const CHANGELOG_TEXT: &str = "版本迭代记录 当前阶段：本地离线 MVP。 0.1.0：完成桌面壳、SQLite 数据层、富文本编辑、绘图与嵌入基础能力。";

pub fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

fn new_id() -> String {
    Uuid::new_v4().to_string()
}

pub fn configure_database(conn: &Connection) -> DbResult<()> {
    conn.busy_timeout(std::time::Duration::from_secs(5))
        .map_err(|err| err.to_string())?;
    conn.execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|err| err.to_string())?;
    let _ = conn.pragma_update(None, "journal_mode", "WAL");
    let _ = conn.pragma_update(None, "synchronous", "NORMAL");
    Ok(())
}

#[cfg(test)]
pub fn initialize_database(conn: &mut Connection) -> DbResult<()> {
    initialize_database_inner(conn, None)
}

pub fn initialize_database_with_backup(
    conn: &mut Connection,
    backup_dir: &Path,
) -> DbResult<()> {
    initialize_database_inner(conn, Some(backup_dir))
}

type MigrationFn = fn(&Connection) -> DbResult<()>;

const MIGRATIONS: &[(i64, &str, MigrationFn)] = &[
    (1, "initial_schema", migrate_initial_schema),
    (2, "plugin_data", migrate_plugin_data),
];

fn migrate_initial_schema(conn: &Connection) -> DbResult<()> {
    conn.execute_batch(SCHEMA_SQL)
        .map_err(|err| format!("执行初始数据库结构迁移失败：{err}"))
}

fn migrate_plugin_data(conn: &Connection) -> DbResult<()> {
    conn.execute_batch(
        r#"
CREATE TABLE IF NOT EXISTS plugin_data (
    plugin_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (plugin_id, key)
);

CREATE INDEX IF NOT EXISTS idx_plugin_data_updated
    ON plugin_data(plugin_id, updated_at DESC);
"#,
    )
    .map_err(|err| format!("执行插件数据表迁移失败：{err}"))
}

fn initialize_database_inner(
    conn: &mut Connection,
    backup_dir: Option<&Path>,
) -> DbResult<()> {
    configure_database(conn)?;
    let current_version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .map_err(|err| format!("读取数据库版本失败：{err}"))?;
    if current_version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "数据库版本为 v{current_version}，高于当前应用支持的 v{CURRENT_SCHEMA_VERSION}。请升级麻雀文档后再打开。"
        ));
    }

    if current_version < CURRENT_SCHEMA_VERSION {
        if let Some(directory) = backup_dir {
            if database_has_user_tables(conn)? {
                backup_before_migration(conn, directory, current_version, CURRENT_SCHEMA_VERSION)?;
            }
        }
        apply_migrations(conn, current_version)?;
    }

    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM workspaces", [], |row| row.get(0))
        .map_err(|err| err.to_string())?;
    if count == 0 {
        seed_database(conn)?;
    }
    seed_default_memos(conn)?;
    seed_default_data_tables(conn)?;
    Ok(())
}

fn database_has_user_tables(conn: &Connection) -> DbResult<bool> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master
             WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            [],
            |row| row.get(0),
        )
        .map_err(|err| format!("检查数据库结构失败：{err}"))?;
    Ok(count > 0)
}

fn backup_before_migration(
    conn: &Connection,
    backup_dir: &Path,
    from_version: i64,
    to_version: i64,
) -> DbResult<PathBuf> {
    std::fs::create_dir_all(backup_dir)
        .map_err(|err| format!("创建数据库备份目录失败：{err}"))?;
    let stamp = Utc::now().format("%Y%m%d-%H%M%S-%3f");
    let token = Uuid::new_v4().simple().to_string();
    let file_name = format!(
        "maque-pre-migration-v{from_version}-to-v{to_version}-{stamp}-{}.db",
        &token[..8]
    );
    let backup_path = backup_dir.join(file_name);
    conn.execute(
        "VACUUM INTO ?1",
        params![backup_path.to_string_lossy().to_string()],
    )
    .map_err(|err| format!("迁移前备份数据库失败：{err}"))?;
    Ok(backup_path)
}

fn apply_migrations(conn: &mut Connection, current_version: i64) -> DbResult<()> {
    conn.execute_batch(SCHEMA_MIGRATIONS_SQL)
        .map_err(|err| format!("创建迁移记录表失败：{err}"))?;
    let mut version = current_version;
    for &(target_version, name, migrate) in MIGRATIONS {
        if target_version <= version {
            continue;
        }
        let tx = conn
            .transaction()
            .map_err(|err| format!("启动数据库迁移事务失败：{err}"))?;
        migrate(&tx)?;
        tx.execute(
            "INSERT OR REPLACE INTO schema_migrations (version, name, applied_at)
             VALUES (?1, ?2, ?3)",
            params![target_version, name, now_ms()],
        )
        .map_err(|err| format!("记录数据库迁移版本失败：{err}"))?;
        tx.pragma_update(None, "user_version", target_version)
            .map_err(|err| format!("更新数据库版本号失败：{err}"))?;
        tx.commit()
            .map_err(|err| format!("提交数据库迁移失败：{err}"))?;
        version = target_version;
    }
    if version != CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "数据库迁移未完成：当前 v{version}，目标 v{CURRENT_SCHEMA_VERSION}"
        ));
    }
    Ok(())
}

fn seed_default_memos(conn: &mut Connection) -> DbResult<()> {
    let already_seeded: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = 'memo_seed_v1'",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|err| err.to_string())?;
    if already_seeded.is_some() {
        return Ok(());
    }
    let now = now_ms();
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    let memos = [
        (
            "memo-writing-principles",
            "写作时的三个提醒",
            "先写清楚，再写漂亮。\n每段只表达一个核心意思。\n引用别人的观点时，补上自己的判断。",
            r#"["写作","方法"]"#,
            1_i64,
            now - 86_400_000 * 3,
            now - 3_600_000 * 2,
        ),
        (
            "memo-weekly-ideas",
            "本周灵感收集",
            "把零散想法先放进小记，等需要写文档时再整理成结构。\n可以在文档的 / 面板里直接搜索并引用小记内容。",
            r#"["灵感","待整理"]"#,
            0_i64,
            now - 86_400_000,
            now - 1_800_000,
        ),
    ];
    for (id, title, content, tags, pinned, created_at, updated_at) in memos {
        tx.execute(
            "INSERT OR IGNORE INTO memos
                (id, title, content, tags, is_pinned, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, title, content, tags, pinned, created_at, updated_at],
        )
        .map_err(|err| err.to_string())?;
    }
    tx.execute(
        "INSERT INTO app_settings (key, value) VALUES ('memo_seed_v1', '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [],
    )
    .map_err(|err| err.to_string())?;
    tx.commit().map_err(|err| err.to_string())
}

fn default_data_table_columns() -> Vec<DataColumn> {
    vec![
        DataColumn {
            id: new_id(),
            name: "名称".to_string(),
            column_type: "text".to_string(),
            options: vec![],
            width: Some(240.0),
        },
        DataColumn {
            id: new_id(),
            name: "状态".to_string(),
            column_type: "select".to_string(),
            options: vec![
                crate::models::DataColumnOption {
                    id: "todo".to_string(),
                    label: "待处理".to_string(),
                    color: "#8a8f8d".to_string(),
                },
                crate::models::DataColumnOption {
                    id: "doing".to_string(),
                    label: "进行中".to_string(),
                    color: "#3370ff".to_string(),
                },
                crate::models::DataColumnOption {
                    id: "done".to_string(),
                    label: "已完成".to_string(),
                    color: "#00a870".to_string(),
                },
            ],
            width: Some(132.0),
        },
        DataColumn {
            id: new_id(),
            name: "标签".to_string(),
            column_type: "multiSelect".to_string(),
            options: vec![],
            width: Some(160.0),
        },
        DataColumn {
            id: new_id(),
            name: "截止日期".to_string(),
            column_type: "date".to_string(),
            options: vec![],
            width: Some(138.0),
        },
        DataColumn {
            id: new_id(),
            name: "已完成".to_string(),
            column_type: "checkbox".to_string(),
            options: vec![],
            width: Some(92.0),
        },
    ]
}

fn seed_default_data_tables(conn: &mut Connection) -> DbResult<()> {
    let seed_key = concat!("data_table", "_seed_v1");
    let already_seeded: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            params![seed_key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|err| err.to_string())?;
    if already_seeded.is_some() {
        return Ok(());
    }
    let now = now_ms();
    let content_columns = json!([
        {"id":"col-title","name":"选题","type":"text","options":[],"width":250},
        {"id":"col-status","name":"状态","type":"select","options":[
            {"id":"idea","label":"待选题","color":"#8a8f8d"},
            {"id":"writing","label":"撰写中","color":"#3370ff"},
            {"id":"review","label":"待审核","color":"#ed740c"},
            {"id":"published","label":"已发布","color":"#00a870"}
        ],"width":132},
        {"id":"col-owner","name":"负责人","type":"text","options":[],"width":130},
        {"id":"col-priority","name":"优先级","type":"select","options":[
            {"id":"p0","label":"P0","color":"#df2a3f"},
            {"id":"p1","label":"P1","color":"#ed740c"},
            {"id":"p2","label":"P2","color":"#3370ff"}
        ],"width":104},
        {"id":"col-due","name":"截止日期","type":"date","options":[],"width":138},
        {"id":"col-published","name":"已发布","type":"checkbox","options":[],"width":92},
        {"id":"col-link","name":"发布链接","type":"url","options":[],"width":210}
    ]);
    let content_rows = json!([
        {"id":"row-content-1","cells":{
            "col-title":"麻雀桌面端离线知识库设计复盘","col-status":"writing","col-owner":"我",
            "col-priority":"p0","col-due":"2026-12-31","col-published":false,"col-link":""
        },"createdAt":now-345600000,"updatedAt":now-3600000},
        {"id":"row-content-2","cells":{
            "col-title":"如何构建流畅的中文写作体验","col-status":"review","col-owner":"我",
            "col-priority":"p1","col-due":"2027-01-04","col-published":false,"col-link":""
        },"createdAt":now-172800000,"updatedAt":now-5400000},
        {"id":"row-content-3","cells":{
            "col-title":"个人知识管理的本地化实践","col-status":"published","col-owner":"我",
            "col-priority":"p2","col-due":"2026-12-20","col-published":true,
            "col-link":""
        },"createdAt":now-777600000,"updatedAt":now-86400000},
        {"id":"row-content-4","cells":{
            "col-title":"知识图谱与双向引用工作流","col-status":"idea","col-owner":"",
            "col-priority":"p1","col-due":"","col-published":false,"col-link":""
        },"createdAt":now-86400000,"updatedAt":now-1800000}
    ]);
    let reading_columns = json!([
        {"id":"book-title","name":"书名","type":"text","options":[],"width":230},
        {"id":"book-author","name":"作者","type":"text","options":[],"width":130},
        {"id":"book-status","name":"阅读状态","type":"select","options":[
            {"id":"want","label":"想读","color":"#8a8f8d"},
            {"id":"reading","label":"正在读","color":"#3370ff"},
            {"id":"done","label":"已读完","color":"#00a870"}
        ],"width":132},
        {"id":"book-rating","name":"评分","type":"number","options":[],"width":90},
        {"id":"book-finished","name":"已读完","type":"checkbox","options":[],"width":92},
        {"id":"book-notes","name":"读书笔记","type":"longText","options":[],"width":260}
    ]);
    let reading_rows = json!([
        {"id":"row-book-1","cells":{
            "book-title":"卡片笔记写作法","book-author":"申克·阿伦斯","book-status":"reading",
            "book-rating":4.5,"book-finished":false,
            "book-notes":"把输入转成自己的语言，持续建立概念之间的连接。"
        },"createdAt":now-259200000,"updatedAt":now-7200000},
        {"id":"row-book-2","cells":{
            "book-title":"设计心理学","book-author":"唐·诺曼","book-status":"want",
            "book-rating":0,"book-finished":false,"book-notes":""
        },"createdAt":now-86400000,"updatedAt":now-86400000},
        {"id":"row-book-3","cells":{
            "book-title":"思考，快与慢","book-author":"丹尼尔·卡尼曼","book-status":"done",
            "book-rating":5,"book-finished":true,
            "book-notes":"区分直觉系统与理性系统，做重要决策时主动放慢。"
        },"createdAt":now-1209600000,"updatedAt":now-172800000}
    ]);

    let tx = conn.transaction().map_err(|err| err.to_string())?;
    let seeds = [
        (
            "table-content-calendar",
            "内容选题库",
            "管理文章选题、状态、负责人和发布节奏",
            "database",
            content_columns,
            content_rows,
            now - 86_400_000 * 12,
            now - 3_600_000,
        ),
        (
            "table-reading-list",
            "读书清单",
            "记录想读、在读和已读完的书",
            "book-open",
            reading_columns,
            reading_rows,
            now - 86_400_000 * 15,
            now - 7_200_000,
        ),
    ];
    for (id, name, description, icon, columns, rows, created_at, updated_at) in seeds {
        tx.execute(
            "INSERT OR IGNORE INTO data_tables
                (id, name, description, icon, columns, rows, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                name,
                description,
                icon,
                serde_json::to_string(&columns).map_err(|err| err.to_string())?,
                serde_json::to_string(&rows).map_err(|err| err.to_string())?,
                created_at,
                updated_at
            ],
        )
        .map_err(|err| err.to_string())?;
    }
    tx.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, '1')
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![seed_key],
    )
    .map_err(|err| err.to_string())?;
    tx.commit().map_err(|err| err.to_string())
}

fn seed_database(conn: &mut Connection) -> DbResult<()> {
    let now = now_ms();
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO workspaces (id, name, icon, color, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
        params!["workspace-default", "麻雀工作台", "sparkles", "#00b96b", now],
    )
    .map_err(|err| err.to_string())?;

    let books = [
        ("book-start", "开始使用", "了解麻雀的核心能力与快捷操作", "sparkles", "#00b96b", 0_i64),
        ("book-product", "产品设计", "需求、原型与版本规划", "layout-dashboard", "#3370ff", 1_i64),
        ("book-engineering", "研发文档", "架构设计、接口约定与工程实践", "code-2", "#7e45e8", 2_i64),
        ("book-personal", "个人成长", "计划、复盘与知识沉淀", "sprout", "#ed740c", 3_i64),
    ];
    for (id, name, description, icon, color, sort_order) in books {
        tx.execute(
            "INSERT INTO books
                (id, workspace_id, name, description, icon, color, sort_order, created_at, updated_at)
             VALUES (?1, 'workspace-default', ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![id, name, description, icon, color, sort_order, now],
        )
        .map_err(|err| err.to_string())?;
    }

    let docs = [
        ("doc-welcome", "book-start", None::<&str>, "欢迎使用麻雀文档", "sparrow", WELCOME_JSON, WELCOME_HTML, WELCOME_TEXT, 0_i64, 1_i64, 0_i64),
        ("doc-prd", "book-product", None::<&str>, "麻雀桌面端产品需求文档", "file-text", PRD_JSON, PRD_HTML, PRD_TEXT, 10_i64, 1_i64, 0_i64),
        ("doc-changelog", "book-product", Some("doc-prd"), "版本迭代记录", "git-branch", CHANGELOG_JSON, CHANGELOG_HTML, CHANGELOG_TEXT, 11_i64, 0_i64, 0_i64),
        ("doc-architecture", "book-engineering", None::<&str>, "技术架构与离线存储方案", "cpu", ARCH_JSON, ARCH_HTML, ARCH_TEXT, 20_i64, 1_i64, 0_i64),
        ("doc-personal", "book-personal", None::<&str>, "2026 年度个人计划", "target", PERSONAL_JSON, PERSONAL_HTML, PERSONAL_TEXT, 30_i64, 0_i64, 0_i64),
    ];

    for (id, book_id, parent_id, title, icon, content_json, content_html, content_text, sort_order, starred, offset_ms) in docs {
        let content_markdown = seed_markdown(id);
        let (content_json, content_html, content_text, content_markdown) =
            enrich_seed_document(id, content_json, content_html, content_text, content_markdown);
        let excerpt = make_excerpt(&content_text);
        let words = estimate_word_count(&content_text);
        let created = now - offset_ms;
        tx.execute(
            "INSERT INTO documents
                (id, book_id, parent_id, title, icon, content_json, content_html,
                 content_markdown, content_text, excerpt, word_count, is_starred,
                 is_pinned, is_deleted, sort_order, version, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, 0, ?13, 1, ?14, ?14)",
            params![
                id, book_id, parent_id, title, icon, content_json, content_html,
                content_markdown, content_text, excerpt, words, starred, sort_order, created
            ],
        )
        .map_err(|err| err.to_string())?;
        tx.execute(
            "INSERT INTO document_versions
                (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, '初始版本', ?7)",
            params![new_id(), id, title, content_json, content_html, content_markdown, created],
        )
        .map_err(|err| err.to_string())?;
    }

    tx.commit().map_err(|err| err.to_string())
}

fn seed_markdown(id: &str) -> String {
    match id {
        "doc-welcome" => "# 欢迎使用麻雀文档\n\n**麻雀**是一款本地优先、完全离线可用的知识库应用。内容默认保存在本机 SQLite 数据库中，不依赖云端服务。\n\n> 💡 所有编辑都会防抖自动保存，并保留本地版本历史。中文输入法组合期间不会触发额外渲染或快捷键。\n\n## 你可以在这里做什么\n\n- [x] 创建知识库并整理多层级文档\n- [x] 使用富文本、表格、代码块和 Markdown 快捷输入\n- [x] 插入画板、脑图、Mermaid 图表与网页嵌入\n- [ ] 使用模板快速创建文档、小记和数据表\n\n## Markdown 与快捷键\n\n输入 `#`、`-`、`>` 和 ```` ``` ```` 即可使用 Markdown 输入规则。按 Ctrl + K 搜索，按 Ctrl + / 打开光标处功能面板，按 Ctrl + S 保存。\n\n> 好的工具应该让内容本身成为主角。\n".to_string(),
        "doc-prd" => "# 麻雀桌面端产品需求文档\n\n本文定义麻雀桌面端第一阶段的离线能力、交互边界与验收标准。\n\n## 目标用户与场景\n\n- 需要离线沉淀个人或团队知识的用户\n- 关注中文输入体验和长文档编辑性能的用户\n- 需要图表、流程图和手绘图混合表达的场景\n\n## 第一阶段能力\n\n| 模块 | 能力 | 状态 |\n| --- | --- | --- |\n| 知识库 | 多知识库、文档树、收藏、回收站 | 本地可用 |\n| 编辑器 | 富文本、Markdown、版本历史 | 本地可用 |\n| 本地工具 | 画板、思维导图、图表与公式 | 本地可用 |\n".to_string(),
        "doc-changelog" => "# 版本迭代记录\n\n当前阶段：本地离线 MVP。\n\n- 0.1.0：完成桌面壳、SQLite 数据层、富文本编辑、绘图与嵌入基础能力。\n".to_string(),
        "doc-architecture" => "# 技术架构与离线存储方案\n\n桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。\n\n## 编辑器数据流\n\n1. TipTap 维护 ProseMirror 文档模型，输入过程不触发 React 整树重渲染。\n2. 内容变化后延迟序列化，并在防抖窗口结束后写入 SQLite。\n3. 版本历史保存 JSON、HTML 与 Markdown，恢复前自动备份当前内容。\n\n```typescript\ntype SaveDocument = {\n  id: string\n  title: string\n  contentJson: string\n  contentMarkdown: string\n}\n\nasync function save(input: SaveDocument) {\n  return invoke('save_document', { input })\n}\n```\n".to_string(),
        _ => "# 2026 年度个人计划\n\n把注意力放在长期有价值的事情上，持续记录，定期复盘。\n\n- [x] 完成个人知识库的离线化整理\n- [ ] 每月输出一篇深度技术文章\n- [ ] 系统学习一本技术书籍并整理读书笔记\n".to_string(),
    }
}

const PRD_RELATIONS_JSON: &str = r#",{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"相关内容"}]},{"type":"docReference","attrs":{"docId":"doc-architecture","title":"技术架构与离线存储方案","excerpt":"桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。","bookName":"研发文档","updatedAt":0}},{"type":"memoBlock","attrs":{"memoId":"memo-writing-principles","title":"写作时的三个提醒","excerpt":"先写清楚，再写漂亮。","updatedAt":0}},{"type":"databaseBlock","attrs":{"tableId":"table-content-calendar","title":"内容选题库","icon":"database"}}"#;
const PRD_RELATIONS_HTML: &str = r#"<h2>相关内容</h2><div data-type="doc-reference" data-doc-id="doc-architecture" data-doc-title="技术架构与离线存储方案" data-doc-excerpt="桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。" data-doc-book="研发文档" data-doc-updated-at="0"></div><div data-type="memo-block" data-memo-id="memo-writing-principles" data-memo-title="写作时的三个提醒" data-memo-excerpt="先写清楚，再写漂亮。" data-memo-updated-at="0"></div><div data-type="database-block" data-table-id="table-content-calendar" data-table-title="内容选题库" data-table-icon="database"></div>"#;
const PRD_RELATIONS_TEXT: &str = "相关内容 技术架构与离线存储方案 写作时的三个提醒 内容选题库";
const PRD_RELATIONS_MARKDOWN: &str = r##"## 相关内容

<div data-type="doc-reference" data-doc-id="doc-architecture" data-doc-title="技术架构与离线存储方案" data-doc-excerpt="桌面端采用 Tauri 2 + React + TypeScript，后端通过 Rust 管理 SQLite 数据库。" data-doc-book="研发文档" data-doc-updated-at="0"></div>

<div data-type="memo-block" data-memo-id="memo-writing-principles" data-memo-title="写作时的三个提醒" data-memo-excerpt="先写清楚，再写漂亮。" data-memo-updated-at="0"></div>

<div data-type="database-block" data-table-id="table-content-calendar" data-table-title="内容选题库" data-table-icon="database"></div>
"##;

const ARCH_RELATIONS_JSON: &str = r#",{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"延伸阅读"}]},{"type":"docReference","attrs":{"docId":"doc-welcome","title":"欢迎使用麻雀文档","excerpt":"麻雀是一款本地优先、完全离线可用的知识库应用。","bookName":"开始使用","updatedAt":0}}"#;
const ARCH_RELATIONS_HTML: &str = r#"<h2>延伸阅读</h2><div data-type="doc-reference" data-doc-id="doc-welcome" data-doc-title="欢迎使用麻雀文档" data-doc-excerpt="麻雀是一款本地优先、完全离线可用的知识库应用。" data-doc-book="开始使用" data-doc-updated-at="0"></div>"#;
const ARCH_RELATIONS_TEXT: &str = "延伸阅读 欢迎使用麻雀文档";
const ARCH_RELATIONS_MARKDOWN: &str = r##"## 延伸阅读

<div data-type="doc-reference" data-doc-id="doc-welcome" data-doc-title="欢迎使用麻雀文档" data-doc-excerpt="麻雀是一款本地优先、完全离线可用的知识库应用。" data-doc-book="开始使用" data-doc-updated-at="0"></div>
"##;

fn enrich_seed_document(
    id: &str,
    json: &str,
    html: &str,
    text: &str,
    markdown: String,
) -> (String, String, String, String) {
    let relations = match id {
        "doc-prd" => Some((
            PRD_RELATIONS_JSON,
            PRD_RELATIONS_HTML,
            PRD_RELATIONS_TEXT,
            PRD_RELATIONS_MARKDOWN,
        )),
        "doc-architecture" => Some((
            ARCH_RELATIONS_JSON,
            ARCH_RELATIONS_HTML,
            ARCH_RELATIONS_TEXT,
            ARCH_RELATIONS_MARKDOWN,
        )),
        _ => None,
    };
    let Some((json_blocks, html_blocks, text_block, markdown_block)) = relations else {
        return (
            json.to_string(),
            html.to_string(),
            text.to_string(),
            markdown,
        );
    };
    let merged_json = json
        .strip_suffix("]}")
        .map(|prefix| format!("{prefix}{json_blocks}]}}"))
        .unwrap_or_else(|| json.to_string());
    (
        merged_json,
        format!("{html}{html_blocks}"),
        format!("{text} {text_block}"),
        format!("{markdown}\n{markdown_block}"),
    )
}

fn map_workspace(row: &Row<'_>) -> rusqlite::Result<Workspace> {
    Ok(Workspace {
        id: row.get("id")?,
        name: row.get("name")?,
        icon: row.get("icon")?,
        color: row.get("color")?,
        sort_order: row.get("sort_order")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn map_book(row: &Row<'_>) -> rusqlite::Result<Book> {
    Ok(Book {
        id: row.get("id")?,
        workspace_id: row.get("workspace_id")?,
        name: row.get("name")?,
        description: row.get("description")?,
        icon: row.get("icon")?,
        color: row.get("color")?,
        sort_order: row.get("sort_order")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

const SUMMARY_COLUMNS: &str = "
    d.id, d.book_id, b.name AS book_name, d.parent_id, d.title, d.icon,
    d.excerpt, d.word_count, d.is_starred, d.is_pinned, d.is_deleted, d.version,
    d.sort_order, d.created_at, d.updated_at, d.deleted_at
";

fn map_summary(row: &Row<'_>) -> rusqlite::Result<DocumentSummary> {
    Ok(DocumentSummary {
        id: row.get("id")?,
        book_id: row.get("book_id")?,
        book_name: row.get("book_name")?,
        parent_id: row.get("parent_id")?,
        title: row.get("title")?,
        icon: row.get("icon")?,
        excerpt: row.get("excerpt")?,
        word_count: row.get("word_count")?,
        is_starred: row.get::<_, i64>("is_starred")? != 0,
        is_pinned: row.get::<_, i64>("is_pinned")? != 0,
        is_deleted: row.get::<_, i64>("is_deleted")? != 0,
        version: row.get("version")?,
        sort_order: row.get("sort_order")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        deleted_at: row.get("deleted_at")?,
    })
}

fn map_detail(row: &Row<'_>) -> rusqlite::Result<DocumentDetail> {
    Ok(DocumentDetail {
        id: row.get("id")?,
        book_id: row.get("book_id")?,
        book_name: row.get("book_name")?,
        parent_id: row.get("parent_id")?,
        title: row.get("title")?,
        icon: row.get("icon")?,
        content_json: row.get("content_json")?,
        content_html: row.get("content_html")?,
        content_markdown: row.get("content_markdown")?,
        content_text: row.get("content_text")?,
        excerpt: row.get("excerpt")?,
        word_count: row.get("word_count")?,
        is_starred: row.get::<_, i64>("is_starred")? != 0,
        is_pinned: row.get::<_, i64>("is_pinned")? != 0,
        is_deleted: row.get::<_, i64>("is_deleted")? != 0,
        version: row.get("version")?,
        sort_order: row.get("sort_order")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        deleted_at: row.get("deleted_at")?,
    })
}

fn map_version(row: &Row<'_>) -> rusqlite::Result<DocumentVersion> {
    Ok(DocumentVersion {
        id: row.get("id")?,
        document_id: row.get("document_id")?,
        title: row.get("title")?,
        content_json: row.get("content_json")?,
        content_html: row.get("content_html")?,
        content_markdown: row.get("content_markdown")?,
        label: row.get("label")?,
        created_at: row.get("created_at")?,
    })
}

fn map_memo(row: &Row<'_>) -> rusqlite::Result<Memo> {
    let tags_json: String = row.get("tags")?;
    Ok(Memo {
        id: row.get("id")?,
        title: row.get("title")?,
        content: row.get("content")?,
        tags: serde_json::from_str::<Vec<String>>(&tags_json).unwrap_or_default(),
        is_pinned: row.get::<_, i64>("is_pinned")? != 0,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn map_data_table(row: &Row<'_>) -> rusqlite::Result<DataTable> {
    let columns_json: String = row.get("columns")?;
    let rows_json: String = row.get("rows")?;
    Ok(DataTable {
        id: row.get("id")?,
        name: row.get("name")?,
        description: row.get("description")?,
        icon: row.get("icon")?,
        columns: serde_json::from_str(&columns_json).unwrap_or_default(),
        rows: serde_json::from_str(&rows_json).unwrap_or_default(),
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn attribute_value(tag: &str, name: &str) -> Option<String> {
    for quote in ['"', '\''] {
        let needle = format!("{name}={quote}");
        if let Some(pos) = tag.find(&needle) {
            let rest = &tag[pos + needle.len()..];
            if let Some(end) = rest.find(quote) {
                return Some(percent_decode(&rest[..end]));
            }
        }
    }
    None
}

fn hex_digit(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut output = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) =
                (hex_digit(bytes[index + 1]), hex_digit(bytes[index + 2]))
            {
                output.push((high << 4) | low);
                index += 3;
                continue;
            }
        }
        output.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&output).into_owned()
}

fn collect_html_links(
    source_doc_id: &str,
    html: &str,
    output: &mut Vec<DocumentLink>,
    seen: &mut HashSet<String>,
) {
    let kinds = [
        ("data-doc-id", "data-doc-title", "doc"),
        ("data-memo-id", "data-memo-title", "memo"),
        ("data-table-id", "data-table-title", "database"),
    ];
    for (id_attr, title_attr, target_type) in kinds {
        let needle = format!("{id_attr}=");
        let mut offset = 0;
        while let Some(relative) = html[offset..].find(&needle) {
            let position = offset + relative;
            let tag_start = html[..position].rfind('<').unwrap_or(position);
            let tag_end = html[position..]
                .find('>')
                .map(|value| position + value)
                .unwrap_or(html.len());
            let tag = &html[tag_start..tag_end.min(html.len())];
            if let Some(target_id) = attribute_value(tag, id_attr).filter(|value| !value.is_empty()) {
                let key = format!("{source_doc_id}|{target_type}|{target_id}");
                if seen.insert(key) {
                    output.push(DocumentLink {
                        source_doc_id: source_doc_id.to_string(),
                        target_type: target_type.to_string(),
                        target_id,
                        target_title: attribute_value(tag, title_attr).unwrap_or_default(),
                    });
                }
            }
            offset = position + needle.len();
        }
    }
}

fn compute_document_links(conn: &Connection) -> DbResult<Vec<DocumentLink>> {
    let document_titles = {
        let mut stmt = conn
            .prepare("SELECT id, title FROM documents")
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|err| err.to_string())?;
        let mut titles = HashMap::new();
        for row in rows {
            let (id, title) = row.map_err(|err| err.to_string())?;
            let display = if title.trim().is_empty() {
                "无标题文档".to_string()
            } else {
                title.trim().to_string()
            };
            titles.insert(id, display);
        }
        titles
    };
    let memo_titles = {
        let mut stmt = conn
            .prepare("SELECT id, title, content FROM memos")
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })
            .map_err(|err| err.to_string())?;
        let mut titles = HashMap::new();
        for row in rows {
            let (id, title, content) = row.map_err(|err| err.to_string())?;
            titles.insert(id, memo_display_title(&title, &content));
        }
        titles
    };
    let data_table_names = {
        let mut stmt = conn
            .prepare("SELECT id, name FROM data_tables")
            .map_err(|err| err.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .map_err(|err| err.to_string())?;
        let mut names = HashMap::new();
        for row in rows {
            let (id, name) = row.map_err(|err| err.to_string())?;
            let display = if name.trim().is_empty() {
                "未命名数据表".to_string()
            } else {
                name.trim().to_string()
            };
            names.insert(id, display);
        }
        names
    };
    let mut stmt = conn
        .prepare("SELECT id, content_html FROM documents WHERE is_deleted = 0")
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|err| err.to_string())?;
    let mut links = Vec::new();
    let mut seen = HashSet::new();
    for row in rows {
        let (doc_id, html) = row.map_err(|err| err.to_string())?;
        collect_html_links(&doc_id, &html, &mut links, &mut seen);
    }
    for link in &mut links {
        let live_title = match link.target_type.as_str() {
            "doc" => document_titles.get(&link.target_id),
            "memo" => memo_titles.get(&link.target_id),
            "database" => data_table_names.get(&link.target_id),
            _ => None,
        };
        if let Some(title) = live_title {
            link.target_title = title.clone();
        }
    }
    Ok(links)
}

fn strip_markdown_links(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(open) = rest.find('[') {
        output.push_str(&rest[..open]);
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find(']') {
            let after_close = &after_open[close + 1..];
            if after_close.starts_with('(') {
                if let Some(end) = after_close.find(')') {
                    output.push_str(&after_open[..close]);
                    rest = &after_close[end + 1..];
                    continue;
                }
            }
        }
        output.push('[');
        rest = after_open;
    }
    output.push_str(rest);
    output
}

fn memo_display_title(title: &str, content: &str) -> String {
    let explicit = title.trim();
    if !explicit.is_empty() {
        return truncate_chars(explicit, 28);
    }
    for raw_line in content.lines() {
        let mut line = raw_line.trim();
        for marker in [
            "- [ ] ", "- [x] ", "- [X] ", "* [ ] ", "* [x] ", "* [X] ", "+ [ ] ",
            "+ [x] ", "+ [X] ",
        ] {
            if let Some(rest) = line.strip_prefix(marker) {
                line = rest.trim_start();
                break;
            }
        }
        if let Some(rest) = line.strip_prefix("> ") {
            line = rest.trim_start();
        }
        if let Some(rest) = line.strip_prefix("- ")
            .or_else(|| line.strip_prefix("* "))
            .or_else(|| line.strip_prefix("+ "))
        {
            line = rest.trim_start();
        }
        let leading_hashes = line.chars().take_while(|ch| *ch == '#').count();
        if (1..=6).contains(&leading_hashes) {
            let rest = &line[leading_hashes..];
            if rest.starts_with(' ') {
                line = rest.trim_start();
            }
        }
        let digits = line.chars().take_while(|ch| ch.is_ascii_digit()).count();
        if digits > 0 {
            let rest = &line[digits..];
            if rest.starts_with(". ") {
                line = rest[2..].trim_start();
            }
        }
        let linked = strip_markdown_links(line);
        let cleaned: String = linked
            .chars()
            .filter(|ch| !matches!(ch, '*' | '_' | '~' | '`'))
            .collect();
        let compact = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
        if !compact.is_empty() {
            return truncate_chars(&compact, 28);
        }
    }
    "无标题小记".to_string()
}

pub fn make_excerpt(text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    truncate_chars(&compact, 140)
}

fn truncate_chars(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    let mut output: String = input.chars().take(max_chars).collect();
    output.push('…');
    output
}

pub fn estimate_word_count(text: &str) -> i64 {
    let mut count = 0_i64;
    let mut in_latin_word = false;
    for ch in text.chars() {
        let is_cjk = matches!(
            ch as u32,
            0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x2FA1F
        );
        let is_word = ch.is_alphanumeric() && !is_cjk;
        if is_cjk {
            count += 1;
            in_latin_word = false;
        } else if is_word {
            if !in_latin_word {
                count += 1;
                in_latin_word = true;
            }
        } else {
            in_latin_word = false;
        }
    }
    count
}

fn query_summary_by_id(conn: &Connection, id: &str) -> DbResult<DocumentSummary> {
    let sql = format!(
        "SELECT {SUMMARY_COLUMNS}
         FROM documents d JOIN books b ON b.id = d.book_id
         WHERE d.id = ?1"
    );
    conn.query_row(&sql, params![id], map_summary)
        .map_err(|err| err.to_string())
}

fn query_detail_by_id(conn: &Connection, id: &str) -> DbResult<DocumentDetail> {
    conn.query_row(
        "SELECT d.id, d.book_id, b.name AS book_name, d.parent_id, d.title, d.icon,
                d.content_json, d.content_html, d.content_markdown, d.content_text,
                d.excerpt, d.word_count, d.is_starred, d.is_pinned, d.is_deleted,
                d.version, d.sort_order, d.created_at, d.updated_at, d.deleted_at
         FROM documents d JOIN books b ON b.id = d.book_id
         WHERE d.id = ?1",
        params![id],
        map_detail,
    )
    .map_err(|err| err.to_string())
}

pub fn get_settings(conn: &Connection) -> DbResult<BTreeMap<String, String>> {
    let mut stmt = conn
        .prepare("SELECT key, value FROM app_settings ORDER BY key")
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|err| err.to_string())?;
    let mut settings = BTreeMap::new();
    for row in rows {
        let (key, value) = row.map_err(|err| err.to_string())?;
        settings.insert(key, value);
    }
    Ok(settings)
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> DbResult<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|err| err.to_string())?;
    Ok(())
}

pub fn get_plugin_data(
    conn: &Connection,
    plugin_id: &str,
    key: &str,
) -> DbResult<Option<String>> {
    conn.query_row(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        params![plugin_id, key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|err| err.to_string())
}

pub fn set_plugin_data(
    conn: &Connection,
    plugin_id: &str,
    key: &str,
    value: &str,
) -> DbResult<()> {
    conn.execute(
        "INSERT INTO plugin_data (plugin_id, key, value, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(plugin_id, key) DO UPDATE SET
             value = excluded.value,
             updated_at = excluded.updated_at",
        params![plugin_id, key, value, now_ms()],
    )
    .map_err(|err| err.to_string())?;
    Ok(())
}

pub fn delete_plugin_data(
    conn: &Connection,
    plugin_id: &str,
    key: &str,
) -> DbResult<()> {
    conn.execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        params![plugin_id, key],
    )
    .map_err(|err| err.to_string())?;
    Ok(())
}

pub fn list_plugin_data(
    conn: &Connection,
    plugin_id: &str,
) -> DbResult<BTreeMap<String, String>> {
    let mut stmt = conn
        .prepare("SELECT key, value FROM plugin_data WHERE plugin_id = ?1 ORDER BY key")
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map(params![plugin_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|err| err.to_string())?;
    let mut values = BTreeMap::new();
    for row in rows {
        let (key, value) = row.map_err(|err| err.to_string())?;
        values.insert(key, value);
    }
    Ok(values)
}

pub fn bootstrap(conn: &Connection) -> DbResult<BootstrapPayload> {
    let workspaces = {
        let mut stmt = conn
            .prepare("SELECT id, name, icon, color, sort_order, created_at, updated_at
                      FROM workspaces ORDER BY sort_order ASC, created_at ASC")
            .map_err(|err| err.to_string())?;
        let rows = stmt.query_map([], map_workspace).map_err(|err| err.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())?
    };
    let books = {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, name, description, icon, color, sort_order,
                             created_at, updated_at
                      FROM books ORDER BY sort_order ASC, created_at ASC")
            .map_err(|err| err.to_string())?;
        let rows = stmt.query_map([], map_book).map_err(|err| err.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())?
    };
    let documents = {
        let sql = format!(
            "SELECT {SUMMARY_COLUMNS}
             FROM documents d JOIN books b ON b.id = d.book_id
             ORDER BY d.is_deleted ASC, d.is_pinned DESC, d.sort_order ASC, d.updated_at DESC"
        );
        let mut stmt = conn.prepare(&sql).map_err(|err| err.to_string())?;
        let rows = stmt.query_map([], map_summary).map_err(|err| err.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())?
    };
    let memos = list_memos(conn)?;
    let data_tables = list_data_tables(conn)?;
    let links = compute_document_links(conn)?;
    Ok(BootstrapPayload {
        workspaces,
        books,
        documents,
        memos,
        data_tables,
        links,
        settings: get_settings(conn)?,
    })
}

pub fn get_document(conn: &Connection, id: &str) -> DbResult<DocumentDetail> {
    query_detail_by_id(conn, id)
}

pub fn create_document(conn: &mut Connection, input: CreateDocumentInput) -> DbResult<DocumentDetail> {
    let now = now_ms();
    let book_exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM books WHERE id = ?1)",
            params![input.book_id],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|err| err.to_string())?
        != 0;
    if !book_exists {
        return Err("目标知识库不存在".to_string());
    }
    if let Some(parent_id) = input.parent_id.as_deref() {
        let parent_book: Option<String> = conn
            .query_row(
                "SELECT book_id FROM documents WHERE id = ?1",
                params![parent_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|err| err.to_string())?;
        match parent_book {
            Some(parent_book_id) if parent_book_id == input.book_id => {}
            Some(_) => return Err("父文档不属于当前知识库".to_string()),
            None => return Err("父文档不存在".to_string()),
        }
    }

    let id = new_id();
    let title = input
        .title
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "无标题文档".to_string());
    let icon = input.icon.unwrap_or_else(|| "file-text".to_string());
    let has_rich_fallback = input
        .content_html
        .as_deref()
        .is_some_and(|value| !value.trim().is_empty())
        || input
            .content_markdown
            .as_deref()
            .is_some_and(|value| !value.trim().is_empty());
    let content_json = match input
        .content_json
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        Some(value) => value.to_string(),
        None if has_rich_fallback => String::new(),
        None => json!({"type":"doc","content":[{"type":"paragraph"}]}).to_string(),
    };
    let content_html = input.content_html.unwrap_or_else(|| "<p></p>".to_string());
    let content_markdown = input.content_markdown.unwrap_or_default();
    let content_text = input.content_text.unwrap_or_default();
    let excerpt = input
        .excerpt
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| make_excerpt(&content_text));
    let word_count = input
        .word_count
        .unwrap_or_else(|| estimate_word_count(&content_text));

    let sort_order: i64 = conn
        .query_row(
            "SELECT (COALESCE(MAX(sort_order), -1) + 1) * 10 FROM documents
             WHERE book_id = ?1 AND ((parent_id IS NULL AND ?2 IS NULL) OR parent_id = ?2)",
            params![input.book_id, input.parent_id],
            |row| row.get(0),
        )
        .map_err(|err| err.to_string())?;

    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO documents
            (id, book_id, parent_id, title, icon, content_json, content_html,
             content_markdown, content_text, excerpt, word_count, is_starred,
             is_pinned, is_deleted, sort_order, version, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, 0, 0, ?12, 1, ?13, ?13)",
        params![
            id, input.book_id, input.parent_id, title, icon, content_json, content_html,
            content_markdown, content_text, excerpt, word_count, sort_order, now
        ],
    )
    .map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO document_versions
            (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '初始版本', ?7)",
        params![new_id(), id, title, content_json, content_html, content_markdown, now],
    )
    .map_err(|err| err.to_string())?;
    tx.commit().map_err(|err| err.to_string())?;

    query_detail_by_id(conn, &id)
}

pub fn save_document(conn: &mut Connection, input: SaveDocumentInput) -> DbResult<DocumentSummary> {
    let existing = query_detail_by_id(conn, &input.id)?;
    let now = now_ms();
    let title = if input.title.trim().is_empty() {
        "无标题文档".to_string()
    } else {
        input.title.clone()
    };
    let excerpt = if input.excerpt.trim().is_empty() {
        make_excerpt(&input.content_text)
    } else {
        input.excerpt.clone()
    };
    let word_count = if input.word_count <= 0 {
        estimate_word_count(&input.content_text)
    } else {
        input.word_count
    };
    let content_changed =
        existing.content_json != input.content_json || existing.title != title;

    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "UPDATE documents
         SET title = ?1, icon = ?2, content_json = ?3, content_html = ?4,
             content_markdown = ?5, content_text = ?6, excerpt = ?7, word_count = ?8,
             version = version + 1, updated_at = ?9
         WHERE id = ?10",
        params![
            title, input.icon, input.content_json, input.content_html,
            input.content_markdown, input.content_text, excerpt, word_count, now, input.id
        ],
    )
    .map_err(|err| err.to_string())?;
    if content_changed {
        let latest: Option<(String, String, i64)> = tx
            .query_row(
                "SELECT content_json, title, created_at FROM document_versions
                 WHERE document_id = ?1 ORDER BY created_at DESC LIMIT 1",
                params![input.id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|err| err.to_string())?;
        let should_snapshot = match &latest {
            None => true,
            Some((last_json, last_title, created_at)) => {
                (*last_json != input.content_json || *last_title != title)
                    && now - *created_at >= 60_000
            }
        };
        if should_snapshot {
            tx.execute(
                "INSERT INTO document_versions
                    (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '自动快照', ?7)",
                params![
                    new_id(), input.id, title, input.content_json, input.content_html,
                    input.content_markdown, now
                ],
            )
            .map_err(|err| err.to_string())?;
        }
    }
    tx.commit().map_err(|err| err.to_string())?;
    query_summary_by_id(conn, &input.id)
}

pub fn toggle_star(conn: &Connection, id: &str) -> DbResult<bool> {
    conn.execute(
        "UPDATE documents SET is_starred = CASE WHEN is_starred = 0 THEN 1 ELSE 0 END
         WHERE id = ?1",
        params![id],
    )
    .map_err(|err| err.to_string())?;
    let value: i64 = conn
        .query_row("SELECT is_starred FROM documents WHERE id = ?1", params![id], |row| row.get(0))
        .map_err(|err| err.to_string())?;
    Ok(value != 0)
}

pub fn toggle_pin(conn: &Connection, id: &str) -> DbResult<bool> {
    conn.execute(
        "UPDATE documents SET is_pinned = CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END
         WHERE id = ?1",
        params![id],
    )
    .map_err(|err| err.to_string())?;
    let value: i64 = conn
        .query_row("SELECT is_pinned FROM documents WHERE id = ?1", params![id], |row| row.get(0))
        .map_err(|err| err.to_string())?;
    Ok(value != 0)
}

fn subtree_ids(conn: &Connection, root_id: &str) -> DbResult<Vec<String>> {
    let mut stmt = conn
        .prepare(
            "WITH RECURSIVE subtree(id) AS (
                SELECT id FROM documents WHERE id = ?1
                UNION ALL
                SELECT d.id FROM documents d JOIN subtree s ON d.parent_id = s.id
             )
             SELECT id FROM subtree",
        )
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map(params![root_id], |row| row.get::<_, String>(0))
        .map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())
}

pub fn trash_document(conn: &mut Connection, id: &str) -> DbResult<Vec<DocumentSummary>> {
    let ids = subtree_ids(conn, id)?;
    if ids.is_empty() {
        return Err("文档不存在".to_string());
    }
    let now = now_ms();
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    for doc_id in &ids {
        tx.execute(
            "UPDATE documents SET is_deleted = 1, deleted_at = ?1 WHERE id = ?2",
            params![now, doc_id],
        )
        .map_err(|err| err.to_string())?;
    }
    tx.commit().map_err(|err| err.to_string())?;
    ids.iter().map(|doc_id| query_summary_by_id(conn, doc_id)).collect()
}

pub fn restore_document(conn: &mut Connection, id: &str) -> DbResult<Vec<DocumentSummary>> {
    let ids = subtree_ids(conn, id)?;
    if ids.is_empty() {
        return Err("文档不存在".to_string());
    }
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    for doc_id in &ids {
        tx.execute(
            "UPDATE documents SET is_deleted = 0, deleted_at = NULL WHERE id = ?1",
            params![doc_id],
        )
        .map_err(|err| err.to_string())?;
    }
    tx.commit().map_err(|err| err.to_string())?;
    ids.iter().map(|doc_id| query_summary_by_id(conn, doc_id)).collect()
}

pub fn delete_document_permanently(conn: &mut Connection, id: &str) -> DbResult<()> {
    let ids = subtree_ids(conn, id)?;
    if ids.is_empty() {
        return Err("文档不存在".to_string());
    }
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    for doc_id in ids.iter().rev() {
        tx.execute("DELETE FROM documents WHERE id = ?1", params![doc_id])
            .map_err(|err| err.to_string())?;
    }
    tx.commit().map_err(|err| err.to_string())
}

pub fn duplicate_document(conn: &mut Connection, id: &str) -> DbResult<DocumentDetail> {
    let source = query_detail_by_id(conn, id)?;
    let new_doc_id = new_id();
    let now = now_ms();
    let title = format!("{}（副本）", source.title);
    let sort_order = source.sort_order + 1;
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO documents
            (id, book_id, parent_id, title, icon, content_json, content_html,
             content_markdown, content_text, excerpt, word_count, is_starred,
             is_pinned, is_deleted, sort_order, version, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, 0, 0, ?12, 1, ?13, ?13)",
        params![
            new_doc_id, source.book_id, source.parent_id, title, source.icon,
            source.content_json, source.content_html, source.content_markdown,
            source.content_text, source.excerpt, source.word_count, sort_order, now
        ],
    )
    .map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO document_versions
            (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '初始版本', ?7)",
        params![
            new_id(), new_doc_id, title, source.content_json, source.content_html,
            source.content_markdown, now
        ],
    )
    .map_err(|err| err.to_string())?;
    tx.commit().map_err(|err| err.to_string())?;
    query_detail_by_id(conn, &new_doc_id)
}

pub fn move_document(conn: &mut Connection, input: MoveDocumentInput) -> DbResult<DocumentSummary> {
    let source = query_detail_by_id(conn, &input.id)?;
    let book_exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM books WHERE id = ?1)",
            params![input.book_id],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|err| err.to_string())?
        != 0;
    if !book_exists {
        return Err("目标知识库不存在".to_string());
    }
    let descendant_ids = subtree_ids(conn, &input.id)?;
    if let Some(parent_id) = input.parent_id.as_deref() {
        if parent_id == input.id {
            return Err("文档不能移动到自身下面".to_string());
        }
        if descendant_ids.iter().any(|item| item == parent_id) {
            return Err("文档不能移动到自己的子文档下面".to_string());
        }
        let parent_book: Option<String> = conn
            .query_row(
                "SELECT book_id FROM documents WHERE id = ?1",
                params![parent_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|err| err.to_string())?;
        match parent_book {
            Some(book_id) if book_id == input.book_id => {}
            Some(_) => return Err("父文档不属于目标知识库".to_string()),
            None => return Err("父文档不存在".to_string()),
        }
    }
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "UPDATE documents
         SET book_id = ?1, parent_id = ?2, sort_order = COALESCE(?3, sort_order), updated_at = ?4
         WHERE id = ?5",
        params![input.book_id, input.parent_id, input.sort_order, now_ms(), input.id],
    )
    .map_err(|err| err.to_string())?;
    if source.book_id != input.book_id {
        for doc_id in descendant_ids.iter().filter(|doc_id| *doc_id != &input.id) {
            tx.execute(
                "UPDATE documents SET book_id = ?1 WHERE id = ?2",
                params![input.book_id, doc_id],
            )
            .map_err(|err| err.to_string())?;
        }
    }
    tx.commit().map_err(|err| err.to_string())?;
    query_summary_by_id(conn, &input.id)
}

pub fn create_book(
    conn: &Connection,
    name: &str,
    description: &str,
    icon: &str,
    color: &str,
) -> DbResult<Book> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("知识库名称不能为空".to_string());
    }
    let workspace_id: String = conn
        .query_row(
            "SELECT id FROM workspaces ORDER BY sort_order ASC, created_at ASC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .map_err(|err| err.to_string())?;
    let sort_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM books WHERE workspace_id = ?1",
            params![workspace_id],
            |row| row.get(0),
        )
        .map_err(|err| err.to_string())?;
    let id = new_id();
    let now = now_ms();
    conn.execute(
        "INSERT INTO books
            (id, workspace_id, name, description, icon, color, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![id, workspace_id, trimmed, description.trim(), icon, color, sort_order, now],
    )
    .map_err(|err| err.to_string())?;
    conn.query_row(
        "SELECT id, workspace_id, name, description, icon, color, sort_order, created_at, updated_at
         FROM books WHERE id = ?1",
        params![id],
        map_book,
    )
    .map_err(|err| err.to_string())
}

pub fn update_book(conn: &Connection, input: UpdateBookInput) -> DbResult<Book> {
    let current: Book = conn
        .query_row(
            "SELECT id, workspace_id, name, description, icon, color, sort_order, created_at, updated_at
             FROM books WHERE id = ?1",
            params![input.id],
            map_book,
        )
        .map_err(|err| err.to_string())?;
    let name = input
        .name
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or(current.name);
    let description = input.description.unwrap_or(current.description);
    let icon = input.icon.unwrap_or(current.icon);
    let color = input.color.unwrap_or(current.color);
    conn.execute(
        "UPDATE books SET name = ?1, description = ?2, icon = ?3, color = ?4, updated_at = ?5
         WHERE id = ?6",
        params![name, description, icon, color, now_ms(), input.id],
    )
    .map_err(|err| err.to_string())?;
    conn.query_row(
        "SELECT id, workspace_id, name, description, icon, color, sort_order, created_at, updated_at
         FROM books WHERE id = ?1",
        params![input.id],
        map_book,
    )
    .map_err(|err| err.to_string())
}

pub fn delete_book(conn: &Connection, id: &str) -> DbResult<()> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM documents WHERE book_id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|err| err.to_string())?;
    if count > 0 {
        return Err("知识库内仍有文档，无法删除".to_string());
    }
    conn.execute("DELETE FROM books WHERE id = ?1", params![id])
        .map_err(|err| err.to_string())?;
    Ok(())
}

fn normalize_memo_tags(tags: Vec<String>) -> Vec<String> {
    let mut normalized = Vec::new();
    for raw in tags {
        let tag = raw.trim();
        if tag.is_empty() || normalized.iter().any(|item: &String| item == tag) {
            continue;
        }
        normalized.push(truncate_chars(tag, 24));
        if normalized.len() >= 12 {
            break;
        }
    }
    normalized
}

pub fn list_memos(conn: &Connection) -> DbResult<Vec<Memo>> {
    let mut stmt = conn
        .prepare(
            "SELECT id, title, content, tags, is_pinned, created_at, updated_at
             FROM memos
             ORDER BY is_pinned DESC, updated_at DESC, created_at DESC",
        )
        .map_err(|err| err.to_string())?;
    let rows = stmt.query_map([], map_memo).map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())
}

fn query_memo_by_id(conn: &Connection, id: &str) -> DbResult<Memo> {
    conn.query_row(
        "SELECT id, title, content, tags, is_pinned, created_at, updated_at
         FROM memos WHERE id = ?1",
        params![id],
        map_memo,
    )
    .map_err(|_| "小记不存在".to_string())
}

pub fn create_memo(conn: &Connection, input: CreateMemoInput) -> DbResult<Memo> {
    let id = new_id();
    let now = now_ms();
    let title = input.title.unwrap_or_default().trim().to_string();
    let content = input.content.unwrap_or_default();
    let tags = normalize_memo_tags(input.tags.unwrap_or_default());
    let tags_json = serde_json::to_string(&tags).map_err(|err| err.to_string())?;
    conn.execute(
        "INSERT INTO memos (id, title, content, tags, is_pinned, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5)",
        params![id, title, content, tags_json, now],
    )
    .map_err(|err| err.to_string())?;
    query_memo_by_id(conn, &id)
}

pub fn update_memo(conn: &Connection, input: UpdateMemoInput) -> DbResult<Memo> {
    let current = query_memo_by_id(conn, &input.id)?;
    let title = input
        .title
        .map(|value| value.trim().to_string())
        .unwrap_or(current.title);
    let content = input.content.unwrap_or(current.content);
    let tags = input
        .tags
        .map(normalize_memo_tags)
        .unwrap_or(current.tags);
    let tags_json = serde_json::to_string(&tags).map_err(|err| err.to_string())?;
    conn.execute(
        "UPDATE memos SET title = ?1, content = ?2, tags = ?3, updated_at = ?4 WHERE id = ?5",
        params![title, content, tags_json, now_ms(), input.id],
    )
    .map_err(|err| err.to_string())?;
    query_memo_by_id(conn, &input.id)
}

pub fn delete_memo(conn: &Connection, id: &str) -> DbResult<()> {
    let changed = conn
        .execute("DELETE FROM memos WHERE id = ?1", params![id])
        .map_err(|err| err.to_string())?;
    if changed == 0 {
        return Err("小记不存在".to_string());
    }
    Ok(())
}

pub fn toggle_memo_pin(conn: &Connection, id: &str) -> DbResult<bool> {
    let changed = conn
        .execute(
            "UPDATE memos SET is_pinned = CASE WHEN is_pinned = 0 THEN 1 ELSE 0 END
             WHERE id = ?1",
            params![id],
        )
        .map_err(|err| err.to_string())?;
    if changed == 0 {
        return Err("小记不存在".to_string());
    }
    let pinned: i64 = conn
        .query_row(
            "SELECT is_pinned FROM memos WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|err| err.to_string())?;
    Ok(pinned != 0)
}

pub fn list_data_tables(conn: &Connection) -> DbResult<Vec<DataTable>> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, description, icon, columns, rows, created_at, updated_at
             FROM data_tables
             ORDER BY updated_at DESC, created_at DESC",
        )
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map([], map_data_table)
        .map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|err| err.to_string())
}

fn query_data_table_by_id(conn: &Connection, id: &str) -> DbResult<DataTable> {
    conn.query_row(
        "SELECT id, name, description, icon, columns, rows, created_at, updated_at
         FROM data_tables WHERE id = ?1",
        params![id],
        map_data_table,
    )
    .map_err(|_| "数据表不存在".to_string())
}

pub fn create_data_table(conn: &Connection, input: CreateDataTableInput) -> DbResult<DataTable> {
    let id = new_id();
    let now = now_ms();
    let raw_name = input.name.unwrap_or_default();
    let name = if raw_name.trim().is_empty() {
        "未命名数据表".to_string()
    } else {
        raw_name.trim().to_string()
    };
    let description = input.description.unwrap_or_default().trim().to_string();
    let icon = input.icon.unwrap_or_else(|| "database".to_string());
    let columns = input
        .columns
        .filter(|items| !items.is_empty())
        .unwrap_or_else(default_data_table_columns);
    let rows = input.rows.unwrap_or_default();
    let columns_json = serde_json::to_string(&columns).map_err(|err| err.to_string())?;
    let rows_json = serde_json::to_string(&rows).map_err(|err| err.to_string())?;
    conn.execute(
        "INSERT INTO data_tables
            (id, name, description, icon, columns, rows, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![id, name, description, icon, columns_json, rows_json, now],
    )
    .map_err(|err| err.to_string())?;
    query_data_table_by_id(conn, &id)
}

pub fn update_data_table(conn: &Connection, input: UpdateDataTableInput) -> DbResult<DataTable> {
    let current = query_data_table_by_id(conn, &input.id)?;
    let name = input
        .name
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or(current.name);
    let description = input.description.unwrap_or(current.description);
    let icon = input.icon.unwrap_or(current.icon);
    let columns = input.columns.unwrap_or(current.columns);
    let rows = input.rows.unwrap_or(current.rows);
    let columns_json = serde_json::to_string(&columns).map_err(|err| err.to_string())?;
    let rows_json = serde_json::to_string(&rows).map_err(|err| err.to_string())?;
    conn.execute(
        "UPDATE data_tables
         SET name = ?1, description = ?2, icon = ?3, columns = ?4, rows = ?5, updated_at = ?6
         WHERE id = ?7",
        params![
            name,
            description,
            icon,
            columns_json,
            rows_json,
            now_ms(),
            input.id
        ],
    )
    .map_err(|err| err.to_string())?;
    query_data_table_by_id(conn, &input.id)
}

pub fn delete_data_table(conn: &Connection, id: &str) -> DbResult<()> {
    let changed = conn
        .execute("DELETE FROM data_tables WHERE id = ?1", params![id])
        .map_err(|err| err.to_string())?;
    if changed == 0 {
        return Err("数据表不存在".to_string());
    }
    Ok(())
}

fn escape_like(query: &str) -> String {
    query
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn snippet_around(text: &str, query: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let needle: Vec<char> = query.to_lowercase().chars().collect();
    let haystack: Vec<char> = text.to_lowercase().chars().collect();
    let match_pos = if needle.is_empty() || needle.len() > haystack.len() {
        None
    } else {
        haystack.windows(needle.len()).position(|window| window == needle.as_slice())
    };
    let center = match_pos.unwrap_or(0);
    let start = center.saturating_sub(36);
    let end = (start + 132).min(chars.len());
    let mut snippet: String = chars[start..end].iter().collect();
    if start > 0 {
        snippet.insert(0, '…');
    }
    if end < chars.len() {
        snippet.push('…');
    }
    snippet
}

pub fn search_documents(conn: &Connection, query: &str) -> DbResult<Vec<SearchResult>> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let pattern = format!("%{}%", escape_like(trimmed));
    let mut stmt = conn
        .prepare(
            "SELECT d.id, d.book_id, b.name AS book_name, d.title, d.content_text, d.updated_at
             FROM documents d JOIN books b ON b.id = d.book_id
             WHERE d.is_deleted = 0
               AND (d.title LIKE ?1 ESCAPE '\\' OR d.content_text LIKE ?1 ESCAPE '\\')
             ORDER BY
               CASE WHEN d.title = ?2 THEN 0
                    WHEN d.title LIKE ?1 ESCAPE '\\' THEN 1
                    ELSE 2 END,
               d.updated_at DESC
             LIMIT 40",
        )
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map(params![pattern, trimmed], |row| {
            let title: String = row.get("title")?;
            let content: String = row.get("content_text")?;
            Ok(SearchResult {
                id: row.get("id")?,
                book_id: row.get("book_id")?,
                book_name: row.get("book_name")?,
                excerpt: snippet_around(&content, trimmed),
                title,
                updated_at: row.get("updated_at")?,
            })
        })
        .map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())
}

pub fn list_versions(conn: &Connection, document_id: &str) -> DbResult<Vec<DocumentVersion>> {
    let mut stmt = conn
        .prepare(
            "SELECT id, document_id, title, content_json, content_html, content_markdown,
                    label, created_at
             FROM document_versions
             WHERE document_id = ?1
             ORDER BY created_at DESC",
        )
        .map_err(|err| err.to_string())?;
    let rows = stmt
        .query_map(params![document_id], map_version)
        .map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|err| err.to_string())
}

pub fn snapshot_document(conn: &mut Connection, input: SnapshotInput) -> DbResult<DocumentVersion> {
    let doc = query_detail_by_id(conn, &input.document_id)?;
    let id = new_id();
    let now = now_ms();
    let label = input
        .label
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "手动保存".to_string());
    conn.execute(
        "INSERT INTO document_versions
            (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, doc.id, doc.title, doc.content_json, doc.content_html, doc.content_markdown, label, now],
    )
    .map_err(|err| err.to_string())?;
    conn.query_row(
        "SELECT id, document_id, title, content_json, content_html, content_markdown,
                label, created_at
         FROM document_versions WHERE id = ?1",
        params![id],
        map_version,
    )
    .map_err(|err| err.to_string())
}

pub fn restore_version(conn: &mut Connection, version_id: &str) -> DbResult<DocumentDetail> {
    let version: DocumentVersion = conn
        .query_row(
            "SELECT id, document_id, title, content_json, content_html, content_markdown,
                    label, created_at
             FROM document_versions WHERE id = ?1",
            params![version_id],
            map_version,
        )
        .map_err(|err| err.to_string())?;
    let current = query_detail_by_id(conn, &version.document_id)?;
    let now = now_ms();
    let text = strip_html(&version.content_html);
    let tx = conn.transaction().map_err(|err| err.to_string())?;
    tx.execute(
        "INSERT INTO document_versions
            (id, document_id, title, content_json, content_html, content_markdown, label, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '恢复前自动备份', ?7)",
        params![
            new_id(), current.id, current.title, current.content_json, current.content_html,
            current.content_markdown, now
        ],
    )
    .map_err(|err| err.to_string())?;
    tx.execute(
        "UPDATE documents
         SET title = ?1, content_json = ?2, content_html = ?3, content_markdown = ?4,
             content_text = ?5, excerpt = ?6, word_count = ?7,
             version = version + 1, updated_at = ?8
         WHERE id = ?9",
        params![
            version.title, version.content_json, version.content_html, version.content_markdown,
            text, make_excerpt(&text), estimate_word_count(&text), now, current.id
        ],
    )
    .map_err(|err| err.to_string())?;
    tx.commit().map_err(|err| err.to_string())?;
    query_detail_by_id(conn, &current.id)
}

fn strip_html(html: &str) -> String {
    let mut output = String::with_capacity(html.len());
    let mut inside_tag = false;
    for ch in html.chars() {
        match ch {
            '<' => inside_tag = true,
            '>' => {
                inside_tag = false;
                output.push(' ');
            }
            _ if !inside_tag => output.push(ch),
            _ => {}
        }
    }
    output
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DataRow;

    fn test_connection() -> Connection {
        let mut conn = Connection::open_in_memory().expect("open in-memory database");
        initialize_database(&mut conn).expect("initialize database");
        conn
    }

    #[test]
    fn seeded_bootstrap_contains_hierarchy() {
        let conn = test_connection();
        let payload = bootstrap(&conn).expect("bootstrap");
        assert_eq!(payload.workspaces.len(), 1);
        assert_eq!(payload.books.len(), 4);
        assert_eq!(payload.documents.len(), 5);
        assert_eq!(payload.memos.len(), 2);
        assert!(payload.memos[0].is_pinned);
        assert!(payload
            .documents
            .iter()
            .any(|doc| doc.id == "doc-changelog" && doc.parent_id.as_deref() == Some("doc-prd")));
    }

    #[test]
    fn seeded_relations_power_backlinks_and_graph() {
        let conn = test_connection();
        let payload = bootstrap(&conn).expect("bootstrap");
        let prd_links: Vec<_> = payload
            .links
            .iter()
            .filter(|link| link.source_doc_id == "doc-prd")
            .collect();
        assert_eq!(prd_links.len(), 3);
        assert!(prd_links
            .iter()
            .any(|link| link.target_type == "doc" && link.target_id == "doc-architecture"));
        assert!(prd_links
            .iter()
            .any(|link| link.target_type == "memo" && link.target_id == "memo-writing-principles"));
        assert!(prd_links
            .iter()
            .any(|link| link.target_type == "database" && link.target_id == "table-content-calendar"));
        assert!(payload
            .links
            .iter()
            .any(|link| link.source_doc_id == "doc-architecture" && link.target_id == "doc-welcome"));
        let prd = get_document(&conn, "doc-prd").expect("prd detail");
        let parsed: serde_json::Value =
            serde_json::from_str(&prd.content_json).expect("valid prd content json");
        let types: Vec<_> = parsed["content"]
            .as_array()
            .expect("prd content array")
            .iter()
            .filter_map(|node| node["type"].as_str())
            .collect();
        assert!(types.contains(&"docReference"));
        assert!(types.contains(&"memoBlock"));
        assert!(types.contains(&"databaseBlock"));
    }

    #[test]
    fn create_save_search_trash_and_restore_document() {
        let mut conn = test_connection();
        let doc = create_document(
            &mut conn,
            CreateDocumentInput {
                book_id: "book-product".to_string(),
                parent_id: None,
                title: Some("离线检索验收".to_string()),
                icon: None,
                content_json: None,
                content_html: None,
                content_markdown: None,
                content_text: Some("中文关键词：麻雀离线搜索".to_string()),
                excerpt: None,
                word_count: None,
            },
        )
        .expect("create document");
        let saved = save_document(
            &mut conn,
            SaveDocumentInput {
                id: doc.id.clone(),
                title: "离线检索验收（更新）".to_string(),
                icon: "file-text".to_string(),
                content_json: r#"{"type":"doc","content":[{"type":"paragraph"}]}"#.to_string(),
                content_html: "<p>中文关键词：麻雀离线搜索，支持版本历史。</p>".to_string(),
                content_markdown: "中文关键词：麻雀离线搜索，支持版本历史。".to_string(),
                content_text: "中文关键词：麻雀离线搜索，支持版本历史。".to_string(),
                excerpt: String::new(),
                word_count: 0,
            },
        )
        .expect("save document");
        assert_eq!(saved.title, "离线检索验收（更新）");
        assert_eq!(saved.version, 2);
        let results = search_documents(&conn, "离线搜索").expect("search");
        assert!(results.iter().any(|item| item.id == doc.id));
        let trashed = trash_document(&mut conn, &doc.id).expect("trash");
        assert!(trashed[0].is_deleted);
        assert!(search_documents(&conn, "离线搜索").expect("search after trash").is_empty());
        let restored = restore_document(&mut conn, &doc.id).expect("restore");
        assert!(!restored[0].is_deleted);
        delete_document_permanently(&mut conn, &doc.id).expect("delete permanently");
        assert!(get_document(&conn, &doc.id).is_err());
    }

    #[test]
    fn snapshot_and_restore_version() {
        let mut conn = test_connection();
        let snapshot = snapshot_document(
            &mut conn,
            SnapshotInput {
                document_id: "doc-welcome".to_string(),
                label: Some("测试快照".to_string()),
            },
        )
        .expect("snapshot");
        assert_eq!(snapshot.label, "测试快照");
        let doc = get_document(&conn, "doc-welcome").expect("get document");
        save_document(
            &mut conn,
            SaveDocumentInput {
                id: doc.id.clone(),
                title: "临时标题".to_string(),
                icon: doc.icon.clone(),
                content_json: r#"{"type":"doc","content":[{"type":"text","text":"临时"}]}"#.to_string(),
                content_html: "<h1>临时标题</h1><p>临时内容</p>".to_string(),
                content_markdown: "临时内容".to_string(),
                content_text: "临时内容".to_string(),
                excerpt: String::new(),
                word_count: 4,
            },
        )
        .expect("save temporary content");
        let restored = restore_version(&mut conn, &snapshot.id).expect("restore version");
        assert_ne!(restored.title, "临时标题");
        let versions = list_versions(&conn, "doc-welcome").expect("list versions");
        assert!(versions.iter().any(|item| item.label == "恢复前自动备份"));
        assert!(versions.iter().any(|item| item.label == "测试快照"));
    }

    #[test]
    fn hierarchy_operations_keep_children_consistent() {
        let mut conn = test_connection();
        let duplicate = duplicate_document(&mut conn, "doc-prd").expect("duplicate");
        assert!(duplicate.title.ends_with("（副本）"));
        assert!(!duplicate.is_starred);
        let grandchild = create_document(
            &mut conn,
            CreateDocumentInput {
                book_id: "book-product".to_string(),
                parent_id: Some("doc-changelog".to_string()),
                title: Some("三级子文档".to_string()),
                icon: None,
                content_json: None,
                content_html: None,
                content_markdown: None,
                content_text: Some("移动知识库时也必须跟随祖先".to_string()),
                excerpt: None,
                word_count: None,
            },
        )
        .expect("create grandchild");
        let moved = move_document(
            &mut conn,
            MoveDocumentInput {
                id: "doc-prd".to_string(),
                book_id: "book-engineering".to_string(),
                parent_id: None,
                sort_order: Some(5),
            },
        )
        .expect("move document");
        assert_eq!(moved.book_id, "book-engineering");
        let moved_child = get_document(&conn, "doc-changelog").expect("get moved child");
        let moved_grandchild = get_document(&conn, &grandchild.id).expect("get moved grandchild");
        assert_eq!(moved_child.book_id, "book-engineering");
        assert_eq!(moved_grandchild.book_id, "book-engineering");
        let moved_into_child = move_document(
            &mut conn,
            MoveDocumentInput {
                id: "doc-prd".to_string(),
                book_id: "book-engineering".to_string(),
                parent_id: Some("doc-changelog".to_string()),
                sort_order: None,
            },
        );
        assert!(moved_into_child.is_err());
    }

    #[test]
    fn desktop_commands_trim_titles_and_validate_move_target() {
        let mut conn = test_connection();
        let doc = create_document(
            &mut conn,
            CreateDocumentInput {
                book_id: "book-product".to_string(),
                parent_id: None,
                title: Some("  带空格的标题  ".to_string()),
                icon: None,
                content_json: None,
                content_html: None,
                content_markdown: None,
                content_text: None,
                excerpt: None,
                word_count: None,
            },
        )
        .expect("create document");
        assert_eq!(doc.title, "带空格的标题");
        let snapshot = snapshot_document(
            &mut conn,
            SnapshotInput {
                document_id: doc.id.clone(),
                label: Some("  手动快照  ".to_string()),
            },
        )
        .expect("snapshot");
        assert_eq!(snapshot.label, "手动快照");
        let invalid_move = move_document(
            &mut conn,
            MoveDocumentInput {
                id: doc.id,
                book_id: "book-missing".to_string(),
                parent_id: None,
                sort_order: None,
            },
        );
        assert!(invalid_move.is_err());
    }

    #[test]
    fn markdown_word_count_handles_chinese_and_latin() {
        assert_eq!(estimate_word_count("中文 test words 123"), 5);
        assert_eq!(estimate_word_count("你好，世界"), 4);
    }

    #[test]
    fn memo_crud_search_source_and_pin() {
        let conn = test_connection();
        let created = create_memo(
            &conn,
            CreateMemoInput {
                title: Some("灵感小记".to_string()),
                content: Some("记录一条可被文档引用的内容".to_string()),
                tags: Some(vec![" 灵感 ".to_string(), "灵感".to_string(), "写作".to_string()]),
            },
        )
        .expect("create memo");
        assert_eq!(created.tags, vec!["灵感", "写作"]);
        assert!(!created.is_pinned);

        let updated = update_memo(
            &conn,
            UpdateMemoInput {
                id: created.id.clone(),
                title: None,
                content: Some("更新后的内容".to_string()),
                tags: None,
            },
        )
        .expect("update memo");
        assert_eq!(updated.title, "灵感小记");
        assert_eq!(updated.content, "更新后的内容");
        assert!(toggle_memo_pin(&conn, &created.id).expect("toggle memo pin"));
        let memos = list_memos(&conn).expect("list memos");
        assert!(memos.iter().any(|item| item.id == created.id && item.is_pinned));
        delete_memo(&conn, &created.id).expect("delete memo");
        assert!(list_memos(&conn)
            .expect("list after delete")
            .iter()
            .all(|item| item.id != created.id));
    }

    #[test]
    fn html_links_decode_attributes_and_deduplicate() {
        let mut links = Vec::new();
        let mut seen = HashSet::new();
        let html = concat!(
            "<div data-type=\"doc-reference\" data-doc-id=\"doc-prd\" ",
            "data-doc-title=\"%E9%BA%BB%E9%9B%80\"></div>",
            "<div data-type=\"memo-block\" data-memo-id=\"memo-1\" ",
            "data-memo-title=\"%E5%B0%8F%E8%AE%B0\"></div>",
            "<div data-type=\"database-block\" data-table-id=\"table-1\" ",
            "data-table-title=\"%E6%95%B0%E6%8D%AE%E8%A1%A8\"></div>",
            "<div data-type=\"doc-reference\" data-doc-id=\"doc-prd\" ",
            "data-doc-title=\"%E9%BA%BB%E9%9B%80\"></div>"
        );
        collect_html_links("doc-source", html, &mut links, &mut seen);
        assert_eq!(links.len(), 3);
        assert_eq!(links[0].target_type, "doc");
        assert_eq!(links[0].target_title, "麻雀");
        assert_eq!(links[1].target_type, "memo");
        assert_eq!(links[1].target_title, "小记");
        assert_eq!(links[2].target_type, "database");
        assert_eq!(links[2].target_title, "数据表");
    }

    #[test]
    fn data_table_crud_persists_columns_and_rows() {
        let mut conn = test_connection();
        let created = create_data_table(
            &mut conn,
            CreateDataTableInput {
                name: Some("内容日历".to_string()),
                description: Some("管理选题与排期".to_string()),
                icon: None,
                columns: Some(vec![DataColumn {
                    id: "title".to_string(),
                    name: "标题".to_string(),
                    column_type: "text".to_string(),
                    options: vec![],
                    width: Some(220.0),
                }]),
                rows: Some(vec![DataRow {
                    id: "row-1".to_string(),
                    cells: BTreeMap::from([("title".to_string(), json!("第一行"))]),
                    created_at: 1,
                    updated_at: 1,
                }]),
            },
        )
        .expect("create data table");
        assert_eq!(created.name, "内容日历");
        assert_eq!(created.columns.len(), 1);
        assert_eq!(created.rows.len(), 1);

        let updated = update_data_table(
            &mut conn,
            UpdateDataTableInput {
                id: created.id.clone(),
                name: Some("内容日历 v2".to_string()),
                description: None,
                icon: None,
                columns: None,
                rows: Some(vec![DataRow {
                    id: "row-2".to_string(),
                    cells: BTreeMap::from([("title".to_string(), json!("第二行"))]),
                    created_at: 2,
                    updated_at: 2,
                }]),
            },
        )
        .expect("update data table");
        assert_eq!(updated.name, "内容日历 v2");
        assert_eq!(updated.columns.len(), 1);
        assert_eq!(updated.rows.len(), 1);
        assert_eq!(updated.rows[0].id, "row-2");

        delete_data_table(&conn, &created.id).expect("delete data table");
        assert!(list_data_tables(&conn)
            .expect("list data tables")
            .iter()
            .all(|table| table.id != created.id));
    }

    #[test]
    fn saved_document_links_are_returned_by_bootstrap() {
        let mut conn = test_connection();
        let html = concat!(
            "<div data-type=\"doc-reference\" data-doc-id=\"doc-prd\" ",
            "data-doc-title=\"%E9%BA%BB%E9%9B%80\"></div>",
            "<div data-type=\"memo-block\" data-memo-id=\"memo-1\" ",
            "data-memo-title=\"%E5%B0%8F%E8%AE%B0\"></div>",
            "<div data-type=\"database-block\" data-table-id=\"table-1\" ",
            "data-table-title=\"%E6%95%B0%E6%8D%AE%E8%A1%A8\"></div>"
        );
        save_document(
            &mut conn,
            SaveDocumentInput {
                id: "doc-welcome".to_string(),
                title: "欢迎使用麻雀文档".to_string(),
                icon: "file-text".to_string(),
                content_json: "{}".to_string(),
                content_html: html.to_string(),
                content_markdown: String::new(),
                content_text: String::new(),
                excerpt: String::new(),
                word_count: 0,
            },
        )
        .expect("save document with references");
        let payload = bootstrap(&conn).expect("bootstrap");
        let links: Vec<_> = payload
            .links
            .iter()
            .filter(|link| link.source_doc_id == "doc-welcome")
            .collect();
        assert_eq!(links.len(), 3);
        assert!(links
            .iter()
            .any(|link| {
                link.target_type == "doc"
                    && link.target_title == "麻雀桌面端产品需求文档"
            }));
        assert!(links
            .iter()
            .any(|link| link.target_type == "memo" && link.target_title == "小记"));
        assert!(links
            .iter()
            .any(|link| link.target_type == "database" && link.target_title == "数据表"));
    }

    #[test]
    fn bootstrap_links_follow_live_target_titles_and_keep_snapshots() {
        let mut conn = test_connection();
        let html = concat!(
            "<div data-type=\"doc-reference\" data-doc-id=\"doc-architecture\" ",
            "data-doc-title=\"%E5%BF%AB%E7%85%A7%E6%96%87%E6%A1%A3\"></div>",
            "<div data-type=\"memo-block\" data-memo-id=\"memo-writing-principles\" ",
            "data-memo-title=\"%E5%BF%AB%E7%85%A7%E5%B0%8F%E8%AE%B0\"></div>",
            "<div data-type=\"database-block\" data-table-id=\"table-content-calendar\" ",
            "data-table-title=\"%E5%BF%AB%E7%85%A7%E6%95%B0%E6%8D%AE%E8%A1%A8\"></div>"
        );
        save_document(
            &mut conn,
            SaveDocumentInput {
                id: "doc-welcome".to_string(),
                title: "欢迎使用麻雀文档".to_string(),
                icon: "file-text".to_string(),
                content_json: "{}".to_string(),
                content_html: html.to_string(),
                content_markdown: String::new(),
                content_text: String::new(),
                excerpt: String::new(),
                word_count: 0,
            },
        )
        .expect("save source document");

        let architecture = get_document(&conn, "doc-architecture").expect("seeded document");
        save_document(
            &mut conn,
            SaveDocumentInput {
                id: architecture.id,
                title: "重命名后的架构文档".to_string(),
                icon: architecture.icon,
                content_json: architecture.content_json,
                content_html: architecture.content_html,
                content_markdown: architecture.content_markdown,
                content_text: architecture.content_text,
                excerpt: architecture.excerpt,
                word_count: architecture.word_count,
            },
        )
        .expect("rename linked document");
        update_memo(
            &conn,
            UpdateMemoInput {
                id: "memo-writing-principles".to_string(),
                title: Some("重命名后的小记".to_string()),
                content: None,
                tags: None,
            },
        )
        .expect("rename linked memo");
        update_data_table(
            &mut conn,
            UpdateDataTableInput {
                id: "table-content-calendar".to_string(),
                name: Some("重命名后的数据表".to_string()),
                description: None,
                icon: None,
                columns: None,
                rows: None,
            },
        )
        .expect("rename linked data table");

        let payload = bootstrap(&conn).expect("bootstrap after renames");
        let links = |payload: &BootstrapPayload| {
            payload
                .links
                .iter()
                .filter(|link| link.source_doc_id == "doc-welcome")
                .cloned()
                .collect::<Vec<_>>()
        };
        let renamed = links(&payload);
        assert_eq!(renamed.len(), 3);
        assert!(renamed.iter().any(|link| {
            link.target_type == "doc" && link.target_title == "重命名后的架构文档"
        }));
        assert!(renamed.iter().any(|link| {
            link.target_type == "memo" && link.target_title == "重命名后的小记"
        }));
        assert!(renamed.iter().any(|link| {
            link.target_type == "database" && link.target_title == "重命名后的数据表"
        }));

        trash_document(&mut conn, "doc-architecture").expect("trash linked document");
        let payload = bootstrap(&conn).expect("bootstrap after trashing target");
        assert!(links(&payload).iter().any(|link| {
            link.target_type == "doc" && link.target_title == "重命名后的架构文档"
        }));

        delete_document_permanently(&mut conn, "doc-architecture")
            .expect("delete linked document permanently");
        delete_memo(&conn, "memo-writing-principles").expect("delete linked memo");
        delete_data_table(&conn, "table-content-calendar").expect("delete linked data table");
        let payload = bootstrap(&conn).expect("bootstrap after deleting targets");
        let missing = links(&payload);
        assert_eq!(missing.len(), 3);
        assert!(missing
            .iter()
            .any(|link| link.target_type == "doc" && link.target_title == "快照文档"));
        assert!(missing
            .iter()
            .any(|link| link.target_type == "memo" && link.target_title == "快照小记"));
        assert!(missing
            .iter()
            .any(|link| link.target_type == "database" && link.target_title == "快照数据表"));
    }

    #[test]
    fn migration_backs_up_legacy_database_and_preserves_data() {
        let root = std::env::temp_dir().join(format!(
            "maque-migration-test-{}",
            Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&root).expect("create temp directory");
        let db_path = root.join("maque.db");
        let backup_dir = root.join("backups");
        let mut conn = Connection::open(&db_path).expect("open file database");
        initialize_database(&mut conn).expect("initialize database");
        set_setting(&conn, "theme", "dark").expect("save custom setting");
        conn.execute(
            "UPDATE workspaces SET name = '我的知识库' WHERE id = 'workspace-default'",
            [],
        )
        .expect("customize workspace");
        conn.pragma_update(None, "user_version", 0)
            .expect("simulate legacy database");
        conn.execute("DELETE FROM schema_migrations", [])
            .expect("clear migration metadata");

        initialize_database_with_backup(&mut conn, &backup_dir)
            .expect("migrate legacy database with backup");

        let version: i64 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        let payload = bootstrap(&conn).expect("bootstrap migrated data");
        assert_eq!(payload.workspaces[0].name, "我的知识库");
        assert_eq!(payload.settings.get("theme").map(String::as_str), Some("dark"));

        let backups = std::fs::read_dir(&backup_dir)
            .expect("read backup directory")
            .collect::<Result<Vec<_>, _>>()
            .expect("collect backup files");
        assert_eq!(backups.len(), 1);
        let backup = Connection::open(backups[0].path()).expect("open backup database");
        let backup_name: String = backup
            .query_row(
                "SELECT name FROM workspaces WHERE id = 'workspace-default'",
                [],
                |row| row.get(0),
            )
            .expect("read backup workspace");
        assert_eq!(backup_name, "我的知识库");

        drop(backup);
        drop(conn);
        std::fs::remove_dir_all(&root).expect("clean temp directory");
    }

    #[test]
    fn migration_refuses_database_from_newer_app_version() {
        let mut conn = Connection::open_in_memory().expect("open in-memory database");
        configure_database(&conn).expect("configure database");
        conn.pragma_update(None, "user_version", CURRENT_SCHEMA_VERSION + 10)
            .expect("set future version");
        let error = initialize_database(&mut conn).expect_err("reject future database");
        assert!(error.contains("高于当前应用支持"));
    }

    #[test]
    fn migration_records_applied_schema_version() {
        let conn = test_connection();
        let version: i64 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("read schema version");
        assert_eq!(version, CURRENT_SCHEMA_VERSION);
        let recorded: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM schema_migrations WHERE version = ?1",
                params![CURRENT_SCHEMA_VERSION],
                |row| row.get(0),
            )
            .expect("count migration records");
        assert_eq!(recorded, 1);
    }

    #[test]
    fn plugin_data_round_trips_by_plugin_and_key() {
        let conn = test_connection();
        assert_eq!(
            get_plugin_data(&conn, "todos", "items").expect("read empty plugin data"),
            None
        );
        set_plugin_data(&conn, "todos", "items", r#"[{"id":"1"}]"#)
            .expect("write plugin data");
        set_plugin_data(&conn, "todos", "view", "open")
            .expect("write second plugin key");
        set_plugin_data(&conn, "stickers", "items", "[]")
            .expect("write another plugin");
        assert_eq!(
            get_plugin_data(&conn, "todos", "items").expect("read plugin data"),
            Some(r#"[{"id":"1"}]"#.to_string())
        );
        let todos = list_plugin_data(&conn, "todos").expect("list plugin data");
        assert_eq!(todos.len(), 2);
        assert_eq!(todos.get("view").map(String::as_str), Some("open"));
        delete_plugin_data(&conn, "todos", "view").expect("delete plugin key");
        assert_eq!(
            get_plugin_data(&conn, "todos", "view").expect("read deleted key"),
            None
        );
        assert_eq!(
            get_plugin_data(&conn, "stickers", "items").expect("other plugin kept"),
            Some("[]".to_string())
        );
    }
}
