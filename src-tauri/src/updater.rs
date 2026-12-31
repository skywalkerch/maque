use chrono::Utc;
use futures_util::stream::FuturesUnordered;
use futures_util::StreamExt;
use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::AsyncWriteExt;

const REPO_OWNER: &str = "skywalkerch";
const REPO_NAME: &str = "maque";
const GITHUB_API_LATEST: &str =
    "https://api.github.com/repos/skywalkerch/maque/releases/latest";
const MAX_CHECKSUM_SIZE: u64 = 2 * 1024 * 1024;
const MAX_INSTALLER_SIZE: u64 = 600 * 1024 * 1024;
const RELEASE_CACHE_TTL: Duration = Duration::from_secs(600);
const DOWNLOAD_PROGRESS_EVENT: &str = "update-download-progress";

const MIRRORS: &[(&str, &str)] = &[
    ("gh-proxy.com", "https://gh-proxy.com/"),
    ("gh-proxy.org", "https://gh-proxy.org/"),
    ("ghproxy.link", "https://ghproxy.link/"),
    ("gitproxy.click", "https://gitproxy.click/"),
    ("gh.ddlc.top", "https://gh.ddlc.top/"),
    ("ghproxy.imciel.com", "https://ghproxy.imciel.com/"),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub tag_name: String,
    pub release_name: String,
    pub published_at: Option<String>,
    pub notes: String,
    pub release_url: String,
    pub asset: Option<UpdateAsset>,
    pub has_update: bool,
    pub checked_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAsset {
    pub name: String,
    pub size: u64,
    pub sha256: Option<String>,
    pub install_kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub asset_name: String,
    pub downloaded: u64,
    pub total: u64,
    pub percent: f64,
    pub phase: String,
    pub source: String,
    pub mirror: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadResult {
    pub version: String,
    pub asset_name: String,
    pub file_size: u64,
    pub sha256: String,
    pub source: String,
    pub mirror: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallResult {
    pub message: String,
    pub auto_restart: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Clone, Deserialize)]
struct GitHubAsset {
    name: String,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Clone)]
struct SelectedAsset {
    asset: GitHubAsset,
    install_kind: &'static str,
}

#[derive(Debug, Clone)]
struct CachedRelease {
    release: GitHubRelease,
    selected: Option<SelectedAsset>,
    fetched_at: Instant,
}

#[derive(Debug, Clone)]
struct StagedUpdate {
    path: PathBuf,
    version: String,
    asset_name: String,
}

#[derive(Debug, Clone)]
struct DownloadCandidate {
    label: String,
    prefix: Option<String>,
}

impl DownloadCandidate {
    fn official() -> Self {
        Self {
            label: "GitHub 官方".to_string(),
            prefix: None,
        }
    }

    fn mirror(label: &str, prefix: &str) -> Self {
        Self {
            label: format!("{label} 镜像"),
            prefix: Some(prefix.trim_end_matches('/').to_string()),
        }
    }

    fn custom(prefix: &str) -> Self {
        Self {
            label: "自定义镜像".to_string(),
            prefix: Some(prefix.to_string()),
        }
    }

    fn apply(&self, target_url: &str) -> String {
        match &self.prefix {
            Some(prefix) => apply_mirror_prefix(prefix, target_url),
            None => target_url.to_string(),
        }
    }

    fn same_as(&self, other: &Self) -> bool {
        self.label == other.label && self.prefix == other.prefix
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SourceMode {
    Auto,
    Github,
    Custom,
}

#[derive(Default)]
pub struct UpdaterState {
    cached: Mutex<Option<CachedRelease>>,
    staged: Mutex<Option<StagedUpdate>>,
}

fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .user_agent(format!("maque-updater/{}", current_version()))
        .build()
        .map_err(|err| format!("初始化网络客户端失败：{err}"))
}

fn parse_source(source: Option<&str>) -> SourceMode {
    match source {
        Some("github") => SourceMode::Github,
        Some("custom") => SourceMode::Custom,
        _ => SourceMode::Auto,
    }
}

fn resolve_custom_mirror(
    mode: SourceMode,
    custom_mirror: Option<&str>,
) -> Result<Option<String>, String> {
    if mode != SourceMode::Custom {
        return Ok(None);
    }
    let raw = custom_mirror.unwrap_or("").trim();
    if raw.is_empty() {
        return Err("请先在设置中填写自定义 GitHub 镜像地址".to_string());
    }
    validate_mirror_url(raw).map(Some)
}

fn validate_mirror_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("自定义镜像地址不能为空".to_string());
    }
    let probe = trimmed.replace("{url}", "https://github.com/");
    let parsed = reqwest::Url::parse(&probe)
        .map_err(|_| "自定义镜像地址格式不正确，请填写 http(s) 地址".to_string())?;
    if !matches!(parsed.scheme(), "https" | "http") || parsed.host_str().is_none() {
        return Err("自定义镜像地址必须使用 http 或 https".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("自定义镜像地址不能包含账号或密码".to_string());
    }
    Ok(trimmed.to_string())
}

fn apply_mirror_prefix(prefix: &str, target_url: &str) -> String {
    if prefix.contains("{url}") {
        prefix.replace("{url}", target_url)
    } else {
        format!(
            "{}/{}",
            prefix.trim_end_matches('/'),
            target_url.trim_start_matches('/')
        )
    }
}

fn validate_tag(tag: &str) -> Result<(), String> {
    if !tag.starts_with('v')
        || tag.len() > 64
        || !tag[1..]
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '+'))
    {
        return Err("GitHub Release 的版本标签格式异常".to_string());
    }
    Ok(())
}

