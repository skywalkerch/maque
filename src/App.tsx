import { useEffect, useLayoutEffect, useMemo, useState } from "react";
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
} from "./components/ui/icons";
import "./App.css";
import { flushPendingEditors } from "./editor/bridge";
import { isTauri } from "./lib/api";
import { resolveTheme } from "./lib/utils";
import { useAppStore } from "./store/useAppStore";
import { Sidebar } from "./components/Sidebar";
import { OverlayHost } from "./components/Overlays";
import { UpdateDialog } from "./components/UpdateDialog";
import { AgentChatDock } from "./components/agent/AgentChatDock";
import { McpHost } from "./components/agent/McpHost";
import { LocalDocumentView } from "./components/LocalDocumentView";
import { useLocalPreviewStore } from "./lib/localPreview";
import { getAntdTheme } from "./theme/antdTheme";
import { resolveThemePalette } from "./theme/presets";
import { applyAppearanceToDocument } from "./theme/runtime";
import type { ThemeBase } from "./theme/types";
import { ViewReadyContext } from "./lib/viewTransition";
import { pageVariants, toastVariants } from "./lib/motion";
import { AGENT_CHAT_TOGGLE_EVENT } from "./lib/agent/events";
import { listSelectableModels } from "./lib/agent/providers";
import { ThemeEmblem } from "./components/ui/ThemeEmblem";
import {
  matchesBinding,
  resolveShortcuts,
  type ShortcutActionId,
} from "./lib/shortcuts";
import type { UpdateDownloadProgress } from "./types";
import { isPluginEnabled } from "./plugins/registry";
import {
  navigationViewKey,
  resolveNavigationView,
} from "./plugins/views";
import { startWikiScheduler } from "./plugins/wiki/store";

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
          variants={toastVariants}
          initial="initial"
          animate="animate"
          exit="exit"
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
  const disabledPlugins = useAppStore(
    (state) => state.settings.disabledPlugins,
  );
  const viewKey = navigationViewKey(navigation);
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
  const view = resolveNavigationView(navigation, disabledPlugins);
  const agentEnabled = isPluginEnabled("agent", disabledPlugins);
  const wikiEnabled = isPluginEnabled("wiki", disabledPlugins);
  useEffect(() => {
    if (!wikiEnabled) return;
    return startWikiScheduler();
  }, [wikiEnabled]);
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-main">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={viewKey}
            className="app-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <ViewReadyContext.Provider value={viewReady}>
              {view}
            </ViewReadyContext.Provider>
          </motion.div>
        </AnimatePresence>
        <LocalDocumentPreviewLayer />
      </main>
      <OverlayHost />
      <UpdateDialog />
      <McpHost />
      {agentEnabled && <AgentChatDock />}
      <ToastViewport />
    </div>
  );
}

function LocalDocumentPreviewLayer() {
  const open = useLocalPreviewStore(
    (state) => Boolean(state.file) || state.loading || Boolean(state.error),
  );
  return open ? <LocalDocumentView /> : null;
}

function App() {
  const initializing = useAppStore((state) => state.initializing);
  const initialized = useAppStore((state) => state.initialized);
  const initializationError = useAppStore(
    (state) => state.initializationError,
  );
  const theme = useAppStore((state) => state.settings.theme);
  const lightThemeId = useAppStore((state) => state.settings.lightThemeId);
  const darkThemeId = useAppStore((state) => state.settings.darkThemeId);
  const customThemes = useAppStore((state) => state.settings.customThemes);
  const uiFontFamily = useAppStore((state) => state.settings.uiFontFamily);
  const uiFontSize = useAppStore((state) => state.settings.uiFontSize);
  const editorFontFamily = useAppStore(
    (state) => state.settings.editorFontFamily,
  );
  const editorFontSize = useAppStore(
    (state) => state.settings.editorFontSize,
  );
  const codeFontFamily = useAppStore(
    (state) => state.settings.codeFontFamily,
  );
  const codeFontSize = useAppStore((state) => state.settings.codeFontSize);
  const agentFontFamily = useAppStore(
    (state) => state.settings.agentFontFamily,
  );
  const agentFontSize = useAppStore((state) => state.settings.agentFontSize);
  const [resolvedTheme, setResolvedTheme] = useState<ThemeBase>(() => {
    const cached = document.documentElement.dataset.theme;
    if (cached === "dark" || cached === "light") return cached;
    return resolveTheme(theme);
  });
  const palette = useMemo(
    () =>
      resolveThemePalette(
        resolvedTheme,
        lightThemeId,
        darkThemeId,
        customThemes,
      ),
    [customThemes, darkThemeId, lightThemeId, resolvedTheme],
  );
  const appearanceFonts = useMemo(
    () => ({
      uiFontFamily,
      uiFontSize,
      editorFontFamily,
      editorFontSize,
      codeFontFamily,
      codeFontSize,
      agentFontFamily,
      agentFontSize,
    }),
    [
      agentFontFamily,
      agentFontSize,
      codeFontFamily,
      codeFontSize,
      editorFontFamily,
      editorFontSize,
      uiFontFamily,
      uiFontSize,
    ],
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
    if (!initialized) return;
    const applyThemeMode = () => setResolvedTheme(resolveTheme(theme));
    applyThemeMode();
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", applyThemeMode);
    return () => media.removeEventListener("change", applyThemeMode);
  }, [initialized, theme]);

  useLayoutEffect(() => {
    if (!initialized) return;
    applyAppearanceToDocument(palette, appearanceFonts);
  }, [appearanceFonts, initialized, palette]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.keyCode === 229 ||
        event.defaultPrevented
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable),
      );
      const state = useAppStore.getState();
      const shortcuts = resolveShortcuts(state.settings.shortcuts);
      const matches = (id: keyof typeof shortcuts) =>
        matchesBinding(event, shortcuts[id]);

      const agentEnabled = isPluginEnabled(
        "agent",
        state.settings.disabledPlugins,
      );
      if (agentEnabled && matches("toggleAgent")) {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(AGENT_CHAT_TOGGLE_EVENT));
        return;
      }
      if (matches("search")) {
        event.preventDefault();
        if (state.overlay !== "search") state.setOverlay("search");
        return;
      }
      if (matches("save")) {
        event.preventDefault();
        void flushPendingEditors();
        return;
      }
      if (matches("openLocalDocument")) {
        event.preventDefault();
        void useLocalPreviewStore.getState().pickAndOpen();
        return;
      }
      if (!state.overlay && agentEnabled) {
        const models = listSelectableModels(state.settings.modelProviders);
        for (let index = 0; index < 5; index += 1) {
          const actionId = `model${index + 1}` as ShortcutActionId;
          if (!matches(actionId)) continue;
          const model = models[index];
          if (!model) continue;
          event.preventDefault();
          void state.updateSetting("selectedModel", {
            providerId: model.providerId,
            modelId: model.modelId,
          });
          return;
        }
      }
      if (inEditable || state.overlay) return;
      if (matches("newDocument")) {
        event.preventDefault();
        state.setOverlay("templates");
      } else if (matches("toggleSidebar")) {
        event.preventDefault();
        state.setSidebarCollapsed(!state.sidebarCollapsed);
      } else if (matches("openSettings")) {
        event.preventDefault();
        state.setOverlay("settings");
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
        <ThemeEmblem className="app-loading-emblem" />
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
      theme={getAntdTheme(palette, uiFontFamily, uiFontSize)}
    >
      <MotionConfig reducedMotion="user">{content}</MotionConfig>
    </ConfigProvider>
  );
}

export default App;
