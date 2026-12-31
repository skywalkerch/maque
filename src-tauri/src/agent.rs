use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSkill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentFsEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified_at: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentFileContent {
    pub path: String,
    pub name: String,
    pub mime: String,
    pub size: u64,
    pub encoding: String,
    pub content: String,
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
}

fn truncate_chars(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    input.chars().take(max_chars).collect()
}

fn collect_skill_files(
    dir: &Path,
    depth: usize,
    inside_skills: bool,
    found: &mut Vec<PathBuf>,
) -> Result<(), String> {
    if depth > 4 {
        return Ok(());
    }
    let entries = fs::read_dir(dir).map_err(|err| format!("读取目录失败：{err}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if file_name.starts_with('.') || file_name == "node_modules" {
            continue;
        }
        let file_type = match entry.file_type() {
            Ok(value) => value,
            Err(_) => continue,
        };
        if file_type.is_dir() {
            let next_inside = inside_skills || file_name.eq_ignore_ascii_case("skills");
            collect_skill_files(&path, depth + 1, next_inside, found)?;
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let is_markdown = path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("md"));
        if !is_markdown {
            continue;
        }
        let is_skill_file = file_name.eq_ignore_ascii_case("SKILL.md");
        let is_top_level_skill = inside_skills && depth <= 1;
        if is_skill_file || is_top_level_skill {
            found.push(path);
        }
    }
    Ok(())
}

fn parse_front_matter(content: &str) -> BTreeMap<String, String> {
    let mut result = BTreeMap::new();
    let trimmed = content.trim_start();
    if !trimmed.starts_with("---") {
        return result;
    }
    let mut lines = trimmed.lines();
    lines.next();
    for line in lines {
        let value = line.trim();
        if value == "---" || value == "..." {
            break;
        }
        if let Some((key, raw)) = value.split_once(':') {
            let key = key.trim().to_ascii_lowercase();
            let cleaned = raw
                .trim()
                .trim_matches(|character| character == '"' || character == '\'')
                .to_string();
            if !key.is_empty() && !cleaned.is_empty() {
                result.insert(key, cleaned);
            }
        }
    }
    result
}

fn fallback_description(content: &str) -> String {
    let body = if content.trim_start().starts_with("---") {
        content
            .splitn(3, "---")
            .nth(2)
            .unwrap_or(content)
    } else {
        content
    };
    for line in body.lines() {
        let cleaned = line
            .trim()
            .trim_start_matches('#')
            .trim_start_matches(['-', '*', '>'])
            .trim();
        if !cleaned.is_empty() {
            return truncate_chars(cleaned, 160);
        }
    }
    "本地 Agent 技能".to_string()
}

pub fn scan_agent_skills() -> Result<Vec<AgentSkill>, String> {
    let Some(home) = home_dir() else {
        return Ok(Vec::new());
    };
    let root = home.join(".agent");
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    collect_skill_files(&root, 0, false, &mut files)?;
    files.sort();
    files.dedup();
    let mut skills = Vec::new();
    for path in files {
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        let meta = parse_front_matter(&content);
        let parent_name = path
            .parent()
            .and_then(|parent| parent.file_name())
            .and_then(|name| name.to_str())
            .unwrap_or("skill")
            .to_string();
        let file_stem = path
            .file_stem()
            .and_then(|name| name.to_str())
            .unwrap_or("skill")
            .to_string();
        let name = meta
            .get("name")
            .cloned()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| {
                if file_stem.eq_ignore_ascii_case("SKILL") {
                    parent_name.clone()
                } else {
                    file_stem
                }
            });
        let description = meta
            .get("description")
            .cloned()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| fallback_description(&content));
        let path_string = path.to_string_lossy().to_string();
        skills.push(AgentSkill {
            id: path_string.clone(),
            name,
            description,
            path: path_string,
            content: truncate_chars(&content, 36_000),
        });
    }
    Ok(skills)
}

fn expand_tilde(input: &str) -> Result<PathBuf, String> {
    if input == "~" || input.starts_with("~/") || input.starts_with("~\\") {
        let Some(home) = home_dir() else {
            return Err("无法确定用户主目录".to_string());
        };
        if input.len() <= 1 {
            return Ok(home);
        }
        return Ok(home.join(&input[2..]));
    }
    Ok(PathBuf::from(input))
}