fn parse_release_version(tag: &str) -> Result<Version, String> {
    validate_tag(tag)?;
    Version::parse(tag.trim_start_matches('v'))
        .map_err(|_| format!("无法识别 Release 版本号：{tag}"))
}

fn validate_release(release: &GitHubRelease) -> Result<(), String> {
    if release.draft || release.prerelease {
        return Err("最新 Release 当前不是稳定版本".to_string());
    }
    validate_tag(&release.tag_name)
}

fn release_asset_url(tag: &str, file_name: &str) -> Result<String, String> {
    validate_tag(tag)?;
    validate_asset_name(file_name)?;
    Ok(format!(
        "https://github.com/{REPO_OWNER}/{REPO_NAME}/releases/download/{tag}/{file_name}"
    ))
}

fn validate_asset_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.len() > 180
        || name == "."
        || name == ".."
        || !name
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_'))
    {
        return Err("Release 安装包文件名不受信任".to_string());
    }
    Ok(())
}

fn digest_to_sha256(digest: Option<&str>) -> Option<String> {
    let value = digest?.trim();
    let hex = value.strip_prefix("sha256:").unwrap_or(value);
    if is_sha256_hex(hex) {
        Some(hex.to_ascii_lowercase())
    } else {
        None
    }
}

fn is_sha256_hex(value: &str) -> bool {
    value.len() == 64 && value.chars().all(|ch| ch.is_ascii_hexdigit())
}

fn hex_bytes(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut output, "{byte:02x}");
    }
    output
}

