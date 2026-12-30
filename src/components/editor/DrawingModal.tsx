import { lazy, Suspense, useEffect, useState } from "react";
import { LoaderCircle, Network, PenTool } from "lucide-react";
import { Modal } from "../ui/Modal";
import { useResolvedTheme } from "../../editor/theme";
import type { DrawingKind } from "../../editor/bridge";

const loadDrawingCanvas = () => import("../../editor/DrawingCanvas");
const DrawingCanvas = lazy(loadDrawingCanvas);

export function preloadDrawingCanvas() {
  return loadDrawingCanvas();
}

function DrawingSkeleton({ kind }: { kind: DrawingKind }) {
  return (
    <div className="drawing-canvas-shell drawing-canvas-skeleton" aria-hidden>
      <header className="drawing-canvas-bar">
        <div className="drawing-title-field">
          <span className="drawing-kind-badge">
            {kind === "mindmap" ? (
              <Network size={16} />
            ) : (
              <PenTool size={16} />
            )}
          </span>
          <span className="drawing-skeleton-title">
            {kind === "mindmap" ? "脑图" : "画板"}
          </span>
        </div>
        <div className="drawing-canvas-actions">
          <span className="drawing-skeleton-pill" />
          <span className="drawing-skeleton-button" />
          <span className="drawing-skeleton-button primary" />
        </div>
      </header>
      <div className="drawing-body drawing-skeleton-body">
        <div className="drawing-loading">
          <LoaderCircle size={20} className="spin" />
          正在打开{kind === "mindmap" ? "脑图" : "画板"}…
        </div>
      </div>
    </div>
  );
}

export function DrawingModal({
  kind,
  scene,
  svg,
  title,
  onSave,
  onClose,
}: {
  kind: DrawingKind;
  scene: string;
  svg: string;
  title: string;
  onSave: (result: {
    kind: DrawingKind;
    scene: string;
    svg: string;
    title: string;
  }) => void;
  onClose: () => void;
}) {
  const theme = useResolvedTheme();
  const [canvasReady, setCanvasReady] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    void preloadDrawingCanvas().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (canvasReady) return;
    const fallback = window.setTimeout(() => setCanvasReady(true), 460);
    return () => window.clearTimeout(fallback);
  }, [canvasReady]);

  return (
    <Modal
      onClose={onClose}
      size="full"
      className="drawing-modal"
      closeOnEscape={false}
      onOpened={() => setCanvasReady(true)}
    >
      {canvasReady ? (
        <div className="drawing-canvas-reveal">
          <Suspense fallback={<DrawingSkeleton kind={kind} />}>
            <DrawingCanvas
              kind={kind}
              scene={scene}
              svg={svg}
              title={title}
              theme={theme}
              onCancel={onClose}
              onSave={onSave}
            />
          </Suspense>
        </div>
      ) : (
        <DrawingSkeleton kind={kind} />
      )}
    </Modal>
  );
}