fn normalize_target(
    data_dir: &Path,
    scope: &str,
    raw_path: Option<&str>,
    allow_missing: bool,
) -> Result<PathBuf, String> {
    let workspace = data_dir.join("workspace");
    fs::create_dir_all(&workspace).map_err(|err| format!("创建工作区失败：{err}"))?;
    let workspace_canonical =
        fs::canonicalize(&workspace).map_err(|err| format!("解析工作区失败：{err}"))?;
    let system_scope = scope == "system";
    let candidate = match raw_path.map(str::trim).filter(|value| !value.is_empty()) {
        Some(value) => {
            let expanded = expand_tilde(value)?;
            if expanded.is_absolute() {
                expanded
            } else {
                workspace.join(expanded)
            }
        }
        None => workspace.clone(),
    };
    if system_scope {
        if allow_missing && !candidate.exists() {
            if let Some(parent) = candidate.parent() {
                let parent = if parent.as_os_str().is_empty() {
                    Path::new(".")
                } else {
                    parent
                };
                let canonical_parent = fs::canonicalize(parent)
                    .map_err(|_| "目标父目录不存在或无法访问".to_string())?;
                let file_name = candidate
                    .file_name()
                    .ok_or_else(|| "目标路径缺少文件名".to_string())?;
                return Ok(canonical_parent.join(file_name));
            }
        }
        return fs::canonicalize(&candidate)
            .map_err(|_| "目标路径不存在或无法访问".to_string());
    }
    if allow_missing && !candidate.exists() {
        if let Some(parent) = candidate.parent() {
            let canonical_parent = fs::canonicalize(if parent.as_os_str().is_empty() {
                Path::new(".")
            } else {
                parent
            })
            .map_err(|_| "目标父目录不存在或无法访问".to_string())?;
            let file_name = candidate
                .file_name()
                .ok_or_else(|| "目标路径缺少文件名".to_string())?;
            let normalized = canonical_parent.join(file_name);
            if !normalized.starts_with(&workspace_canonical) {
                return Err("当前权限仅允许访问麻雀工作区目录".to_string());
            }
            return Ok(normalized);
        }
    }
    let canonical = fs::canonicalize(&candidate)
        .map_err(|_| "目标路径不存在或无法访问".to_string())?;
    if !canonical.starts_with(&workspace_canonical) {
        return Err(
            "当前权限仅允许访问麻雀工作区目录；请在设置 → Agent 中开启系统目录权限".to_string(),
        );
    }
    Ok(canonical)
}

pub fn list_directory(
    data_dir: &Path,
    scope: &str,
    raw_path: Option<&str>,
) -> Result<Vec<AgentFsEntry>, String> {
    let target = normalize_target(data_dir, scope, raw_path, false)?;
    if !target.is_dir() {
        return Err("目标不是目录".to_string());
    }
    let mut entries = Vec::new();
    let reader = fs::read_dir(&target).map_err(|err| format!("读取目录失败：{err}"))?;
    for entry in reader.flatten().take(500) {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let modified_at = meta
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64);
        entries.push(AgentFsEntry {
            name: entry.file_name().to_string_lossy().to_string(),
            path: path.to_string_lossy().to_string(),
            is_dir: meta.is_dir(),
            size: if meta.is_file() { meta.len() } else { 0 },
            modified_at,
        });
    }
    entries.sort_by(|first, second| {
        second
            .is_dir
            .cmp(&first.is_dir)
            .then_with(|| first.name.to_lowercase().cmp(&second.name.to_lowercase()))
    });
    Ok(entries)
}