fn parse_checksum_file(contents: &str, asset_name: &str) -> Option<String> {
    for line in contents.lines() {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?;
        let name = parts.next().unwrap_or("").trim_start_matches('*');
        if name == asset_name && is_sha256_hex(hash) {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

fn api_url_for_candidate(candidate: &DownloadCandidate) -> String {
    candidate.apply(GITHUB_API_LATEST)
}

fn api_groups(mode: SourceMode, custom: Option<&str>) -> Vec<Vec<DownloadCandidate>> {
    let mirror_group = || {
        MIRRORS
            .iter()
            .map(|(label, prefix)| DownloadCandidate::mirror(label, prefix))
            .collect::<Vec<_>>()
    };
    match mode {
        SourceMode::Github => vec![vec![DownloadCandidate::official()]],
        SourceMode::Auto => vec![mirror_group(), vec![DownloadCandidate::official()]],
        SourceMode::Custom => {
            let mut groups = Vec::new();
            if let Some(prefix) = custom {
                groups.push(vec![DownloadCandidate::custom(prefix)]);
            }
            groups.push(mirror_group());
            groups.push(vec![DownloadCandidate::official()]);
            groups
        }
    }
}

fn download_groups(mode: SourceMode, custom: Option<&str>) -> Vec<Vec<DownloadCandidate>> {
    api_groups(mode, custom)
}

async fn fetch_release_from_candidates(
    client: &Client,
    candidates: Vec<DownloadCandidate>,
) -> Result<(GitHubRelease, String), String> {
    let mut pending = FuturesUnordered::new();
    for candidate in candidates {
        let client = client.clone();
        let url = api_url_for_candidate(&candidate);
        pending.push(async move {
            let response = client
                .get(&url)
                .timeout(Duration::from_secs(10))
                .header("Accept", "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28")
                .send()
                .await
                .map_err(|err| format!("{}: {err}", candidate.label))?;
            let status = response.status();
            if !status.is_success() {
                return Err(format!("{}: HTTP {status}", candidate.label));
            }
            let body = response
                .text()
                .await
                .map_err(|err| format!("{}: {err}", candidate.label))?;
            let release: GitHubRelease = serde_json::from_str(&body)
                .map_err(|_| format!("{}: 响应格式异常", candidate.label))?;
            validate_release(&release)?;
            Ok((release, candidate.label))
        });
    }
    let mut last_error = String::new();
    while let Some(result) = pending.next().await {
        match result {
            Ok(value) => return Ok(value),
            Err(error) => last_error = error,
        }
    }
    Err(if last_error.is_empty() {
        "无法连接 GitHub Release 或可用镜像，请检查网络后重试".to_string()
    } else {
        format!("无法连接 GitHub Release 或可用镜像，请检查网络后重试（{last_error}）")
    })
}

async fn fetch_latest_release(
    client: &Client,
    mode: SourceMode,
    custom: Option<&str>,
) -> Result<(GitHubRelease, String), String> {
    let mut last_error = String::new();
    for group in api_groups(mode, custom) {
        match fetch_release_from_candidates(client, group).await {
            Ok(value) => return Ok(value),
            Err(error) => last_error = error,
        }
    }
    Err(if last_error.is_empty() {
        "无法连接 GitHub Release 接口，请检查网络后重试".to_string()
    } else {
        last_error
    })
}

fn has_arch_token(name_lower: &str, arch: &str) -> bool {
    let tokens: &[&str] = match arch {
        "x86_64" => &["x86_64", "amd64", "x64"],
        "aarch64" | "arm64" => &["aarch64", "arm64"],
        _ => return false,
    };
    tokens.iter().any(|token| name_lower.contains(token))
}

fn pick_asset_by_extension(
    assets: &[GitHubAsset],
    extension: &str,
    arch: Option<&str>,
    preferred_substring: Option<&str>,
) -> Option<GitHubAsset> {
    let suffix = format!(".{}", extension.to_ascii_lowercase());
    let mut matches = assets
        .iter()
        .filter(|asset| {
            let lower = asset.name.to_ascii_lowercase();
            lower.ends_with(&suffix)
                && arch
                    .map(|value| has_arch_token(&lower, value))
                    .unwrap_or(true)
        })
        .cloned()
        .collect::<Vec<_>>();
    if let Some(preferred) = preferred_substring {
        matches.sort_by_key(|asset| {
            if asset.name.to_ascii_lowercase().contains(preferred) {
                0
            } else {
                1
            }
        });
    }
    matches.into_iter().next()
}

fn select_asset_for_platform(
    os: &str,
    arch: &str,
    assets: &[GitHubAsset],
) -> Option<SelectedAsset> {
    if os == "windows" {
        if let Some(asset) = pick_asset_by_extension(assets, "exe", Some(arch), Some("setup")) {
            return Some(SelectedAsset {
                asset,
                install_kind: "nsis",
            });
        }
        if let Some(asset) = pick_asset_by_extension(assets, "msi", Some(arch), None) {
            return Some(SelectedAsset {
                asset,
                install_kind: "msi",
            });
        }
        return None;
    }
    if os == "macos" {
        if let Some(asset) = pick_asset_by_extension(assets, "dmg", None, Some("universal")) {
            return Some(SelectedAsset {
                asset,
                install_kind: "dmg",
            });
        }
        return None;
    }
    if os == "linux" {
        if arch == "x86_64" {
            if let Some(asset) = pick_asset_by_extension(assets, "appimage", Some(arch), None) {
                return Some(SelectedAsset {
                    asset,
                    install_kind: "appimage",
                });
            }
        }
        if let Some(asset) = pick_asset_by_extension(assets, "deb", Some(arch), None) {
            return Some(SelectedAsset {
                asset,
                install_kind: "deb",
            });
        }
        if let Some(asset) = pick_asset_by_extension(assets, "rpm", Some(arch), None) {
            return Some(SelectedAsset {
                asset,
                install_kind: "rpm",
            });
        }
    }
    None
}

fn current_platform_asset(assets: &[GitHubAsset]) -> Option<SelectedAsset> {
    select_asset_for_platform(std::env::consts::OS, std::env::consts::ARCH, assets)
}

fn to_public_asset(selected: &SelectedAsset) -> UpdateAsset {
    UpdateAsset {
        name: selected.asset.name.clone(),
        size: selected.asset.size,
        sha256: digest_to_sha256(selected.asset.digest.as_deref()),
        install_kind: selected.install_kind.to_string(),
    }
}

async fn probe_checksum(
    client: &Client,
    candidate: DownloadCandidate,
    tag: &str,
    asset_name: &str,
    expected_digest: Option<String>,
) -> Result<(DownloadCandidate, String), String> {
    let checksum_url = candidate.apply(&release_asset_url(tag, "SHA256SUMS.txt")?);
    let response = client
        .get(&checksum_url)
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|err| format!("{}: {err}", candidate.label))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("{}: HTTP {status}", candidate.label));
    }
    if response.content_length().unwrap_or(0) > MAX_CHECKSUM_SIZE {
        return Err(format!("{}: 校验文件大小异常", candidate.label));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|err| format!("{}: {err}", candidate.label))?;
    if bytes.len() as u64 > MAX_CHECKSUM_SIZE {
        return Err(format!("{}: 校验文件大小异常", candidate.label));
    }
    let text = String::from_utf8_lossy(&bytes);
    let checksum = parse_checksum_file(&text, asset_name)
        .ok_or_else(|| format!("{}: 校验文件中缺少安装包记录", candidate.label))?;
    if let Some(expected) = expected_digest {
        if expected != checksum {
            return Err(format!("{}: 校验文件与 Release 元数据不一致", candidate.label));
        }
    }
    Ok((candidate, checksum))
}

