mod agent;
mod mcp_server;
mod db;
mod models;
mod updater;

use models::{
    Book, BootstrapPayload, CreateDataTableInput, CreateDocumentInput, CreateMemoInput, DataTable,
    DocumentDetail, DocumentSummary, DocumentVersion, Memo, MoveDocumentInput, SaveDocumentInput,
    SearchResult, SnapshotInput, UpdateBookInput, UpdateDataTableInput, UpdateMemoInput,
};
use rusqlite::Connection;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, State};

struct AppState {
    db: Mutex<Connection>,
    data_dir: PathBuf,
}

fn with_db<T, F>(state: &State<'_, AppState>, operation: F) -> Result<T, String>
where
    F: FnOnce(&mut Connection) -> Result<T, String>,
{
    let mut connection = state
        .db
        .lock()
        .map_err(|_| "数据库连接锁不可用".to_string())?;
    operation(&mut connection)
}

#[tauri::command]
fn bootstrap(state: State<'_, AppState>) -> Result<BootstrapPayload, String> {
    with_db(&state, |conn| db::bootstrap(conn))
}

#[tauri::command]
fn get_document(state: State<'_, AppState>, id: String) -> Result<DocumentDetail, String> {
    with_db(&state, |conn| db::get_document(conn, &id))
}

#[tauri::command]
fn create_document(
    state: State<'_, AppState>,
    input: CreateDocumentInput,
) -> Result<DocumentDetail, String> {
    with_db(&state, |conn| db::create_document(conn, input))
}

#[tauri::command]
fn save_document(
    state: State<'_, AppState>,
    input: SaveDocumentInput,
) -> Result<DocumentSummary, String> {
    with_db(&state, |conn| db::save_document(conn, input))
}

#[tauri::command]
fn toggle_star(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    with_db(&state, |conn| db::toggle_star(conn, &id))
}

#[tauri::command]
fn toggle_pin(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    with_db(&state, |conn| db::toggle_pin(conn, &id))
}

#[tauri::command]
fn trash_document(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<DocumentSummary>, String> {
    with_db(&state, |conn| db::trash_document(conn, &id))
}

#[tauri::command]
fn restore_document(
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<DocumentSummary>, String> {
    with_db(&state, |conn| db::restore_document(conn, &id))
}

#[tauri::command]
fn delete_document_permanently(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| db::delete_document_permanently(conn, &id))
}

#[tauri::command]
fn duplicate_document(
    state: State<'_, AppState>,
    id: String,
) -> Result<DocumentDetail, String> {
    with_db(&state, |conn| db::duplicate_document(conn, &id))
}

#[tauri::command]
fn move_document(
    state: State<'_, AppState>,
    input: MoveDocumentInput,
) -> Result<DocumentSummary, String> {
    with_db(&state, |conn| db::move_document(conn, input))
}

#[tauri::command]
fn create_book(
    state: State<'_, AppState>,
    name: String,
    description: String,
    icon: String,
    color: String,
) -> Result<Book, String> {
    with_db(&state, |conn| {
        db::create_book(conn, &name, &description, &icon, &color)
    })
}

#[tauri::command]
fn update_book(state: State<'_, AppState>, input: UpdateBookInput) -> Result<Book, String> {
    with_db(&state, |conn| db::update_book(conn, input))
}

#[tauri::command]
fn delete_book(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| db::delete_book(conn, &id))
}

#[tauri::command]
fn create_memo(state: State<'_, AppState>, input: CreateMemoInput) -> Result<Memo, String> {
    with_db(&state, |conn| db::create_memo(conn, input))
}

#[tauri::command]
fn update_memo(state: State<'_, AppState>, input: UpdateMemoInput) -> Result<Memo, String> {
    with_db(&state, |conn| db::update_memo(conn, input))
}

#[tauri::command]
fn delete_memo(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| db::delete_memo(conn, &id))
}

#[tauri::command]
fn toggle_memo_pin(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    with_db(&state, |conn| db::toggle_memo_pin(conn, &id))
}

#[tauri::command]
fn create_data_table(
    state: State<'_, AppState>,
    input: CreateDataTableInput,
) -> Result<DataTable, String> {
    with_db(&state, |conn| db::create_data_table(conn, input))
}

#[tauri::command]
fn update_data_table(
    state: State<'_, AppState>,
    input: UpdateDataTableInput,
) -> Result<DataTable, String> {
    with_db(&state, |conn| db::update_data_table(conn, input))
}

#[tauri::command]
fn delete_data_table(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_db(&state, |conn| db::delete_data_table(conn, &id))
}

#[tauri::command]
fn search_documents(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchResult>, String> {
    with_db(&state, |conn| db::search_documents(conn, &query))
}

#[tauri::command]
fn list_versions(
    state: State<'_, AppState>,
    document_id: String,
) -> Result<Vec<DocumentVersion>, String> {
    with_db(&state, |conn| db::list_versions(conn, &document_id))
}

#[tauri::command]
fn snapshot_document(
    state: State<'_, AppState>,
    input: SnapshotInput,
) -> Result<DocumentVersion, String> {
    with_db(&state, |conn| db::snapshot_document(conn, input))
}

#[tauri::command]
fn restore_version(state: State<'_, AppState>, version_id: String) -> Result<DocumentDetail, String> {
    with_db(&state, |conn| db::restore_version(conn, &version_id))
}

#[tauri::command]
fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    with_db(&state, |conn| db::set_setting(conn, &key, &value))
}

