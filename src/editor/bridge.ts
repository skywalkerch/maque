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

export interface WhiteboardEditDetail {
  mode: "insert" | "edit";
  pos?: number;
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

export function requestWhiteboardEditor(detail: WhiteboardEditDetail) {
  window.dispatchEvent(
    new CustomEvent<WhiteboardEditDetail>("maque:whiteboard-editor", {
      detail,
    }),
  );
}

export interface ActiveDocumentSnapshot {
  id: string;
  title: string;
  markdown: string;
  text: string;
  selection: { from: number; to: number };
  selectionText: string;
}

export interface DocumentAgentEdit {
  mode: "append" | "insert" | "replace-selection" | "replace-document";
  markdown: string;
}

export type AgentBlockSpec =
  | {
      type: "formula";
      latex: string;
      display?: boolean;
      align?: "left" | "center" | "right" | "justify";
    }
  | { type: "mermaid"; code: string }
  | { type: "callout"; tone?: "info" | "tip" | "success" | "warning" | "danger"; text: string }
  | { type: "table"; rows: string[][] }
  | { type: "image"; src: string; alt?: string }
  | {
      type: "drawing";
      kind: DrawingKind;
      title: string;
      scene: string;
    }
  | {
      type: "whiteboard";
      title?: string;
      scene: string;
      svg?: string;
    }
  | {
      type: "stickers" | "stickerBoard";
      stickers?: Array<{
        text?: string;
        emoji?: string;
        emojis?: string[];
        color?:
          | "sun"
          | "rose"
          | "sky"
          | "mint"
          | "lilac"
          | "paper"
          | "coral"
          | "sage"
          | "cocoa";
        pattern?:
          | "classic"
          | "dotted"
          | "striped"
          | "checker"
          | "notebook"
          | "grid"
          | "tape"
          | "confetti"
          | "stars"
          | "hearts"
          | "stitched"
          | "waves";
      }>;
    }
  | { type: "divider" };

export interface DocumentAgentBridge {
  getSnapshot: () => ActiveDocumentSnapshot | null;
  applyEdit: (edit: DocumentAgentEdit) => { ok: boolean; message: string };
  insertBlock: (block: AgentBlockSpec) => { ok: boolean; message: string };
  setTitle: (title: string) => boolean;
}

let documentAgentBridge: DocumentAgentBridge | null = null;

export function registerDocumentAgentBridge(bridge: DocumentAgentBridge) {
  documentAgentBridge = bridge;
  return () => {
    if (documentAgentBridge === bridge) documentAgentBridge = null;
  };
}

export function getActiveDocumentBridge() {
  return documentAgentBridge;
}