async fn probe_group_first(
    client: &Client,
    candidates: Vec<DownloadCandidate>,
    tag: &str,
    asset_name: &str,
    expected_digest: Option<String>,
) -> Option<(DownloadCandidate, String)> {
    let mut pending = FuturesUnordered::new();
    for candidate in candidates {
        let client = client.clone();
        let tag = tag.to_string();
        let asset_name = asset_name.to_string();
        let expected_digest = expected_digest.clone();
        pending.push(async move {
            probe_checksum(&client, candidate, &tag, &asset_name, expected_digest).await
        });
    }
    while let Some(result) = pending.next().await {
        if let Ok(value) = result {
            return Some(value);
        }
    }
    None
}

fn emit_progress(app: &AppHandle, progress: &UpdateDownloadProgress) {
    let _ = app.emit(DOWNLOAD_PROGRESS_EVENT, progress);
}

#[allow(clippy::too_many_arguments)]
async fn download_and_verify(
    app: &AppHandle,
    client: &Client,
    candidate: &DownloadCandidate,
    asset: &GitHubAsset,
    tag: &str,
    expected_sha256: &str,
    updates_dir: &Path,
) -> Result<(PathBuf, u64, String), String> {
    validate_asset_name(&asset.name)?;
    let url = candidate.apply(&release_asset_url(tag, &asset.name)?);
    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|err| format!("{}: {err}", candidate.label))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("{}: HTTP {status}", candidate.label));
    }
    let mut total = response.content_length().unwrap_or(asset.size);
    if total == 0 {
        total = asset.size;
    }
    if total > MAX_INSTALLER_SIZE {
        return Err("更新包大小超出安全限制".to_string());
    }

    tokio::fs::create_dir_all(updates_dir)
        .await
        .map_err(|err| format!("创建更新缓存目录失败：{err}"))?;
    let final_path = updates_dir.join(&asset.name);
    let part_path = updates_dir.join(format!("{}.part", asset.name));
    let _ = tokio::fs::remove_file(&part_path).await;
    let mut file = tokio::fs::File::create(&part_path)
        .await
        .map_err(|err| format!("创建更新包文件失败：{err}"))?;

    let mut stream = response.bytes_stream();
    let mut hasher = Sha256::new();
    let mut downloaded = 0_u64;
    let mut last_emit = Instant::now();
    emit_progress(
        app,
        &UpdateDownloadProgress {
            asset_name: asset.name.clone(),
            downloaded: 0,
            total,
            percent: 0.0,
            phase: "downloading".to_string(),
            source: candidate.label.clone(),
            mirror: candidate.prefix.clone(),
        },
    );

    loop {
        let next = tokio::time::timeout(Duration::from_secs(45), stream.next())
            .await
            .map_err(|_| "下载超时，请更换下载线路后重试".to_string())?;
        let Some(chunk) = next else {
            break;
        };
        let chunk = chunk.map_err(|err| format!("下载中断：{err}"))?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > MAX_INSTALLER_SIZE {
            drop(file);
            let _ = tokio::fs::remove_file(&part_path).await;
            return Err("更新包大小超出安全限制".to_string());
        }
        hasher.update(&chunk);
        file.write_all(&chunk)
            .await
            .map_err(|err| format!("写入更新包失败：{err}"))?;
        if last_emit.elapsed() >= Duration::from_millis(120) {
            let percent = if total > 0 {
                (downloaded as f64 / total as f64 * 100.0).min(100.0)
            } else {
                0.0
            };
            emit_progress(
                app,
                &UpdateDownloadProgress {
                    asset_name: asset.name.clone(),
                    downloaded,
                    total,
                    percent,
                    phase: "downloading".to_string(),
                    source: candidate.label.clone(),
                    mirror: candidate.prefix.clone(),
                },
            );
            last_emit = Instant::now();
        }
    }
    file.flush()
        .await
        .map_err(|err| format!("刷新更新包文件失败：{err}"))?;
    file.sync_all()
        .await
        .map_err(|err| format!("同步更新包文件失败：{err}"))?;
    drop(file);

    let actual_sha256 = hex_bytes(&hasher.finalize());
    emit_progress(
        app,
        &UpdateDownloadProgress {
            asset_name: asset.name.clone(),
            downloaded,
            total: total.max(downloaded),
            percent: 100.0,
            phase: "verifying".to_string(),
            source: candidate.label.clone(),
            mirror: candidate.prefix.clone(),
        },
    );
    if actual_sha256 != expected_sha256 {
        let _ = tokio::fs::remove_file(&part_path).await;
        return Err(format!("{} 下载的更新包 SHA-256 校验失败", candidate.label));
    }
    let _ = tokio::fs::remove_file(&final_path).await;
    tokio::fs::rename(&part_path, &final_path)
        .await
        .map_err(|err| format!("保存更新包失败：{err}"))?;
    Ok((final_path, downloaded, actual_sha256))
}