#[tauri::command]
fn get_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<Option<String>, String> {
    with_db(&state, |conn| db::get_plugin_data(conn, &plugin_id, &key))
}

#[tauri::command]
fn set_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
    value: String,
) -> Result<(), String> {
    with_db(&state, |conn| {
        db::set_plugin_data(conn, &plugin_id, &key, &value)
    })
}

#[tauri::command]
fn delete_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<(), String> {
    with_db(&state, |conn| {
        db::delete_plugin_data(conn, &plugin_id, &key)
    })
}

#[tauri::command]
fn list_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
) -> Result<BTreeMap<String, String>, String> {
    with_db(&state, |conn| db::list_plugin_data(conn, &plugin_id))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|err| format!("读取文件失败：{err}"))
}

#[tauri::command]
fn read_binary_file(path: String, max_bytes: Option<u64>) -> Result<Vec<u8>, String> {
    let metadata = std::fs::metadata(&path).map_err(|err| format!("读取文件失败：{err}"))?;
    let limit = max_bytes.unwrap_or(48 * 1024 * 1024);
    if metadata.len() > limit {
        return Err(format!(
            "文件过大（{} MB），当前最多支持 {} MB",
            metadata.len() / (1024 * 1024),
            limit / (1024 * 1024)
        ));
    }
    std::fs::read(&path).map_err(|err| format!("读取文件失败：{err}"))
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    let target = std::path::Path::new(&path);
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|err| format!("创建目录失败：{err}"))?;
    }
    std::fs::write(target, contents).map_err(|err| format!("写入文件失败：{err}"))
}

fn agent_permissions(state: &State<'_, AppState>) -> Result<(String, bool), String> {
    with_db(state, |conn| {
        let settings = db::get_settings(conn)?;
        let scope = settings
            .get("agentFileScope")
            .cloned()
            .unwrap_or_else(|| "workspace".to_string());
        let write_enabled = settings
            .get("agentFileWrite")
            .map(|value| value == "true")
            .unwrap_or(false);
        Ok((scope, write_enabled))
    })
}

#[tauri::command]
fn scan_agent_skills() -> Result<Vec<agent::AgentSkill>, String> {
    agent::scan_agent_skills()
}

#[tauri::command]
fn agent_list_directory(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<Vec<agent::AgentFsEntry>, String> {
    let (scope, _) = agent_permissions(&state)?;
    agent::list_directory(&state.data_dir, &scope, path.as_deref())
}

#[tauri::command]
fn agent_read_file(
    state: State<'_, AppState>,
    path: String,
) -> Result<agent::AgentFileContent, String> {
    let (scope, _) = agent_permissions(&state)?;
    agent::read_file(&state.data_dir, &scope, &path)
}

#[tauri::command]
fn agent_write_file(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<String, String> {
    let (scope, write_enabled) = agent_permissions(&state)?;
    agent::write_file(
        &state.data_dir,
        &scope,
        write_enabled,
        &path,
        &content,
    )
}

#[tauri::command]
async fn mcp_stdio_exchange(
    command: String,
    args: Vec<String>,
    env: BTreeMap<String, String>,
    messages: Vec<Value>,
    timeout_ms: Option<u64>,
) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        agent::mcp_stdio_exchange(&command, &args, &env, &messages, timeout_ms)
    })
    .await
    .map_err(|err| format!("MCP 本地进程任务失败：{err}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|err| std::io::Error::other(err.to_string()))?;
            std::fs::create_dir_all(&data_dir)?;
            let database_path = data_dir.join("maque.db");
            let backup_dir = data_dir.join("backups");
            let mut connection = Connection::open(&database_path)?;
            db::initialize_database_with_backup(&mut connection, &backup_dir)
                .map_err(|err| std::io::Error::other(format!("初始化数据库失败：{err}")))?;
            app.manage(AppState {
                db: Mutex::new(connection),
                data_dir,
            });
            app.manage(updater::UpdaterState::default());
            app.manage(mcp_server::McpBridgeState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            get_document,
            create_document,
            save_document,
            toggle_star,
            toggle_pin,
            trash_document,
            restore_document,
            delete_document_permanently,
            duplicate_document,
            move_document,
            create_book,
            update_book,
            delete_book,
            create_memo,
            update_memo,
            delete_memo,
            toggle_memo_pin,
            create_data_table,
            update_data_table,
            delete_data_table,
            search_documents,
            list_versions,
            snapshot_document,
            restore_version,
            set_setting,
            get_plugin_data,
            set_plugin_data,
            delete_plugin_data,
            list_plugin_data,
            read_text_file,
            read_binary_file,
            write_text_file,
            scan_agent_skills,
            agent_list_directory,
            agent_read_file,
            agent_write_file,
            mcp_stdio_exchange,
            mcp_server::outbound_mcp_restart,
            mcp_server::outbound_mcp_status,
            mcp_server::mcp_bridge_respond,
            updater::get_app_version,
            updater::check_update,
            updater::download_update,
            updater::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running maque application");
}
