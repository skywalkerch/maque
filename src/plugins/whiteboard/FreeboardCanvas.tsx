import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import {
  Excalidraw,
  exportToSvg,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import "@excalidraw/excalidraw/index.css";

if (typeof window !== "undefined") {
  (window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH =
    "/excalidraw/";
}

export interface FreeboardSnapshot {
  scene: string;
  svg: string;
  elementCount: number;
}

export interface FreeboardEditorHandle {
  getSnapshot: (options?: { includeSvg?: boolean }) => Promise<FreeboardSnapshot>;
  scrollToContent: () => void;
}

export interface FreeboardCanvasProps {
  initialScene: string;
  theme: "light" | "dark";
  onChange?: (scene: string) => void;
  readOnly?: boolean;
}

function parseInitialScene(scene: string): ExcalidrawInitialDataState {
  if (!scene.trim()) {
    return { elements: [], appState: { viewBackgroundColor: "#ffffff" } };
  }
  try {
    const parsed = JSON.parse(scene) as ExcalidrawInitialDataState;
    return {
      ...parsed,
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
      appState: { ...(parsed.appState ?? {}), viewBackgroundColor: "#ffffff" },
      files: parsed.files ?? {},
    };
  } catch {
    return { elements: [], appState: { viewBackgroundColor: "#ffffff" } };
  }
}

export const FreeboardCanvas = forwardRef<
  FreeboardEditorHandle,
  FreeboardCanvasProps
>(function FreeboardCanvas({ initialScene, theme, onChange, readOnly }, ref) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const latestRef = useRef<{
    elements: readonly OrderedExcalidrawElement[];
    appState: AppState;
    files: BinaryFiles;
  } | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const initialData = useMemo(() => parseInitialScene(initialScene), [initialScene]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    api.updateScene({
      appState: {
        viewBackgroundColor: theme === "dark" ? "#121212" : "#ffffff",
      },
    });
  }, [theme]);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
    },
    [],
  );

  const handleChange = useCallback(
    (
      elements: readonly OrderedExcalidrawElement[],
      appState: AppState,
      files: BinaryFiles,
    ) => {
      latestRef.current = { elements, appState, files };
      const callback = onChangeRef.current;
      if (!callback) return;
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        const current = latestRef.current;
        if (!current) return;
        try {
          callback(
            serializeAsJSON(
              current.elements,
              current.appState,
              current.files,
              "database",
            ),
          );
        } catch {
          // Saving is best-effort on transient scene states.
        }
      }, 700);
    },
    [],
  );

  const handleApi = useCallback((api: ExcalidrawImperativeAPI) => {
    apiRef.current = api;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      getSnapshot: async (options) => {
        const api = apiRef.current;
        if (!api) {
          return {
            scene: initialScene,
            svg: "",
            elementCount: 0,
          };
        }
        const elements = api.getSceneElements();
        const appState = api.getAppState();
        const files = api.getFiles();
        const scene = serializeAsJSON(elements, appState, files, "database");
        let svg = "";
        if (options?.includeSvg !== false) {
          try {
            const rendered = await exportToSvg({
              elements: elements.filter((element) => !element.isDeleted),
              appState: {
                ...appState,
                viewBackgroundColor:
                  theme === "dark" ? "#121212" : "#ffffff",
                exportBackground: true,
              },
              files,
              exportPadding: 18,
              skipInliningFonts: true,
            });
            svg = new XMLSerializer().serializeToString(rendered);
          } catch {
            svg = "";
          }
        }
        return {
          scene,
          svg,
          elementCount: elements.filter((element) => !element.isDeleted).length,
        };
      },
      scrollToContent: () => {
        const api = apiRef.current;
        if (!api) return;
        const elements = api.getSceneElements();
        if (elements.length) api.scrollToContent(elements, { fitToViewport: true });
      },
    }),
    [initialScene, theme],
  );

  return (
    <div className="freeboard-canvas-host">
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={handleApi}
        onChange={readOnly ? undefined : handleChange}
        theme={theme}
        langCode="zh-CN"
        name="自由画板"
        viewModeEnabled={readOnly}
        isCollaborating={false}
        handleKeyboardGlobally={false}
        detectScroll
        autoFocus={!readOnly}
        UIOptions={{
          canvasActions: {
            changeViewBackgroundColor: true,
            clearCanvas: !readOnly,
            loadScene: !readOnly,
            saveToActiveFile: false,
            toggleTheme: false,
            saveAsImage: true,
            export: { saveFileToDisk: true },
          },
          tools: { image: !readOnly },
        }}
      />
    </div>
  );
});

export default FreeboardCanvas;