async fn resolve_cached_release(
    client: &Client,
    state: &UpdaterState,
    mode: SourceMode,
    custom: Option<&str>,
) -> Result<(GitHubRelease, SelectedAsset), String> {
    if let Some(cached) = state
        .cached
        .lock()
        .map_err(|_| "更新状态锁不可用".to_string())?
        .as_ref()
        .cloned()
    {
        if cached.fetched_at.elapsed() < RELEASE_CACHE_TTL {
            if let Some(selected) = cached.selected {
                return Ok((cached.release, selected));
            }
        }
    }
    let (release, _) = fetch_latest_release(client, mode, custom).await?;
    let selected = current_platform_asset(&release.assets)
        .ok_or_else(|| "最新 Release 暂未提供当前平台的自动更新安装包".to_string())?;
    *state
        .cached
        .lock()
        .map_err(|_| "更新状态锁不可用".to_string())? = Some(CachedRelease {
        release: release.clone(),
        selected: Some(selected.clone()),
        fetched_at: Instant::now(),
    });
    Ok((release, selected))
}

#[tauri::command]
pub fn get_app_version() -> String {
    current_version().to_string()
}

#[tauri::command]
pub async fn check_update(
    state: State<'_, UpdaterState>,
    source: Option<String>,
    custom_mirror: Option<String>,
) -> Result<UpdateInfo, String> {
    let client = build_client()?;
    let mode = parse_source(source.as_deref());
    let custom = resolve_custom_mirror(mode, custom_mirror.as_deref())?;
    let (release, _) = fetch_latest_release(&client, mode, custom.as_deref()).await?;
    let current_version = Version::parse(current_version())
        .map_err(|_| "当前应用版本号格式异常".to_string())?;
    let latest_version = parse_release_version(&release.tag_name)?;
    let selected = current_platform_asset(&release.assets);
    let has_update = latest_version > current_version;

    *state
        .cached
        .lock()
        .map_err(|_| "更新状态锁不可用".to_string())? = Some(CachedRelease {
        release: release.clone(),
        selected: selected.clone(),
        fetched_at: Instant::now(),
    });

    let tag_name = release.tag_name.clone();
    Ok(UpdateInfo {
        current_version: current_version.to_string(),
        latest_version: latest_version.to_string(),
        release_name: release
            .name
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| format!("麻雀文档 {tag_name}")),
        published_at: release.published_at,
        notes: release.body.unwrap_or_default(),
        release_url: format!(
            "https://github.com/{REPO_OWNER}/{REPO_NAME}/releases/tag/{tag_name}"
        ),
        asset: selected.as_ref().map(to_public_asset),
        tag_name,
        has_update,
        checked_at: Utc::now().timestamp_millis(),
    })
}

#[tauri::command]
pub async fn download_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
    source: Option<String>,
    custom_mirror: Option<String>,
) -> Result<UpdateDownloadResult, String> {
    let client = build_client()?;
    let mode = parse_source(source.as_deref());
    let custom = resolve_custom_mirror(mode, custom_mirror.as_deref())?;
    let (release, selected) =
        resolve_cached_release(&client, &state, mode, custom.as_deref()).await?;
    let current_version = Version::parse(current_version())
        .map_err(|_| "当前应用版本号格式异常".to_string())?;
    let latest_version = parse_release_version(&release.tag_name)?;
    if latest_version <= current_version {
        return Err("当前已是最新版本，无需下载更新".to_string());
    }

    validate_asset_name(&selected.asset.name)?;
    if selected.asset.size > MAX_INSTALLER_SIZE {
        return Err("更新包大小超出安全限制".to_string());
    }
    let expected_digest = digest_to_sha256(selected.asset.digest.as_deref());
    let updates_dir = app
        .path()
        .app_cache_dir()
        .map_err(|err| format!("获取更新缓存目录失败：{err}"))?
        .join("updates");
    let total = selected.asset.size;
    emit_progress(
        &app,
        &UpdateDownloadProgress {
            asset_name: selected.asset.name.clone(),
            downloaded: 0,
            total,
            percent: 0.0,
            phase: "probing".to_string(),
            source: "正在探测可用 GitHub 镜像".to_string(),
            mirror: None,
        },
    );

    let mut last_error = String::new();
    for group in download_groups(mode, custom.as_deref()) {
        let mut remaining = group;
        while !remaining.is_empty() {
            let Some((candidate, checksum)) = probe_group_first(
                &client,
                remaining.clone(),
                &release.tag_name,
                &selected.asset.name,
                expected_digest.clone(),
            )
            .await
            else {
                break;
            };
            remaining.retain(|item| !item.same_as(&candidate));
            match download_and_verify(
                &app,
                &client,
                &candidate,
                &selected.asset,
                &release.tag_name,
                &checksum,
                &updates_dir,
            )
            .await
            {
                Ok((path, file_size, sha256)) => {
                    *state
                        .staged
                        .lock()
                        .map_err(|_| "更新状态锁不可用".to_string())? = Some(StagedUpdate {
                        path,
                        version: latest_version.to_string(),
                        asset_name: selected.asset.name.clone(),
                    });
                    return Ok(UpdateDownloadResult {
                        version: latest_version.to_string(),
                        asset_name: selected.asset.name.clone(),
                        file_size,
                        sha256,
                        source: candidate.label,
                        mirror: candidate.prefix,
                    });
                }
                Err(error) => last_error = error,
            }
        }
    }

    Err(if last_error.is_empty() {
        "没有可用的更新下载线路，请检查网络或在设置中更换镜像".to_string()
    } else {
        format!("更新包下载失败：{last_error}")
    })
}

