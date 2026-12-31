import { useEffect, useState } from "react";
import { ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  LoaderCircle,
  RefreshCw,
  X,
} from "lucide-react";
import "./App.css";
import { flushPendingEditors } from "./editor/bridge";
import { isTauri } from "./lib/api";
import { resolveTheme } from "./lib/utils";
import { useAppStore } from "./store/useAppStore";
import { Sidebar } from "./components/Sidebar";
import { DocumentView } from "./components/DocumentView";
import { LibraryView } from "./components/LibraryView";
import { KnowledgeBaseView } from "./components/KnowledgeBaseView";
import { MemoView } from "./components/MemoView";
import { DatabaseView } from "./components/DatabaseView";
import { GraphView } from "./components/GraphView";
import { OverlayHost } from "./components/Overlays";
import { UpdateDialog } from "./components/UpdateDialog";
import { getAntdTheme } from "./theme/antdTheme";
import { ViewReadyContext } from "./lib/viewTransition";
import type { UpdateDownloadProgress } from "./types";

function ToastViewport() {
  const toast = useAppStore((state) => state.toast);
  const clearToast = useAppStore((state) => state.clearToast);
  return (
    <AnimatePresence initial={false}>
      {toast && (
        <motion.div
          key={toast.id}
          className={`toast toast-${toast.tone}`}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 18, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 430, damping: 34, mass: 0.7 }}
        >
          {toast.tone === "success" ? (
            <CheckCircle2 size={17} />
          ) : toast.tone === "error" ? (
            <AlertCircle size={17} />
          ) : (
            <Info size={17} />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={clearToast}
            aria-label="关闭提示"
          >
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function InitializedApp() {
  const navigation = useAppStore((state) => state.navigation);
  const viewKey =
    navigation.type === "doc"
      ? "document"
      : navigation.type === "books"
        ? "books"
        : navigation.type === "memos"
          ? "memos"
          : navigation.type === "databases"
            ? "databases"
            : navigation.type === "graph"
              ? "graph"
          : "library";
  const [settledViewKey, setSettledViewKey] = useState(viewKey);
  useEffect(() => {
    if (settledViewKey === viewKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSettledViewKey(viewKey);
      return;
    }
    const timer = window.setTimeout(() => setSettledViewKey(viewKey), 180);
    return () => window.clearTimeout(timer);
  }, [settledViewKey, viewKey]);
  const viewReady = settledViewKey === viewKey;
  const view =
    navigation.type === "doc" ? (
      <DocumentView />
    ) : navigation.type === "books" ? (
      <KnowledgeBaseView />
    ) : navigation.type === "memos" ? (
      <MemoView />
    ) : navigation.type === "databases" ? (
      <DatabaseView />
    ) : navigation.type === "graph" ? (
      <GraphView />
    ) : (
      <LibraryView />
    );
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-main">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={viewKey}
            className="app-view"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: {
                duration: 0.17,
                ease: [0.22, 1, 0.36, 1],
              },
            }}
            exit={{
              opacity: 0,
              transition: { duration: 0.08, ease: [0.4, 0, 1, 1] },
            }}
          >
            <ViewReadyContext.Provider value={viewReady}>
              {view}
            </ViewReadyContext.Provider>
          </motion.div>
        </AnimatePresence>
      </main>
      <OverlayHost />
      <UpdateDialog />
      <ToastViewport />
    </div>
  );
}

function App() {
  const initializing = useAppStore((state) => state.initializing);
  const initialized = useAppStore((state) => state.initialized);
  const initializationError = useAppStore(
    (state) => state.initializationError,
  );
  const theme = useAppStore((state) => state.settings.theme);
  const fontFamily = useAppStore((state) => state.settings.fontFamily);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(() =>
    resolveTheme(theme),
  );

  useEffect(() => {
    void useAppStore.getState().initialize();
  }, []);

  useEffect(() => {
    const handlePreviewProgress = (event: Event) => {
      const detail = (event as CustomEvent<UpdateDownloadProgress>).detail;
      if (detail) useAppStore.getState().setUpdateProgress(detail);
    };
    window.addEventListener("maque-update-progress", handlePreviewProgress);
    let disposed = false;
    let unlisten: (() => void) | null = null;
    if (isTauri) {
      void import("@tauri-apps/api/event")
        .then(({ listen }) =>
          listen<UpdateDownloadProgress>(
            "update-download-progress",
            (event) => {
              useAppStore.getState().setUpdateProgress(event.payload);
            },
          ),
        )
        .then((stopListening) => {
          if (disposed) {
            stopListening();
          } else {
            unlisten = stopListening;
          }
        })
        .catch(() => undefined);
    }
    return () => {
      disposed = true;
      window.removeEventListener("maque-update-progress", handlePreviewProgress);
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!initialized || initializationError || !isTauri) return;
    const timer = window.setTimeout(() => {
      const state = useAppStore.getState();
      if (state.settings.autoCheckUpdates) {
        void state.checkForUpdates();
      }
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [initialized, initializationError]);

  useEffect(() => {
    const applyTheme = () => {
      const resolved = resolveTheme(theme);
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
      document.documentElement.dataset.font = fontFamily;
      setResolvedTheme(resolved);
    };
    applyTheme();
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [fontFamily, theme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable),
      );
      const state = useAppStore.getState();

      if (key === "k") {
        event.preventDefault();
        if (state.overlay !== "search") state.setOverlay("search");
        return;
      }
      if (key === "s") {
        event.preventDefault();
        void flushPendingEditors();
        return;
      }
      if (inEditable || state.overlay) return;
      if (key === "n") {
        event.preventDefault();
        state.setOverlay("templates");
      } else if (key === "\\") {
        event.preventDefault();
        state.setSidebarCollapsed(!state.sidebarCollapsed);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    let closing = false;

    const flushBeforeLeave = () => {
      void flushPendingEditors();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushBeforeLeave();
    };

    window.addEventListener("pagehide", flushBeforeLeave);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (isTauri) {
      void import("@tauri-apps/api/window")
        .then(async ({ getCurrentWindow }) => {
          const appWindow = getCurrentWindow();
          const stopListening = await appWindow.onCloseRequested(
            async (event) => {
              if (closing) {
                event.preventDefault();
                return;
              }
              closing = true;
              event.preventDefault();
              try {
                const active = document.activeElement;
                if (
                  active instanceof HTMLElement &&
                  (active.isContentEditable ||
                    active.tagName === "INPUT" ||
                    active.tagName === "TEXTAREA")
                ) {
                  active.blur();
                }
                await new Promise((resolve) => window.setTimeout(resolve, 0));
                await flushPendingEditors();
                await appWindow.destroy();
              } catch {
                closing = false;
              }
            },
          );
          if (disposed) {
            stopListening();
          } else {
            unlisten = stopListening;
          }
        })
        .catch(() => undefined);
    }

    return () => {
      disposed = true;
      window.removeEventListener("pagehide", flushBeforeLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unlisten?.();
    };
  }, []);

  let content;
  if (initializing || !initialized) {
    content = (
      <div className="app-loading">
        <img src="/maque.svg" alt="" />
        <div>
          <strong>麻雀文档</strong>
          <span>
            <LoaderCircle size={14} className="spin" />
            正在打开本地知识库…
          </span>
        </div>
      </div>
    );
  } else if (initializationError) {
    content = (
      <div className="app-error">
        <div className="app-error-card">
          <span className="app-error-icon">
            <AlertCircle size={25} />
          </span>
          <h1>无法打开本地知识库</h1>
          <p>{initializationError}</p>
          <button
            type="button"
            className="button primary"
            onClick={() => void useAppStore.getState().initialize()}
          >
            <RefreshCw size={15} />
            重试
          </button>
        </div>
      </div>
    );
  } else {
    content = <InitializedApp />;
  }

  return (
    <ConfigProvider
      locale={zhCN}
      theme={getAntdTheme(resolvedTheme, fontFamily)}
    >
      <MotionConfig reducedMotion="user">{content}</MotionConfig>
    </ConfigProvider>
  );
}

export default App;
