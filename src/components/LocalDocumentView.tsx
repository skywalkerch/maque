import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  FilePlus2,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  X,
} from "./ui/icons";
import { api, isTauri } from "../lib/api";
import { hydrateMarkdownPreview } from "../lib/markdownPreview";
import { useLocalPreviewStore } from "../lib/localPreview";
import type { OutlineItem } from "../types";
import { cn } from "../lib/utils";
import "./localDocumentView.css";

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  ico: "image/x-icon",
  avif: "image/avif",
};

function resolveLocalAssetPath(filePath: string, src: string) {
  const withoutQuery = src.split(/[?#]/)[0] ?? "";
  let decoded = withoutQuery;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    decoded = withoutQuery;
  }
  const separator = filePath.includes("\\") ? "\\" : "/";
  if (/^[a-zA-Z]:[\\/]/.test(decoded) || decoded.startsWith("file://")) {
    return decoded.replace(/^file:\/\//i, "").replace(/[\\/]+/g, separator);
  }
  if (decoded.startsWith("/") && separator === "/") return decoded;
  const normalizedSrc = decoded.replace(/\\/g, "/");
  if (/^[a-zA-Z]:\//.test(normalizedSrc)) {
    return normalizedSrc.replace(/\//g, separator);
  }
  const baseParts = filePath.split(/[\\/]/);
  baseParts.pop();
  for (const part of normalizedSrc.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join(separator);
}

export function LocalDocumentView() {
  const file = useLocalPreviewStore((state) => state.file);
  const loading = useLocalPreviewStore((state) => state.loading);
  const error = useLocalPreviewStore((state) => state.error);
  const reload = useLocalPreviewStore((state) => state.reload);
  const close = useLocalPreviewStore((state) => state.close);
  const pickAndOpen = useLocalPreviewStore((state) => state.pickAndOpen);
  const importCurrent = useLocalPreviewStore((state) => state.importCurrent);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [activeHeading, setActiveHeading] = useState("");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!file || !root) {
      setOutline([]);
      return;
    }
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
    root.innerHTML = file.html;
    const resolveImageSrc = async (src: string) => {
      if (!file.path || !isTauri) return null;
      try {
        const assetPath = resolveLocalAssetPath(file.path, src);
        const bytes = await api.readBinaryFile(assetPath, 24 * 1024 * 1024);
        const ext = (assetPath.split(".").pop() ?? "").toLowerCase();
        const blob = new Blob([Uint8Array.from(bytes)], {
          type: MIME_BY_EXT[ext] ?? "application/octet-stream",
        });
        const url = URL.createObjectURL(blob);
        objectUrlsRef.current.push(url);
        return url;
      } catch {
        return null;
      }
    };
    const cleanup = hydrateMarkdownPreview(root, { resolveImageSrc });
    const headings = Array.from(
      root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"),
    );
    const items: OutlineItem[] = [];
    headings.forEach((heading, index) => {
      const text = heading.textContent?.trim() ?? "";
      if (!text) return;
      const id = `local-preview-heading-${index}`;
      heading.id = id;
      items.push({
        id,
        level: Number(heading.tagName.slice(1)),
        text,
        position: index,
      });
    });
    setOutline(items);
    setActiveHeading(items[0]?.id ?? "");
    return () => {
      cleanup?.();
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, [file]);

  useEffect(() => {
    if (!file) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [close, file]);

  if (!file && !loading && !error) return null;

  const handleImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      await importCurrent();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="local-preview-layer" role="dialog" aria-label="本地文档预览">
      <header className="document-topbar local-preview-topbar">
        <div className="topbar-left local-preview-heading">
          <button
            type="button"
            className="topbar-icon-button"
            onClick={close}
            aria-label="关闭本地预览"
            data-tooltip="返回 (Esc)"
          >
            <ArrowLeft size={17} />
          </button>
          <span className="local-preview-badge">本地预览</span>
          <div className="local-preview-filemeta">
            <strong>{file?.title || file?.name || "本地文档"}</strong>
            <span title={file?.path || file?.name}>
              {file?.path || `${file?.name ?? ""} · 只读渲染，不写入知识库`}
            </span>
          </div>
        </div>
        <div className="topbar-right local-preview-actions">
          {file?.path && (
            <button
              type="button"
              className="local-preview-button"
              onClick={() => void reload()}
              disabled={loading}
            >
              <RefreshCw size={14} />
              重新加载
            </button>
          )}
          <button
            type="button"
            className="local-preview-button"
            onClick={() => void pickAndOpen()}
            disabled={loading}
          >
            <FolderOpen size={14} />
            打开其他文件
          </button>
          <button
            type="button"
            className="local-preview-button primary"
            onClick={() => void handleImport()}
            disabled={!file || importing}
          >
            {importing ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <FilePlus2 size={14} />
            )}
            导入到知识库
          </button>
          <button
            type="button"
            className="topbar-icon-button"
            onClick={close}
            aria-label="关闭本地预览"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      <div className="local-preview-body">
        {error && (
          <div className="local-preview-error" role="alert">
            <strong>无法打开本地文档</strong>
            <p>{error}</p>
            <div>
              <button
                type="button"
                className="local-preview-button"
                onClick={() => void pickAndOpen()}
              >
                <FolderOpen size={14} />
                重新选择文件
              </button>
              <button
                type="button"
                className="local-preview-button"
                onClick={close}
              >
                关闭
              </button>
            </div>
          </div>
        )}
        {loading && (
          <div className="local-preview-loading">
            <LoaderCircle size={20} className="spin" />
            正在打开本地文档…
          </div>
        )}
        {file && !error && (
          <div className="local-preview-layout">
            <article className="local-preview-paper">
              <div className="local-preview-readonly-note">
                <span className="dot" />
                只读渲染 · 不进入数据库
              </div>
              <div
                ref={rootRef}
                className={cn(
                  "tiptap-editor markdown-source-preview local-preview-content",
                  loading && "is-reloading",
                )}
              />
            </article>
            {outline.length > 0 && (
              <aside className="local-preview-outline" aria-label="文档大纲">
                <span className="local-preview-outline-title">大纲</span>
                <div className="local-preview-outline-list">
                  {outline.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cn(
                        "local-preview-outline-item",
                        activeHeading === item.id && "active",
                      )}
                      style={{ paddingLeft: `${(item.level - 1) * 12 + 10}px` }}
                      onClick={() => {
                        const target = rootRef.current?.querySelector<HTMLElement>(
                          `#${item.id}`,
                        );
                        target?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                        setActiveHeading(item.id);
                      }}
                      title={item.text}
                    >
                      {item.text}
                    </button>
                  ))}
                </div>
              </aside>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