#[cfg(unix)]
fn shell_single_quote(value: &str) -> String {
    value.replace('\'', "'\\''")
}

#[cfg(target_os = "windows")]
fn schedule_platform_install(app: &AppHandle, staged: &StagedUpdate) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let installer = staged
        .path
        .canonicalize()
        .unwrap_or_else(|_| staged.path.clone());
    let app_path = std::env::current_exe().map_err(|err| format!("获取应用路径失败：{err}"))?;
    let installer_text = installer.to_string_lossy().replace('\'', "''");
    let app_text = app_path.to_string_lossy().replace('\'', "''");
    let is_msi = installer
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("msi"))
        .unwrap_or(false);
    let install_step = if is_msi {
        "Start-Process -FilePath 'msiexec.exe' -ArgumentList ('/i \"' + $installer + '\" /qn /norestart') -Wait"
    } else {
        "Start-Process -FilePath $installer -ArgumentList '/S' -Wait"
    };
    let script = format!(
        r#"$ErrorActionPreference = 'SilentlyContinue'
$pidToWait = {pid}
$installer = '{installer}'
$appPath = '{app_path}'
while (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue) {{ Start-Sleep -Milliseconds 250 }}
Start-Sleep -Milliseconds 450
try {{
  {install_step}
}} catch {{}}
Start-Sleep -Milliseconds 900
$candidates = @()
foreach ($key in @(
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\麻雀文档',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\麻雀文档',
  'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\maque',
  'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\maque'
)) {{
  $location = (Get-ItemProperty -LiteralPath $key -Name InstallLocation -ErrorAction SilentlyContinue).InstallLocation
  if ($location) {{
    $location = $location.Trim().Trim('"').TrimEnd('\')
    if ($location) {{ $candidates += (Join-Path $location 'maque.exe') }}
  }}
}}
$candidates += $appPath
$candidates += (Join-Path $env:LOCALAPPDATA 'maque\maque.exe')
foreach ($candidate in $candidates) {{
  if (Test-Path -LiteralPath $candidate) {{
    try {{
      Start-Process -FilePath $candidate | Out-Null
      break
    }} catch {{}}
  }}
}}
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
"#,
        pid = std::process::id(),
        installer = installer_text,
        app_path = app_text,
        install_step = install_step,
    );
    let script_path =
        std::env::temp_dir().join(format!("maque-update-{}.ps1", uuid::Uuid::new_v4().simple()));
    let mut encoded = String::from("\u{feff}");
    encoded.push_str(&script);
    std::fs::write(&script_path, encoded)
        .map_err(|err| format!("写入安装辅助脚本失败：{err}"))?;

    Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&script_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|err| format!("启动更新安装程序失败：{err}"))?;
    let _ = app;
    Ok(())
}

