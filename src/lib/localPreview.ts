import { create } from "zustand";
import { api } from "./api";
import {
  convertLocalFileToDocument,
  pickLocalFiles,
  readLocalFileFromPath,
  type PickedLocalFile,
} from "./localDocuments";

export interface LocalPreviewFile {
  name: string;
  path?: string;
  ext: string;
  title: string;
  html: string;
  markdown: string;
  text: string;
  loadedAt: number;
  source: PickedLocalFile;
}

interface LocalPreviewState {
  file: LocalPreviewFile | null;
  loading: boolean;
  error: string | null;
  openFile: (source: PickedLocalFile) => Promise<void>;
  pickAndOpen: () => Promise<void>;
  reload: () => Promise<void>;
  close: () => void;
  importCurrent: () => Promise<boolean>;
}

async function prepareFile(
  source: PickedLocalFile,
): Promise<LocalPreviewFile> {
  const converted = await convertLocalFileToDocument(source);
  return {
    name: source.name,
    path: source.path,
    ext: source.ext,
    title: converted.title,
    html: converted.contentHtml,
    markdown: converted.contentMarkdown,
    text: converted.contentText,
    loadedAt: Date.now(),
    source,
  };
}

async function flushEditorIfNeeded() {
  const { flushActiveEditor } = await import("../editor/bridge");
  await flushActiveEditor();
}

export const useLocalPreviewStore = create<LocalPreviewState>((set, get) => ({
  file: null,
  loading: false,
  error: null,

  openFile: async (source) => {
    set({ loading: true, error: null });
    try {
      await flushEditorIfNeeded();
      const file = await prepareFile(source);
      set({ file, loading: false, error: null });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  pickAndOpen: async () => {
    let files: PickedLocalFile[] = [];
    try {
      files = await pickLocalFiles(false);
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
      const { useAppStore } = await import("../store/useAppStore");
      useAppStore
        .getState()
        .showToast(
          error instanceof Error ? error.message : String(error),
          "error",
        );
      return;
    }
    if (!files.length) return;
    await get().openFile(files[0]);
  },

  reload: async () => {
    const current = get().file;
    if (!current) return;
    if (!current.path) {
      const { useAppStore } = await import("../store/useAppStore");
      useAppStore
        .getState()
        .showToast("当前文件来自浏览器选择，无法直接重新读取原文件");
      return;
    }
    set({ loading: true, error: null });
    try {
      const source = await readLocalFileFromPath(current.path);
      const file = await prepareFile(source);
      set({ file, loading: false, error: null });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  close: () => set({ file: null, loading: false, error: null }),

  importCurrent: async () => {
    const current = get().file;
    if (!current) return false;
    const [{ useAppStore }, { flushActiveEditor }] = await Promise.all([
      import("../store/useAppStore"),
      import("../editor/bridge"),
    ]);
    const state = useAppStore.getState();
    const bookId = state.activeBookId ?? state.books[0]?.id ?? null;
    if (!bookId) {
      state.showToast("请先创建一个知识库", "error");
      state.setOverlay("create-book");
      return false;
    }
    try {
      await flushActiveEditor();
      const converted = await convertLocalFileToDocument(current.source);
      const created = await api.createDocument({
        bookId,
        parentId: null,
        ...converted,
        contentJson: "",
      });
      await state.refreshBootstrap();
      set({ file: null, loading: false, error: null });
      await state.openDocument(created.id);
      state.showToast(`已导入「${created.title}」到知识库`, "success");
      return true;
    } catch (error) {
      state.showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return false;
    }
  },
}));
