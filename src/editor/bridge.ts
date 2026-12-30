type SaveHandler = () => Promise<void> | void;
type HeadingHandler = (position: number) => void;

let flushHandler: SaveHandler | null = null;
let headingHandler: HeadingHandler | null = null;
const pendingFlushHandlers = new Set<SaveHandler>();

export function registerEditorFlush(handler: SaveHandler) {
  flushHandler = handler;
  return () => {
    if (flushHandler === handler) flushHandler = null;
  };
}

export async function flushActiveEditor() {
  if (!flushHandler) return;
  try {
    await flushHandler();
  } catch {
    // The editor reports persistence errors through its own save status.
  }
}

export function registerPendingFlush(handler: SaveHandler) {
  pendingFlushHandlers.add(handler);
  return () => {
    pendingFlushHandlers.delete(handler);
  };
}

export async function flushPendingEditors() {
  const pendingTasks = Array.from(pendingFlushHandlers).map((handler) =>
    Promise.resolve()
      .then(() => handler())
      .catch(() => undefined),
  );
  await Promise.allSettled(pendingTasks);
  await flushActiveEditor();
}

export function registerHeadingJump(handler: HeadingHandler) {
  headingHandler = handler;
  return () => {
    if (headingHandler === handler) headingHandler = null;
  };
}

export function jumpToHeading(position: number) {
  headingHandler?.(position);
}

export type DrawingKind = "board" | "mindmap";

export interface DrawingEditDetail {
  mode: "insert" | "edit";
  pos?: number;
  kind: DrawingKind;
  scene: string;
  svg: string;
  title: string;
}

export interface EmbedEditDetail {
  pos: number;
  url: string;
  title: string;
  provider: string;
  kind: "embed" | "bookmark";
  iframeSrc: string;
  renderMode: string;
}

export function requestDrawingEditor(detail: DrawingEditDetail) {
  window.dispatchEvent(
    new CustomEvent<DrawingEditDetail>("maque:drawing-editor", {
      detail,
    }),
  );
}

export function requestEmbedEditor(detail: EmbedEditDetail) {
  window.dispatchEvent(
    new CustomEvent<EmbedEditDetail>("maque:embed-editor", {
      detail,
    }),
  );
}