#[cfg(target_os = "macos")]
fn schedule_platform_install(_app: &AppHandle, staged: &StagedUpdate) -> Result<(), String> {
    use std::process::{Command, Stdio};

    let current_exe = std::env::current_exe().map_err(|err| format!("获取应用路径失败：{err}"))?;
    let bundle = current_exe
        .ancestors()
        .find(|path| path.extension().and_then(|value| value.to_str()) == Some("app"))
        .ok_or_else(|| "无法定位当前应用 .app 包".to_string())?
        .to_path_buf();
    let installer = staged.path.to_string_lossy().to_string();
    let bundle_text = bundle.to_string_lossy().to_string();
    let script = format!(
        r#"#!/bin/sh
PID_TO_WAIT={pid}
INSTALLER='{installer}'
APP_BUNDLE='{bundle}'
while kill -0 "$PID_TO_WAIT" 2>/dev/null; do sleep 0.2; done
sleep 0.4
MOUNT=$(mktemp -d /tmp/maque-update.XXXXXX)
if hdiutil attach -nobrowse -noautoopen -mountpoint "$MOUNT" "$INSTALLER" >/dev/null 2>&1; then
  APP_SRC=$(find "$MOUNT" -maxdepth 1 -name '*.app' -print -quit)
  if [ -n "$APP_SRC" ] && [ -w "$(dirname "$APP_BUNDLE")" ]; then
    rm -rf "$APP_BUNDLE.old"
    mv "$APP_BUNDLE" "$APP_BUNDLE.old" 2>/dev/null || true
    if ditto "$APP_SRC" "$APP_BUNDLE"; then
      rm -rf "$APP_BUNDLE.old"
      hdiutil detach "$MOUNT" -quiet
      open "$APP_BUNDLE"
    else
      rm -rf "$APP_BUNDLE"
      mv "$APP_BUNDLE.old" "$APP_BUNDLE"
      hdiutil detach "$MOUNT" -quiet
      open "$INSTALLER"
    fi
  else
    hdiutil detach "$MOUNT" -quiet
    open "$INSTALLER"
  fi
else
  open "$INSTALLER"
fi
rm -f "$0"
"#,
        pid = std::process::id(),
        installer = shell_single_quote(&installer),
        bundle = shell_single_quote(&bundle_text),
    );
    let script_path =
        std::env::temp_dir().join(format!("maque-update-{}.sh", uuid::Uuid::new_v4().simple()));
    std::fs::write(&script_path, script)
        .map_err(|err| format!("写入安装辅助脚本失败：{err}"))?;
    Command::new("/bin/sh")
        .arg(&script_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|err| format!("启动更新安装程序失败：{err}"))?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn schedule_platform_install(_app: &AppHandle, staged: &StagedUpdate) -> Result<(), String> {
    use std::process::{Command, Stdio};

    let installer = staged
        .path
        .canonicalize()
        .unwrap_or_else(|_| staged.path.clone());
    let installer_text = shell_single_quote(&installer.to_string_lossy());
    let installer_dir = shell_single_quote(
        &installer
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .to_string_lossy(),
    );
    let current_exe = std::env::current_exe().map_err(|err| format!("获取应用路径失败：{err}"))?;
    let appimage_target = std::env::var("APPIMAGE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or(current_exe);
    let appimage_text = shell_single_quote(&appimage_target.to_string_lossy());
    let lower = staged.asset_name.to_ascii_lowercase();
    let install_body = if lower.ends_with(".appimage") {
        format!(
            "install -m 755 '{installer}' '{target}.new' && mv -f '{target}.new' '{target}' && '{target}'",
            installer = installer_text,
            target = appimage_text,
        )
    } else if lower.ends_with(".deb") {
        format!(
            "if command -v pkexec >/dev/null 2>&1; then pkexec dpkg -i '{installer}' || xdg-open '{dir}'; else xdg-open '{installer}'; fi",
            installer = installer_text,
            dir = installer_dir,
        )
    } else {
        format!(
            "if command -v pkexec >/dev/null 2>&1; then pkexec rpm -Uvh '{installer}' || xdg-open '{dir}'; else xdg-open '{installer}'; fi",
            installer = installer_text,
            dir = installer_dir,
        )
    };
    let script = format!(
        r#"#!/bin/sh
PID_TO_WAIT={pid}
while kill -0 "$PID_TO_WAIT" 2>/dev/null; do sleep 0.2; done
sleep 0.5
{body} >/dev/null 2>&1 &
rm -f "$0"
"#,
        pid = std::process::id(),
        body = install_body,
    );
    let script_path =
        std::env::temp_dir().join(format!("maque-update-{}.sh", uuid::Uuid::new_v4().simple()));
    std::fs::write(&script_path, script)
        .map_err(|err| format!("写入安装辅助脚本失败：{err}"))?;
    Command::new("/bin/sh")
        .arg(&script_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|err| format!("启动更新安装程序失败：{err}"))?;
    Ok(())
}

#[tauri::command]
pub fn install_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
) -> Result<UpdateInstallResult, String> {
    let staged = state
        .staged
        .lock()
        .map_err(|_| "更新状态锁不可用".to_string())?
        .clone()
        .ok_or_else(|| "尚未下载更新安装包".to_string())?;
    if !staged.path.is_file() {
        return Err("更新安装包不存在，请重新下载".to_string());
    }
    schedule_platform_install(&app, &staged)?;
    let exit_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1100));
        exit_handle.exit(0);
    });
    Ok(UpdateInstallResult {
        message: format!(
            "正在退出并安装 v{}（{}），完成后会自动重启麻雀文档",
            staged.version, staged.asset_name
        ),
        auto_restart: true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asset(name: &str, digest: Option<&str>) -> GitHubAsset {
        GitHubAsset {
            name: name.to_string(),
            size: 12_345,
            digest: digest.map(str::to_string),
        }
    }

    #[test]
    fn selects_windows_installer_for_each_architecture() {
        let assets = vec![
            asset("maque-0.1.0_x64_zh-CN.msi", None),
            asset("maque-0.1.0_x64-setup.exe", None),
            asset("maque-0.1.0_arm64-setup.exe", None),
            asset("maque-0.1.0_arm64_zh-CN.msi", None),
        ];
        let x64 = select_asset_for_platform("windows", "x86_64", &assets).expect("x64 asset");
        assert_eq!(x64.asset.name, "maque-0.1.0_x64-setup.exe");
        assert_eq!(x64.install_kind, "nsis");
        let arm64 =
            select_asset_for_platform("windows", "aarch64", &assets).expect("arm64 asset");
        assert_eq!(arm64.asset.name, "maque-0.1.0_arm64-setup.exe");
    }

    #[test]
    fn selects_macos_and_linux_assets() {
        let assets = vec![
            asset("maque-0.1.0_universal.dmg", None),
            asset("maque_0.1.0_amd64.AppImage", None),
            asset("maque_0.1.0_amd64.deb", None),
            asset("maque_0.1.0_arm64.deb", None),
            asset("maque-0.1.0-1.aarch64.rpm", None),
        ];
        let mac = select_asset_for_platform("macos", "aarch64", &assets).expect("mac asset");
        assert_eq!(mac.asset.name, "maque-0.1.0_universal.dmg");
        let linux_x64 =
            select_asset_for_platform("linux", "x86_64", &assets).expect("linux x64 asset");
        assert_eq!(linux_x64.asset.name, "maque_0.1.0_amd64.AppImage");
        let linux_arm64 =
            select_asset_for_platform("linux", "aarch64", &assets).expect("linux arm64 asset");
        assert_eq!(linux_arm64.asset.name, "maque_0.1.0_arm64.deb");
    }

    #[test]
    fn parses_checksum_and_digest_values() {
        let checksum = "a".repeat(64);
        let file = format!("{checksum}  maque-0.2.0_x64-setup.exe\n");
        assert_eq!(
            parse_checksum_file(&file, "maque-0.2.0_x64-setup.exe"),
            Some(checksum.clone())
        );
        assert!(parse_checksum_file(&file, "other.exe").is_none());
        assert_eq!(
            digest_to_sha256(Some(&format!("sha256:{checksum}"))),
            Some(checksum)
        );
        assert!(digest_to_sha256(Some("md5:1234")).is_none());
    }

    #[test]
    fn builds_mirror_and_custom_urls() {
        let target = "https://github.com/skywalkerch/maque/releases/download/v0.2.0/SHA256SUMS.txt";
        let builtin = DownloadCandidate::mirror("gh-proxy.com", "https://gh-proxy.com/");
        assert_eq!(
            builtin.apply(target),
            format!("https://gh-proxy.com/{target}")
        );
        let template = DownloadCandidate::custom("https://mirror.example/{url}?raw=1");
        assert_eq!(
            template.apply(target),
            format!("https://mirror.example/{target}?raw=1")
        );
        assert!(validate_mirror_url("javascript:alert(1)").is_err());
    }

    #[test]
    fn rejects_untrusted_asset_names() {
        assert!(validate_asset_name("../evil.exe").is_err());
        assert!(validate_asset_name("maque.exe/path").is_err());
        assert!(validate_asset_name("maque-0.2.0_x64-setup.exe").is_ok());
    }

    #[test]
    fn compares_release_versions_with_semver() {
        let latest = parse_release_version("v0.2.0").expect("parse release version");
        assert!(latest > Version::parse("0.1.0").expect("parse current version"));
        assert!(parse_release_version("v0.1.0").is_ok());
        assert!(parse_release_version("0.2.0").is_err());
    }

    #[test]
    #[ignore = "requires network access to GitHub mirrors"]
    fn live_mirror_probe_fetches_release_and_checksum() {
        let client = build_client().expect("build client");
        let (release, source) =
            tauri::async_runtime::block_on(fetch_latest_release(&client, SourceMode::Auto, None))
                .expect("fetch latest release through mirror");
        assert!(release.tag_name.starts_with('v'));
        assert!(!source.is_empty());
        let selected = current_platform_asset(&release.assets).expect("select platform asset");
        let probe = tauri::async_runtime::block_on(probe_group_first(
            &client,
            download_groups(SourceMode::Auto, None)
                .into_iter()
                .next()
                .expect("mirror group"),
            &release.tag_name,
            &selected.asset.name,
            digest_to_sha256(selected.asset.digest.as_deref()),
        ));
        assert!(probe.is_some(), "at least one built-in mirror should verify checksum");
    }
}
