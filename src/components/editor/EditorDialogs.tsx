import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Globe2, Link2, Unlink } from "lucide-react";
import { Modal } from "../ui/Modal";
import { getEmbedDomain, resolveEmbed } from "../../editor/embed";
import { isSafeHttpUrl, normalizeUrl } from "../../lib/utils";

export function LinkDialog({
  initialUrl,
  initialText,
  hasSelection,
  onApply,
  onRemove,
  onClose,
}: {
  initialUrl: string;
  initialText: string;
  hasSelection: boolean;
  onApply: (url: string, label?: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [label, setLabel] = useState(initialText);
  const [error, setError] = useState("");

  useEffect(() => {
    setUrl(initialUrl);
    setLabel(initialText);
    setError("");
  }, [initialText, initialUrl]);

  const submit = () => {
    const normalized = normalizeUrl(url);
    if (!normalized || !isSafeHttpUrl(normalized)) {
      setError("请输入有效的 http 或 https 链接");
      return;
    }
    onApply(normalized, hasSelection ? undefined : label.trim() || normalized);
  };

  return (
    <Modal
      title={initialUrl ? "编辑链接" : "插入链接"}
      onClose={onClose}
      size="small"
      footer={
        <>
          {initialUrl && (
            <button type="button" className="button ghost danger-text" onClick={onRemove}>
              <Unlink size={15} />
              移除链接
            </button>
          )}
          <span className="footer-spacer" />
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="button primary" onClick={submit}>
            确定
          </button>
        </>
      }
    >
      <form
        className="form-stack"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label className="field">
          <span>链接地址</span>
          <div className="input-with-icon">
            <Link2 size={15} />
            <input
              autoFocus
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError("");
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                submit();
              }}
              placeholder="https://example.com"
              spellCheck={false}
            />
          </div>
        </label>
        {!hasSelection && (
          <label className="field">
            <span>显示文字</span>
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                submit();
              }}
              placeholder="可选，默认使用链接地址"
            />
          </label>
        )}
        {hasSelection && (
          <p className="field-hint">将给当前选中的文字添加链接。</p>
        )}
        {error && <p className="form-error">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export interface EmbedDialogResult {
  url: string;
  title: string;
  provider: string;
  kind: "embed" | "bookmark";
  iframeSrc: string;
  renderMode?: string;
}

export function EmbedDialog({
  initial,
  onApply,
  onClose,
}: {
  initial?: EmbedDialogResult;
  onApply: (value: EmbedDialogResult) => void;
  onClose: () => void;
}) {
  const initialMode = initial
    ? initial.kind === "bookmark"
      ? "bookmark"
      : "embed"
    : "auto";
  const initialTitle = initial?.title ?? "";
  const initialNormalized = initial ? normalizeUrl(initial.url) : "";
  const initialValidUrl =
    Boolean(initialNormalized) && isSafeHttpUrl(initialNormalized);
  const initialAutoLabel = initialValidUrl
    ? resolveEmbed(initialNormalized, "auto").label
    : "";
  const initialDisplayLabel = initialValidUrl
    ? resolveEmbed(initialNormalized, initialMode).label
    : "";
  const [url, setUrl] = useState(initial?.url ?? "");
  const [title, setTitle] = useState(initialTitle);
  const [mode, setMode] = useState<"auto" | "embed" | "bookmark">(
    initialMode,
  );
  const [titleTouched, setTitleTouched] = useState(
    Boolean(initialTitle) &&
      initialTitle !== initialAutoLabel &&
      initialTitle !== initialDisplayLabel,
  );
  const [error, setError] = useState("");

  const normalized = normalizeUrl(url);
  const validUrl = Boolean(normalized) && isSafeHttpUrl(normalized);
  const resolution = useMemo(
    () => (validUrl ? resolveEmbed(normalized, mode) : null),
    [mode, normalized, validUrl],
  );
  const syncKey = `${mode}:${validUrl ? normalized : ""}`;
  const previousSyncKey = useRef(syncKey);

  useEffect(() => {
    if (previousSyncKey.current === syncKey) return;
    previousSyncKey.current = syncKey;
    if (!titleTouched && resolution) setTitle(resolution.label);
  }, [resolution, syncKey, titleTouched]);

  const submit = () => {
    if (!resolution || !validUrl) {
      setError("请输入有效的 http 或 https 链接");
      return;
    }
    onApply({
      url: normalized,
      title: title.trim() || resolution.label || getEmbedDomain(normalized),
      provider: resolution.provider,
      kind: resolution.kind,
      iframeSrc: resolution.iframeSrc,
      renderMode: resolution.renderMode,
    });
  };

  return (
    <Modal
      title={initial ? "编辑嵌入内容" : "插入网页嵌入"}
      subtitle="支持音乐、视频、PDF、Draw.io、Figma、Google 文档及普通网页"
      onClose={onClose}
      size="medium"
      footer={
        <>
          <span className="footer-spacer" />
          <button type="button" className="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="button primary" onClick={submit}>
            {initial ? "保存修改" : "插入内容"}
          </button>
        </>
      }
    >
      <div className="form-stack">
        <label className="field">
          <span>网页链接</span>
          <div className="input-with-icon">
            <Globe2 size={15} />
            <input
              autoFocus
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError("");
              }}
              placeholder="粘贴音乐、视频、PDF、Draw.io、Figma 或网页链接"
              spellCheck={false}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault();
                  submit();
                }
              }}
            />
          </div>
        </label>

        <div className="field">
          <span>展示方式</span>
          <div className="segmented-control">
            {(
              [
                ["auto", "智能识别"],
                ["embed", "网页嵌入"],
                ["bookmark", "书签卡片"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={mode === value ? "active" : ""}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>标题</span>
          <input
            value={title}
            onChange={(event) => {
              const next = event.target.value;
              setTitle(next);
              setTitleTouched(Boolean(next.trim()));
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) {
                return;
              }
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
            placeholder="用于在文档中标识该内容"
          />
        </label>

        {resolution && (
          <div className="embed-dialog-preview">
            <div className={`embed-preview-icon ${resolution.kind}`}>
              {resolution.kind === "embed" ? (
                <ExternalLink size={19} />
              ) : (
                <Globe2 size={19} />
              )}
            </div>
            <div>
              <strong>{title || resolution.label}</strong>
              <span>{getEmbedDomain(normalized)}</span>
              <small>
                {resolution.kind === "embed"
                  ? resolution.label
                  : "将以带标题、域名和链接的书签卡片展示"}
              </small>
            </div>
          </div>
        )}

        {!initial && (
          <div className="embed-quick-hints">
            {[
              "网易云音乐分享链接",
              "Spotify 曲目链接",
              "SoundCloud 音频链接",
              ".mp3 / .wav 音频直链",
              ".mp4 / .webm 视频直链",
              ".pdf 文档链接",
              "YouTube / Vimeo / Loom / Bilibili",
              "Google Docs / Sheets / Slides",
              "Draw.io / Figma 设计稿",
            ].map((hint) => (
              <span key={hint}>{hint}</span>
            ))}
          </div>
        )}
        {mode === "embed" && (
          <p className="field-hint">
            部分网站会限制 iframe 嵌入；若无法显示，可改用“书签卡片”或直接打开链接。
          </p>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}