fn mime_for_path(path: &Path) -> &'static str {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match extension.as_str() {
        "md" | "markdown" => "text/markdown",
        "txt" | "log" => "text/plain",
        "json" => "application/json",
        "csv" => "text/csv",
        "html" | "htm" => "text/html",
        "xml" => "application/xml",
        "yaml" | "yml" => "application/yaml",
        "js" | "mjs" => "text/javascript",
        "ts" | "tsx" => "text/typescript",
        "py" => "text/x-python",
        "rs" => "text/x-rust",
        "css" => "text/css",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        _ => "application/octet-stream",
    }
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut output = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let first = chunk[0] as u32;
        let second = chunk.get(1).copied().unwrap_or(0) as u32;
        let third = chunk.get(2).copied().unwrap_or(0) as u32;
        let combined = (first << 16) | (second << 8) | third;
        output.push(TABLE[((combined >> 18) & 63) as usize] as char);
        output.push(TABLE[((combined >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            output.push(TABLE[((combined >> 6) & 63) as usize] as char);
        } else {
            output.push('=');
        }
        if chunk.len() > 2 {
            output.push(TABLE[(combined & 63) as usize] as char);
        } else {
            output.push('=');
        }
    }
    output
}

fn is_text_mime(mime: &str) -> bool {
    mime.starts_with("text/")
        || mime == "application/json"
        || mime == "application/xml"
        || mime == "application/yaml"
        || mime.ends_with("+xml")
}

pub fn read_file(
    data_dir: &Path,
    scope: &str,
    raw_path: &str,
) -> Result<AgentFileContent, String> {
    let target = normalize_target(data_dir, scope, Some(raw_path), false)?;
    if !target.is_file() {
        return Err("目标不是文件".to_string());
    }
    let meta = fs::metadata(&target).map_err(|err| format!("读取文件信息失败：{err}"))?;
    if meta.len() > 24 * 1024 * 1024 {
        return Err("文件过大，超过 24 MB 限制".to_string());
    }
    let mime = mime_for_path(&target).to_string();
    let bytes = fs::read(&target).map_err(|err| format!("读取文件失败：{err}"))?;
    let (encoding, content) = if is_text_mime(&mime) {
        let text = String::from_utf8_lossy(&bytes);
        if text.chars().count() > 180_000 {
            ("text".to_string(), truncate_chars(&text, 180_000))
        } else {
            ("text".to_string(), text.to_string())
        }
    } else if mime.starts_with("image/") || mime == "application/pdf" {
        ("base64".to_string(), encode_base64(&bytes))
    } else {
        return Err(format!("暂不支持读取该类型文件（{mime}）"));
    };
    Ok(AgentFileContent {
        path: target.to_string_lossy().to_string(),
        name: target
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("未命名文件")
            .to_string(),
        mime,
        size: meta.len(),
        encoding,
        content,
    })
}

pub fn write_file(
    data_dir: &Path,
    scope: &str,
    write_enabled: bool,
    raw_path: &str,
    content: &str,
) -> Result<String, String> {
    if !write_enabled {
        return Err(
            "当前文件权限为只读；请在设置 → Agent 中开启写入权限后再试".to_string(),
        );
    }
    let target = normalize_target(data_dir, scope, Some(raw_path), true)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("创建目录失败：{err}"))?;
    }
    fs::write(&target, content).map_err(|err| format!("写入文件失败：{err}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[cfg(windows)]
fn quote_windows_arg(value: &str) -> String {
    if value.is_empty() {
        return "\"\"".to_string();
    }
    if value.contains([' ', '\t', '"']) {
        format!("\"{}\"", value.replace('"', "\\\""))
    } else {
        value.to_string()
    }
}

pub fn mcp_stdio_exchange(
    command: &str,
    args: &[String],
    env: &BTreeMap<String, String>,
    messages: &[Value],
    timeout_ms: Option<u64>,
) -> Result<Vec<Value>, String> {
    let command = command.trim();
    if command.is_empty() {
        return Err("MCP 本地命令不能为空".to_string());
    }
    let mut process = {
        #[cfg(windows)]
        {
            let lower = command.to_ascii_lowercase();
            if lower.ends_with(".exe") || lower.ends_with(".cmd") || lower.ends_with(".bat") {
                let mut process = Command::new(command);
                process.args(args);
                process
            } else {
                let mut line = quote_windows_arg(command);
                for arg in args {
                    line.push(' ');
                    line.push_str(&quote_windows_arg(arg));
                }
                let mut process = Command::new("cmd");
                process.arg("/C").arg(line);
                process
            }
        }
        #[cfg(not(windows))]
        {
            let mut process = Command::new(command);
            process.args(args);
            process
        }
    };
    process
        .envs(env)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = process
        .spawn()
        .map_err(|err| format!("启动 MCP 进程失败：{err}"))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "无法写入 MCP 标准输入".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "无法读取 MCP 标准输出".to_string())?;
    let stderr = child.stderr.take();
    let (line_tx, line_rx) = mpsc::channel::<String>();
    let reader_handle = thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if line_tx.send(line).is_err() {
                break;
            }
        }
    });
    let stderr_handle = stderr.map(|stderr| {
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            reader
                .lines()
                .map_while(Result::ok)
                .take(24)
                .collect::<Vec<_>>()
                .join("\n")
        })
    });
    for message in messages {
        let line = serde_json::to_string(message).map_err(|err| format!("序列化失败：{err}"))?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.write_all(b"\n"))
            .and_then(|_| stdin.flush())
            .map_err(|err| format!("写入 MCP 请求失败：{err}"))?;
    }
    drop(stdin);

    let expected_ids: HashSet<String> = messages
        .iter()
        .filter_map(|message| message.get("id"))
        .map(|value| value.to_string())
        .collect();
    let mut received_ids = HashSet::new();
    let mut responses = Vec::new();
    let timeout = Duration::from_millis(timeout_ms.unwrap_or(15_000).clamp(1_000, 60_000));
    let deadline = Instant::now() + timeout;
    while received_ids.len() < expected_ids.len() {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break;
        }
        match line_rx.recv_timeout(remaining) {
            Ok(line) => {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with("Content-Length:") {
                    continue;
                }
                if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
                    if let Some(id) = value.get("id") {
                        received_ids.insert(id.to_string());
                    }
                    responses.push(value);
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => break,
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    let _ = reader_handle.join();
    let stderr_text = stderr_handle
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    if responses.is_empty() {
        let detail = if stderr_text.trim().is_empty() {
            String::new()
        } else {
            format!("：{}", truncate_chars(stderr_text.trim(), 400))
        };
        return Err(format!("MCP 进程没有返回有效响应{detail}"));
    }
    Ok(responses)
}
