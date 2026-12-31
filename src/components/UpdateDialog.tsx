import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Globe,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { openExternalUrl } from "../lib/desktop";
import { useAppStore } from "../store/useAppStore";
import { Modal } from "./ui/Modal";

const INSTALL_KIND_LABELS: Record<string, string> = {
  nsis: "Windows 安装程序",
  msi: "Windows MSI 安装包",
  dmg: "macOS 磁盘映像",
  appimage: "Linux AppImage",
  deb: "Linux DEB 安装包",
  rpm: "Linux RPM 安装包",
};

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = value >= 10 || unitIndex === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unitIndex]}`;
}

function formatReleaseDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `发布于 ${date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  })}`;
}

export function UpdateDialog() {
  const open = useAppStore((state) => state.updateDialogOpen);
  const info = useAppStore((state) => state.updateInfo);
  const status = useAppStore((state) => state.updateStatus);
  const error = useAppStore((state) => state.updateError);
  const progress = useAppStore((state) => state.updateProgress);
  const downloaded = useAppStore((state) => state.updateDownloaded);
  const settings = useAppStore((state) => state.settings);
  const closeUpdateDialog = useAppStore((state) => state.closeUpdateDialog);
  const startUpdateDownload = useAppStore(
    (state) => state.startUpdateDownload,
  );
  const retryUpdateInstall = useAppStore(
    (state) => state.retryUpdateInstall,
  );

  if (!open || !info) return null;

  const busy = status === "downloading" || status === "installing";
  const percent = Math.max(
    0,
    Math.min(100, Math.round(progress?.percent ?? (status === "installing" ? 100 : 0))),
  );
  const total = progress?.total || info.asset?.size || 0;
  const downloadedBytes = progress?.downloaded ?? 0;
  const sourceLabel =
    settings.updateDownloadSource === "auto"
      ? "自动选择可用 GitHub 镜像"
      : settings.updateDownloadSource === "github"
        ? "GitHub 官方直连"
        : `自定义镜像${settings.updateCustomMirror ? ` · ${settings.updateCustomMirror}` : ""}`;
  const activeSource =
    status === "downloading" && progress?.source
      ? progress.source
      : downloaded?.source || sourceLabel;
  const phaseLabel =
    status === "installing"
      ? "正在退出并安装更新…"
      : progress?.phase === "probing"
        ? "正在探测可用 GitHub 镜像…"
        : progress?.phase === "verifying"
          ? "下载完成，正在校验 SHA-256…"
          : "正在下载更新包…";

  const handleClose = () => {
    if (!busy) closeUpdateDialog();
  };

  const handlePrimaryAction = () => {
    if (!info.asset) {
      void openExternalUrl(info.releaseUrl);
      return;
    }
    if (downloaded && (status === "error" || status === "downloaded")) {
      void retryUpdateInstall();
      return;
    }
    void startUpdateDownload();
  };

  const primaryLabel = !info.asset
    ? "打开发布页面"
    : status === "downloading"
      ? progress?.phase === "probing"
        ? "正在探测下载线路…"
        : "正在下载更新包…"
      : status === "installing"
        ? "正在安装并重启…"
        : downloaded && status === "error"
          ? "重试安装"
          : downloaded && status === "downloaded"
            ? "立即安装"
          : status === "error"
            ? "重试下载"
            : "下载并安装更新";

  return (
    <Modal
      title={info.hasUpdate ? "发现新版本" : "软件更新"}
      subtitle={`当前版本 v${info.currentVersion} · 最新版本 v${info.latestVersion}`}
      onClose={handleClose}
      size="medium"
      className="update-dialog"
      closeOnEscape={!busy}
      footer={
        <>
          <span className="footer-spacer" />
          {!busy && (
            <button
              type="button"
              className="button ghost"
              onClick={closeUpdateDialog}
            >
              稍后提醒
            </button>
          )}
          <button
            type="button"
            className="button primary"
            onClick={handlePrimaryAction}
            disabled={busy || (!info.asset && !info.releaseUrl)}
          >
            {busy ? (
              <LoaderCircle size={15} className="spin" />
            ) : !info.asset ? (
              <ExternalLink size={15} />
            ) : downloaded && status === "error" ? (
              <RefreshCw size={15} />
            ) : (
              <Download size={15} />
            )}
            {primaryLabel}
          </button>
        </>
      }
    >
      <div className="update-dialog-body">
        <section className="update-hero">
          <div className="update-hero-mark">
            {info.hasUpdate ? <Sparkles size={22} /> : <CheckCircle2 size={22} />}
          </div>
          <div className="update-hero-copy">
            <span className="update-hero-eyebrow">{info.releaseName}</span>
            <div className="update-version-line">
              <span>v{info.currentVersion}</span>
              <ArrowRight size={14} />
              <strong>v{info.latestVersion}</strong>
            </div>
            {info.publishedAt && (
              <span className="update-release-date">
                {formatReleaseDate(info.publishedAt)}
              </span>
            )}
          </div>
        </section>

        {info.notes.trim() && (
          <section className="update-notes-wrap">
            <span className="update-section-label">更新内容</span>
            <pre className="update-notes">{info.notes.trim()}</pre>
          </section>
        )}

        {info.asset ? (
          <section className="update-asset-card">
            <div className="update-asset-icon">
              <Download size={18} />
            </div>
            <div className="update-asset-copy">
              <strong>{info.asset.name}</strong>
              <span>
                {INSTALL_KIND_LABELS[info.asset.installKind] ||
                  info.asset.installKind}
                {" · "}
                {formatBytes(info.asset.size)}
              </span>
            </div>
            <span className="update-verify-badge">
              <ShieldCheck size={13} />
              SHA-256 校验
            </span>
          </section>
        ) : (
          <div className="update-error-box">
            <AlertCircle size={16} />
            <span>
              最新 Release 暂未提供当前平台的自动更新安装包，请前往发布页面手动下载。
            </span>
          </div>
        )}

        <div className="update-source-row">
          <Globe size={14} />
          <span>
            {busy ? "当前下载线路" : "下载线路"}：{activeSource}
          </span>
        </div>

        {busy && (
          <section className="update-progress-card" aria-live="polite">
            <div className="update-progress-head">
              <span>
                {status === "installing" ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <LoaderCircle size={14} className="spin" />
                )}
                {phaseLabel}
              </span>
              <strong>{status === "installing" ? "100%" : `${percent}%`}</strong>
            </div>
            <div
              className="update-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            {total > 0 && (
              <div className="update-progress-meta">
                <span>
                  {formatBytes(downloadedBytes)} / {formatBytes(total)}
                </span>
                {progress?.mirror && (
                  <span className="update-progress-mirror">
                    {progress.mirror}
                  </span>
                )}
              </div>
            )}
          </section>
        )}

        {error && (
          <div className="update-error-box">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {downloaded && !busy && status === "downloaded" && (
          <div className="update-success-box">
            <CheckCircle2 size={16} />
            <span>更新包已下载并通过 SHA-256 校验，可以开始安装。</span>
          </div>
        )}

        <div className="settings-note update-migration-note">
          <Database size={15} />
          <span>
            下载完成后会自动退出并安装。新版本首次启动时会检查数据库版本；如结构发生变化，将先自动备份数据库，再在事务中执行迁移，保留现有文档、小记与多维表格数据。
          </span>
        </div>
      </div>
    </Modal>
  );
}
