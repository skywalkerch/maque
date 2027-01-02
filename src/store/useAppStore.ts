import { create } from "zustand";
import { flushPendingEditors } from "../editor/bridge";
import { api } from "../lib/api";
import {
  extractLinksFromHtml,
  reconcileDocumentLinks,
} from "../lib/links";
import type {
  AgentFileScope,
  AgentReasoningLevel,
  Book,
  CreateDataTableInput,
  CreateDocumentInput,
  CreateMemoInput,
  DataTable,
  DocumentDetail,
  DocumentLink,
  DocumentSummary,
  EditorSettings,
  Memo,
  MoveDocumentInput,
  Navigation,
  OutlineItem,
  SaveStatus,
  SelectedModelRef,
  UpdateBookInput,
  UpdateCheckStatus,
  UpdateDownloadProgress,
  UpdateDownloadResult,
  UpdateDownloadSource,
  UpdateDataTableInput,
  UpdateInfo,
  UpdateMemoInput,
  Workspace,
} from "../types";
import {
  createProviderFromLegacy,
  parseMcpServers,
  parseModelProviders,
} from "../lib/agent/providers";
import { normalizeReasoningLevel } from "../lib/agent/reasoning";
import { parseShortcutOverrides } from "../lib/shortcuts";
import {
  APPEARANCE_FONT_LIMITS,
  DEFAULT_CODE_FONT_FAMILY,
  DEFAULT_FONT_FAMILY,
} from "../theme/appearance";
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  parseCustomThemes,
} from "../theme/presets";
import type { CodeFontFamilyId, FontFamilyId } from "../types";
import {
  isNavigationAllowed,
  normalizeDisabledPlugins,
} from "../plugins/registry";

export type OverlayName =
  | "search"
  | "templates"
  | "settings"
  | "versions"
  | "create-book"
  | null;

export interface ToastMessage {
  id: number;
  message: string;
  tone: "default" | "success" | "error";
}

const REASONING_LEVELS: AgentReasoningLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

const DEFAULT_SETTINGS: EditorSettings = {
  theme: "light",
  lightThemeId: DEFAULT_LIGHT_THEME_ID,
  darkThemeId: DEFAULT_DARK_THEME_ID,
  customThemes: [],
  uiFontFamily: DEFAULT_FONT_FAMILY,
  uiFontSize: APPEARANCE_FONT_LIMITS.ui.default,
  editorFontFamily: DEFAULT_FONT_FAMILY,
  editorFontSize: APPEARANCE_FONT_LIMITS.editor.default,
  codeFontFamily: DEFAULT_CODE_FONT_FAMILY,
  codeFontSize: APPEARANCE_FONT_LIMITS.code.default,
  agentFontFamily: DEFAULT_FONT_FAMILY,
  agentFontSize: APPEARANCE_FONT_LIMITS.agent.default,
  lineHeight: 1.62,
  paperWidth: 820,
  autoSaveDelay: 800,
  showOutline: true,
  spellcheck: false,
  aiBaseUrl: "https://api.openai.com/v1",
  aiModel: "gpt-4o-mini",
  aiApiKey: "",
  modelProviders: [createProviderFromLegacy({})],
  selectedModel: null,
  agentReasoning: "high",
  shortcuts: {},
  mcpServers: [],
  agentFileScope: "workspace",
  agentFileWrite: false,
  outboundMcpEnabled: false,
  outboundMcpPort: 37821,
  outboundMcpToken: "",
  disabledPlugins: [],
  autoCheckUpdates: true,
  updateDownloadSource: "auto",
  updateCustomMirror: "",
};

function normalizeFontFamily(
  value: string | undefined,
  fallback: FontFamilyId,
): FontFamilyId {
  return value === "pingfang" || value === "system" || value === "rounded"
    ? value
    : fallback;
}

function normalizeCodeFontFamily(
  value: string | undefined,
  fallback: CodeFontFamilyId,
): CodeFontFamilyId {
  return value === "jetbrains" ||
    value === "cascadia" ||
    value === "consolas" ||
    value === "system"
    ? value
    : fallback;
}

function normalizeFontSize(
  value: string | undefined,
  limits: { min: number; max: number; default: number },
): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return limits.default;
  return Math.max(limits.min, Math.min(limits.max, Math.round(parsed)));
}

function parseSettings(raw: Record<string, string>): EditorSettings {
  const theme =
    raw.theme === "dark" || raw.theme === "system" || raw.theme === "light"
      ? raw.theme
      : DEFAULT_SETTINGS.theme;
  const legacyFontFamily = normalizeFontFamily(
    raw.fontFamily,
    DEFAULT_SETTINGS.uiFontFamily,
  );
  const uiFontFamily = normalizeFontFamily(raw.uiFontFamily, legacyFontFamily);
  const editorFontFamily = normalizeFontFamily(
    raw.editorFontFamily,
    legacyFontFamily,
  );
  const codeFontFamily = normalizeCodeFontFamily(
    raw.codeFontFamily,
    DEFAULT_SETTINGS.codeFontFamily,
  );
  const agentFontFamily = normalizeFontFamily(
    raw.agentFontFamily,
    DEFAULT_SETTINGS.agentFontFamily,
  );
  const customThemes = parseCustomThemes(raw.customThemes);
  const updateDownloadSource: UpdateDownloadSource =
    raw.updateDownloadSource === "github" ||
    raw.updateDownloadSource === "custom" ||
    raw.updateDownloadSource === "auto"
      ? raw.updateDownloadSource
      : DEFAULT_SETTINGS.updateDownloadSource;
  const aiBaseUrl = raw.aiBaseUrl?.trim() || DEFAULT_SETTINGS.aiBaseUrl;
  const aiModel = raw.aiModel?.trim() || DEFAULT_SETTINGS.aiModel;
  const aiApiKey = raw.aiApiKey ?? DEFAULT_SETTINGS.aiApiKey;
  const modelProviders = parseModelProviders(raw.modelProviders, {
    baseUrl: aiBaseUrl,
    model: aiModel,
    apiKey: aiApiKey,
  });
  let selectedModel: SelectedModelRef | null = null;
  if (raw.selectedModel?.trim()) {
    try {
      const parsed = JSON.parse(raw.selectedModel) as Partial<SelectedModelRef>;
      if (
        typeof parsed.providerId === "string" &&
        typeof parsed.modelId === "string"
      ) {
        const provider = modelProviders.find(
          (item) => item.id === parsed.providerId,
        );
        if (provider?.models.includes(parsed.modelId)) {
          selectedModel = {
            providerId: parsed.providerId,
            modelId: parsed.modelId,
          };
        }
      }
    } catch {
      selectedModel = null;
    }
  }
  if (!selectedModel) {
    const provider =
      modelProviders.find((item) => item.enabled && item.models.length) ??
      modelProviders[0];
    selectedModel = provider?.models[0]
      ? { providerId: provider.id, modelId: provider.models[0] }
      : null;
  }
  const rawReasoning =
    typeof raw.agentReasoning === "string" &&
    REASONING_LEVELS.includes(raw.agentReasoning as AgentReasoningLevel)
      ? raw.agentReasoning
      : undefined;
  const agentReasoning = normalizeReasoningLevel(
    rawReasoning,
    DEFAULT_SETTINGS.agentReasoning,
  );
  const shortcuts = parseShortcutOverrides(raw.shortcuts);
  const mcpServers = parseMcpServers(raw.mcpServers);
  const agentFileScope: AgentFileScope =
    raw.agentFileScope === "system" ? "system" : "workspace";
  const agentFileWrite = raw.agentFileWrite === "true";
  return {
    theme,
    lightThemeId:
      raw.lightThemeId?.trim() || DEFAULT_SETTINGS.lightThemeId,
    darkThemeId: raw.darkThemeId?.trim() || DEFAULT_SETTINGS.darkThemeId,
    customThemes,
    uiFontFamily,
    uiFontSize: normalizeFontSize(
      raw.uiFontSize,
      APPEARANCE_FONT_LIMITS.ui,
    ),
    editorFontFamily,
    editorFontSize: normalizeFontSize(
      raw.editorFontSize ?? raw.fontSize,
      APPEARANCE_FONT_LIMITS.editor,
    ),
    codeFontFamily,
    codeFontSize: normalizeFontSize(
      raw.codeFontSize,
      APPEARANCE_FONT_LIMITS.code,
    ),
    agentFontFamily,
    agentFontSize: normalizeFontSize(
      raw.agentFontSize,
      APPEARANCE_FONT_LIMITS.agent,
    ),
    lineHeight: Number(raw.lineHeight) || DEFAULT_SETTINGS.lineHeight,
    paperWidth: Number(raw.paperWidth) || DEFAULT_SETTINGS.paperWidth,
    autoSaveDelay: Number(raw.autoSaveDelay) || DEFAULT_SETTINGS.autoSaveDelay,
    showOutline:
      raw.showOutline === undefined
        ? DEFAULT_SETTINGS.showOutline
        : raw.showOutline === "true",
    spellcheck:
      raw.spellcheck === undefined
        ? DEFAULT_SETTINGS.spellcheck
        : raw.spellcheck === "true",
    aiBaseUrl,
    aiModel,
    aiApiKey,
    modelProviders,
    selectedModel,
    agentReasoning,
    shortcuts,
    mcpServers,
    agentFileScope,
    agentFileWrite,
    outboundMcpEnabled:
      raw.outboundMcpEnabled === undefined
        ? DEFAULT_SETTINGS.outboundMcpEnabled
        : raw.outboundMcpEnabled === "true",
    outboundMcpPort:
      Number(raw.outboundMcpPort) >= 1024 && Number(raw.outboundMcpPort) <= 65535
        ? Number(raw.outboundMcpPort)
        : DEFAULT_SETTINGS.outboundMcpPort,
    outboundMcpToken:
      raw.outboundMcpToken?.trim() ?? DEFAULT_SETTINGS.outboundMcpToken,
    disabledPlugins: normalizeDisabledPlugins(raw.disabledPlugins),
    autoCheckUpdates:
      raw.autoCheckUpdates === undefined
        ? DEFAULT_SETTINGS.autoCheckUpdates
        : raw.autoCheckUpdates === "true",
    updateDownloadSource,
    updateCustomMirror:
      raw.updateCustomMirror?.trim() ?? DEFAULT_SETTINGS.updateCustomMirror,
  };
}

const SESSION_STORAGE_KEY = "maque-session-v1";

interface PersistedSession {
  navigation: Navigation;
  selectedMemoId: string | null;
  selectedDataTableId: string | null;
  sidebarCollapsed: boolean;
  rightPanelOpen: boolean;
  rightPanelTab: "outline" | "links" | "info";
}

function readPersistedSession(): PersistedSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSession> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const navigation = parsed.navigation as Partial<Navigation> | undefined;
    const validTypes = [
      "home",
      "recent",
      "favorites",
      "trash",
      "books",
      "memos",
      "todos",
      "databases",
      "graph",
      "wiki",
      "whiteboard",
      "doc",
    ];
    if (
      !navigation ||
      typeof navigation !== "object" ||
      typeof navigation.type !== "string" ||
      !validTypes.includes(navigation.type) ||
      (navigation.type === "doc" && typeof navigation.docId !== "string")
    ) {
      return null;
    }
    return {
      navigation: navigation as Navigation,
      selectedMemoId:
        typeof parsed.selectedMemoId === "string"
          ? parsed.selectedMemoId
          : null,
      selectedDataTableId:
        typeof parsed.selectedDataTableId === "string"
          ? parsed.selectedDataTableId
          : null,
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      rightPanelOpen:
        typeof parsed.rightPanelOpen === "boolean"
          ? parsed.rightPanelOpen
          : true,
      rightPanelTab:
        parsed.rightPanelTab === "links" || parsed.rightPanelTab === "info"
          ? parsed.rightPanelTab
          : "outline",
    };
  } catch {
    return null;
  }
}

function writePersistedSession(session: PersistedSession) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify(session),
    );
  } catch {
    // Session restore is best-effort; storage quotas or privacy modes must not block editing.
  }
}

interface AppState {
  initializing: boolean;
  initialized: boolean;
  initializationError: string | null;
  workspace: Workspace | null;
  books: Book[];
  documents: DocumentSummary[];
  memos: Memo[];
  dataTables: DataTable[];
  links: DocumentLink[];
  selectedMemoId: string | null;
  selectedDataTableId: string | null;
  document: DocumentDetail | null;
  documentLoading: boolean;
  settings: EditorSettings;
  activeBookId: string | null;
  expandedBooks: Record<string, boolean>;
  expandedDocs: Record<string, boolean>;
  navigation: Navigation;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  editorInstanceKey: number;
  outline: OutlineItem[];
  rightPanelOpen: boolean;
  rightPanelTab: "outline" | "links" | "info";
  sidebarCollapsed: boolean;
  overlay: OverlayName;
  toast: ToastMessage | null;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  updateStatus: UpdateCheckStatus;
  updateError: string | null;
  updateProgress: UpdateDownloadProgress | null;
  updateDownloaded: UpdateDownloadResult | null;
  updateDialogOpen: boolean;
  lastUpdateCheckAt: number | null;

  initialize: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  openDocument: (id: string, force?: boolean) => Promise<void>;
  createDocument: (
    input: Omit<CreateDocumentInput, "bookId"> & { bookId?: string },
  ) => Promise<DocumentDetail | null>;
  toggleStar: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  trashDocument: (id: string) => Promise<void>;
  restoreDocument: (id: string) => Promise<void>;
  deletePermanently: (id: string) => Promise<void>;
  duplicateDocument: (id: string) => Promise<void>;
  moveDocument: (input: MoveDocumentInput) => Promise<void>;
  createBook: (input: {
    name: string;
    description: string;
    icon: string;
    color: string;
  }) => Promise<Book | null>;
  updateBook: (input: UpdateBookInput) => Promise<boolean>;
  deleteBook: (id: string) => Promise<void>;
  createMemo: (input?: CreateMemoInput) => Promise<Memo | null>;
  patchMemoLocal: (
    id: string,
    patch: Partial<Pick<Memo, "title" | "content" | "tags" | "isPinned">>,
  ) => void;
  saveMemo: (input: UpdateMemoInput) => Promise<Memo | null>;
  deleteMemo: (id: string) => Promise<void>;
  toggleMemoPin: (id: string) => Promise<void>;
  setSelectedMemo: (id: string | null) => void;
  createDataTable: (input?: CreateDataTableInput) => Promise<DataTable | null>;
  patchDataTableLocal: (id: string, patch: Partial<DataTable>) => void;
  saveDataTable: (input: UpdateDataTableInput) => Promise<DataTable | null>;
  deleteDataTable: (id: string) => Promise<void>;
  setSelectedDataTable: (id: string | null) => void;
  applySavedSummary: (
    summary: DocumentSummary,
    content?: Partial<
      Pick<
        DocumentDetail,
        "contentJson" | "contentHtml" | "contentMarkdown" | "contentText"
      >
    >,
  ) => void;
  applyRestoredDocument: (doc: DocumentDetail) => void;
  setSaveStatus: (status: SaveStatus, savedAt?: number | null) => void;
  setNavigation: (navigation: Navigation) => void;
  setActiveBook: (bookId: string) => void;
  toggleBook: (bookId: string) => void;
  toggleDoc: (docId: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setOutline: (items: OutlineItem[]) => void;
  setRightPanelOpen: (open: boolean) => void;
  setRightPanelTab: (tab: "outline" | "links" | "info") => void;
  setOverlay: (overlay: OverlayName) => void;
  updateSetting: <K extends keyof EditorSettings>(
    key: K,
    value: EditorSettings[K],
  ) => Promise<void>;
  checkForUpdates: (options?: {
    manual?: boolean;
  }) => Promise<UpdateInfo | null>;
  openUpdateDialog: () => void;
  closeUpdateDialog: () => void;
  startUpdateDownload: () => Promise<void>;
  retryUpdateInstall: () => Promise<void>;
  setUpdateProgress: (progress: UpdateDownloadProgress | null) => void;
  showToast: (message: string, tone?: ToastMessage["tone"]) => void;
  clearToast: () => void;
}

function upsertSummary(
  documents: DocumentSummary[],
  summary: DocumentSummary,
) {
  const exists = documents.some((item) => item.id === summary.id);
  return exists
    ? documents.map((item) => (item.id === summary.id ? summary : item))
    : [summary, ...documents];
}

function detailToSummary(doc: DocumentDetail): DocumentSummary {
  const {
    contentJson: _contentJson,
    contentHtml: _contentHtml,
    contentMarkdown: _contentMarkdown,
    contentText: _contentText,
    ...summary
  } = doc;
  return summary;
}

function sortMemos(memos: Memo[]) {
  return [...memos].sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) ||
      b.updatedAt - a.updatedAt ||
      b.createdAt - a.createdAt,
  );
}

function markAncestorsExpanded(
  expandedDocs: Record<string, boolean>,
  documents: DocumentSummary[],
  doc: DocumentSummary,
) {
  const next = { ...expandedDocs };
  let parentId = doc.parentId;
  const byId = new Map(documents.map((item) => [item.id, item]));
  const guard = new Set<string>();
  while (parentId && !guard.has(parentId)) {
    guard.add(parentId);
    next[parentId] = true;
    parentId = byId.get(parentId)?.parentId ?? null;
  }
  return next;
}

export const useAppStore = create<AppState>((set, get) => ({
  initializing: false,
  initialized: false,
  initializationError: null,
  workspace: null,
  books: [],
  documents: [],
  memos: [],
  dataTables: [],
  links: [],
  selectedMemoId: null,
  selectedDataTableId: null,
  document: null,
  documentLoading: false,
  settings: DEFAULT_SETTINGS,
  activeBookId: null,
  expandedBooks: {},
  expandedDocs: {},
  navigation: { type: "home" },
  saveStatus: "idle",
  lastSavedAt: null,
  editorInstanceKey: 0,
  outline: [],
  rightPanelOpen: true,
  rightPanelTab: "outline",
  sidebarCollapsed: false,
  overlay: null,
  toast: null,
  appVersion: "",
  updateInfo: null,
  updateStatus: "idle",
  updateError: null,
  updateProgress: null,
  updateDownloaded: null,
  updateDialogOpen: false,
  lastUpdateCheckAt: null,

  initialize: async () => {
    if (get().initializing || (get().initialized && !get().initializationError)) {
      return;
    }
    set({ initializing: true, initializationError: null });
    try {
      const [payload, appVersion] = await Promise.all([
        api.bootstrap(),
        api.getAppVersion().catch(() => ""),
      ]);
      const settings = parseSettings(payload.settings);
      const savedSession = readPersistedSession();
      const workspace = payload.workspaces[0] ?? null;
      const memos = sortMemos(payload.memos ?? []);
      const dataTables = [...(payload.dataTables ?? [])].sort(
        (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
      );
      const expandedBooks = Object.fromEntries(
        payload.books.map((book) => [book.id, true]),
      );
      const activeDocuments = payload.documents.filter((doc) => !doc.isDeleted);
      const welcome =
        activeDocuments.find((doc) => doc.id === "doc-welcome") ??
        activeDocuments[0] ??
        null;
      const restoredMemoId =
        savedSession?.selectedMemoId &&
        memos.some((memo) => memo.id === savedSession.selectedMemoId)
          ? savedSession.selectedMemoId
          : memos[0]?.id ?? null;
      const restoredTableId =
        savedSession?.selectedDataTableId &&
        dataTables.some(
          (table) => table.id === savedSession.selectedDataTableId,
        )
          ? savedSession.selectedDataTableId
          : dataTables[0]?.id ?? null;
      let restoredNavigation: Navigation;
      const savedNavigation = savedSession?.navigation;
      if (!savedNavigation) {
        restoredNavigation = welcome
          ? { type: "doc", docId: welcome.id }
          : { type: "home" };
      } else if (savedNavigation.type === "doc") {
        const restoredDoc = activeDocuments.find(
          (doc) => doc.id === savedNavigation.docId,
        );
        restoredNavigation = restoredDoc
          ? { type: "doc", docId: restoredDoc.id }
          : welcome
            ? { type: "doc", docId: welcome.id }
            : { type: "home" };
      } else if (savedNavigation.type === "books") {
        const bookId =
          savedNavigation.bookId &&
          payload.books.some(
            (book) => book.id === savedNavigation.bookId,
          )
            ? savedNavigation.bookId
            : undefined;
        restoredNavigation = bookId
          ? { type: "books", bookId }
          : { type: "books" };
      } else if (savedNavigation.type === "databases") {
        restoredNavigation = restoredTableId
          ? { type: "databases", tableId: restoredTableId }
          : { type: "databases" };
      } else {
        restoredNavigation = savedNavigation;
      }
      if (!isNavigationAllowed(restoredNavigation, settings.disabledPlugins)) {
        restoredNavigation = welcome
          ? { type: "doc", docId: welcome.id }
          : { type: "home" };
      }
      const restoredBookId =
        restoredNavigation.type === "books"
          ? restoredNavigation.bookId ??
            welcome?.bookId ??
            payload.books[0]?.id ??
            null
          : restoredNavigation.type === "doc"
            ? activeDocuments.find((doc) => doc.id === restoredNavigation.docId)
                ?.bookId ??
              welcome?.bookId ??
              payload.books[0]?.id ??
              null
            : welcome?.bookId ?? payload.books[0]?.id ?? null;
      set({
        workspace,
        books: payload.books,
        documents: payload.documents,
        memos,
        dataTables,
        links: payload.links ?? [],
        selectedMemoId: restoredMemoId,
        selectedDataTableId: restoredTableId,
        settings,
        activeBookId: restoredBookId,
        expandedBooks,
        navigation: restoredNavigation,
        rightPanelOpen: savedSession
          ? savedSession.rightPanelOpen
          : settings.showOutline,
        rightPanelTab: savedSession?.rightPanelTab ?? "outline",
        sidebarCollapsed: savedSession?.sidebarCollapsed ?? false,
        appVersion,
      });
      if (restoredNavigation.type === "doc") {
        await get().openDocument(restoredNavigation.docId);
      }
      set({ initializing: false, initialized: true });
    } catch (error) {
      set({
        initializing: false,
        initialized: true,
        initializationError:
          error instanceof Error ? error.message : String(error),
      });
    }
  },

  refreshBootstrap: async () => {
    const payload = await api.bootstrap();
    const memos = sortMemos(payload.memos ?? []);
    const dataTables = [...(payload.dataTables ?? [])].sort(
      (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
    );
    const selectedMemoId =
      get().selectedMemoId &&
      memos.some((memo) => memo.id === get().selectedMemoId)
        ? get().selectedMemoId
        : memos[0]?.id ?? null;
    const currentBookId = get().activeBookId;
    const nextBookId =
      payload.books.some((book) => book.id === currentBookId)
        ? currentBookId
        : payload.books[0]?.id ?? null;
    const selectedDataTableId =
      get().selectedDataTableId &&
      dataTables.some((table) => table.id === get().selectedDataTableId)
        ? get().selectedDataTableId
        : dataTables[0]?.id ?? null;
    set({
      workspace: payload.workspaces[0] ?? get().workspace,
      books: payload.books,
      documents: payload.documents,
      memos,
      dataTables,
      links: payload.links ?? [],
      selectedMemoId,
      selectedDataTableId,
      activeBookId: nextBookId,
    });
  },

  openDocument: async (id, force = false) => {
    const existing = get().document;
    await flushPendingEditors();
    if (!force && existing?.id === id) {
      set({ navigation: { type: "doc", docId: id }, overlay: null });
      return;
    }
    set({ documentLoading: true, overlay: null });
    try {
      const doc = await api.getDocument(id);
      const documents = get().documents;
      if (doc.isDeleted) {
        set({ documentLoading: false });
        get().showToast("该文档位于回收站，请先恢复", "error");
        return;
      }
      const summary =
        documents.find((item) => item.id === id) ?? detailToSummary(doc);
      const expandedDocs = markAncestorsExpanded(
        get().expandedDocs,
        documents,
        summary,
      );
      const expandedBooks = {
        ...get().expandedBooks,
        [doc.bookId]: true,
      };
      set((state) => ({
        document: doc,
        documentLoading: false,
        activeBookId: doc.bookId,
        expandedBooks,
        expandedDocs,
        navigation: { type: "doc", docId: id },
        editorInstanceKey: state.editorInstanceKey + 1,
        saveStatus: "saved",
        lastSavedAt: doc.updatedAt,
        outline: [],
      }));
    } catch (error) {
      set({ documentLoading: false });
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  createDocument: async (input) => {
    await flushPendingEditors();
    const bookId =
      input.bookId ??
      get().activeBookId ??
      get().books[0]?.id ??
      null;
    if (!bookId) {
      get().showToast("请先创建一个知识库", "error");
      set({ overlay: "create-book" });
      return null;
    }
    try {
      const doc = await api.createDocument({ ...input, bookId });
      await get().refreshBootstrap();
      const summary = get().documents.find((item) => item.id === doc.id);
      set((state) => ({
        document: doc,
        activeBookId: doc.bookId,
        expandedBooks: { ...state.expandedBooks, [doc.bookId]: true },
        expandedDocs: {
          ...state.expandedDocs,
          ...(doc.parentId ? { [doc.parentId]: true } : {}),
        },
        navigation: { type: "doc", docId: doc.id },
        editorInstanceKey: state.editorInstanceKey + 1,
        saveStatus: "saved",
        lastSavedAt: doc.updatedAt,
        overlay: null,
        outline: [],
        documents: summary
          ? upsertSummary(state.documents, summary)
          : state.documents,
      }));
      return doc;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  toggleStar: async (id) => {
    try {
      const isStarred = await api.toggleStar(id);
      set((state) => ({
        documents: state.documents.map((doc) =>
          doc.id === id ? { ...doc, isStarred } : doc,
        ),
        document:
          state.document?.id === id
            ? { ...state.document, isStarred }
            : state.document,
      }));
      get().showToast(isStarred ? "已收藏" : "已取消收藏");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  togglePin: async (id) => {
    try {
      const isPinned = await api.togglePin(id);
      set((state) => ({
        documents: state.documents.map((doc) =>
          doc.id === id ? { ...doc, isPinned } : doc,
        ),
        document:
          state.document?.id === id
            ? { ...state.document, isPinned }
            : state.document,
      }));
      get().showToast(isPinned ? "已置顶" : "已取消置顶");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  trashDocument: async (id) => {
    try {
      await flushPendingEditors();
      const updated = await api.trashDocument(id);
      const ids = new Set(updated.map((doc) => doc.id));
      set((state) => {
        const nextDocuments = state.documents.map((doc) =>
          ids.has(doc.id)
            ? { ...doc, isDeleted: true, deletedAt: updated.find((item) => item.id === doc.id)?.deletedAt ?? Date.now() }
            : doc,
        );
        const currentDeleted = state.document ? ids.has(state.document.id) : false;
        return {
          documents: nextDocuments,
          links: reconcileDocumentLinks(
            state.links.filter((link) => !ids.has(link.sourceDocId)),
            {
              documents: nextDocuments,
              memos: state.memos,
              dataTables: state.dataTables,
            },
          ),
          document: currentDeleted ? null : state.document,
          navigation: currentDeleted ? { type: "home" } : state.navigation,
          saveStatus: currentDeleted ? "idle" : state.saveStatus,
        };
      });
      get().showToast("已移到回收站");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  restoreDocument: async (id) => {
    try {
      const updated = await api.restoreDocument(id);
      set((state) => ({
        documents: state.documents.map((doc) => {
          const match = updated.find((item) => item.id === doc.id);
          return match ? match : doc;
        }),
      }));
      await get().refreshBootstrap();
      get().showToast("文档已恢复");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  deletePermanently: async (id) => {
    try {
      await api.deleteDocumentPermanently(id);
      set((state) => {
        const deletedIds = new Set<string>([id]);
        let changed = true;
        while (changed) {
          changed = false;
          state.documents.forEach((doc) => {
            if (doc.parentId && deletedIds.has(doc.parentId) && !deletedIds.has(doc.id)) {
              deletedIds.add(doc.id);
              changed = true;
            }
          });
        }
        return {
          documents: state.documents.filter((doc) => !deletedIds.has(doc.id)),
          links: state.links.filter(
            (link) => !deletedIds.has(link.sourceDocId),
          ),
        };
      });
      await get().refreshBootstrap();
      get().showToast("已永久删除");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  duplicateDocument: async (id) => {
    try {
      await flushPendingEditors();
      const duplicate = await api.duplicateDocument(id);
      await get().refreshBootstrap();
      await get().openDocument(duplicate.id, true);
      get().showToast("已创建文档副本");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  moveDocument: async (input) => {
    try {
      const moved = await api.moveDocument(input);
      set((state) => ({
        documents: state.documents.map((doc) =>
          doc.id === moved.id ? moved : doc,
        ),
        document:
          state.document?.id === moved.id
            ? {
                ...state.document,
                bookId: moved.bookId,
                bookName: moved.bookName,
                parentId: moved.parentId,
                sortOrder: moved.sortOrder,
              }
            : state.document,
        activeBookId: moved.bookId,
        expandedBooks: {
          ...state.expandedBooks,
          [moved.bookId]: true,
          ...(moved.parentId ? { [moved.parentId]: true } : {}),
        },
      }));
      await get().refreshBootstrap();
      get().showToast("文档已移动");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  createBook: async (input) => {
    try {
      const book = await api.createBook(
        input.name,
        input.description,
        input.icon,
        input.color,
      );
      set((state) => ({
        books: [...state.books, book],
        activeBookId: book.id,
        expandedBooks: { ...state.expandedBooks, [book.id]: true },
        overlay: null,
      }));
      get().showToast("知识库已创建", "success");
      return book;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  updateBook: async (input) => {
    try {
      const updated = await api.updateBook(input);
      set((state) => ({
        books: state.books.map((book) =>
          book.id === updated.id ? updated : book,
        ),
        documents: state.documents.map((doc) =>
          doc.bookId === updated.id ? { ...doc, bookName: updated.name } : doc,
        ),
        document:
          state.document?.bookId === updated.id
            ? { ...state.document, bookName: updated.name }
            : state.document,
      }));
      return true;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return false;
    }
  },

  deleteBook: async (id) => {
    try {
      await api.deleteBook(id);
      set((state) => {
        const books = state.books.filter((book) => book.id !== id);
        const activeBookId =
          state.activeBookId === id
            ? books[0]?.id ?? null
            : state.activeBookId;
        const navigation =
          state.navigation.type === "books" &&
          state.navigation.bookId === id
            ? { type: "books" as const }
            : state.navigation;
        return { books, activeBookId, navigation };
      });
      get().showToast("知识库已删除");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  createMemo: async (input = {}) => {
    try {
      const memo = await api.createMemo(input);
      set((state) => ({
        memos: sortMemos([memo, ...state.memos]),
        selectedMemoId: memo.id,
      }));
      return memo;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  patchMemoLocal: (id, patch) => {
    set((state) => {
      const memos = sortMemos(
        state.memos.map((memo) =>
          memo.id === id
            ? { ...memo, ...patch, updatedAt: Date.now() }
            : memo,
        ),
      );
      return {
        memos,
        links: reconcileDocumentLinks(state.links, {
          documents: state.documents,
          memos,
          dataTables: state.dataTables,
        }),
      };
    });
  },

  saveMemo: async (input) => {
    try {
      const memo = await api.updateMemo(input);
      set((state) => {
        const memos = sortMemos(
          state.memos.map((item) => (item.id === memo.id ? memo : item)),
        );
        return {
          memos,
          links: reconcileDocumentLinks(state.links, {
            documents: state.documents,
            memos,
            dataTables: state.dataTables,
          }),
        };
      });
      return memo;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  deleteMemo: async (id) => {
    try {
      await api.deleteMemo(id);
      set((state) => {
        const memos = state.memos.filter((memo) => memo.id !== id);
        const selectedMemoId =
          state.selectedMemoId === id
            ? sortMemos(memos)[0]?.id ?? null
            : state.selectedMemoId;
        return {
          memos,
          selectedMemoId,
        };
      });
      await get().refreshBootstrap();
      get().showToast("小记已删除");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  toggleMemoPin: async (id) => {
    try {
      const isPinned = await api.toggleMemoPin(id);
      set((state) => ({
        memos: sortMemos(
          state.memos.map((memo) =>
            memo.id === id ? { ...memo, isPinned } : memo,
          ),
        ),
      }));
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  setSelectedMemo: (id) => set({ selectedMemoId: id }),

  createDataTable: async (input = {}) => {
    try {
      const table = await api.createDataTable(input);
      set((state) => ({
        dataTables: [table, ...state.dataTables],
        selectedDataTableId: table.id,
      }));
      return table;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  patchDataTableLocal: (id, patch) => {
    set((state) => {
      const dataTables = state.dataTables.map((table) =>
        table.id === id
          ? { ...table, ...patch, updatedAt: Date.now() }
          : table,
      );
      return {
        dataTables,
        links: reconcileDocumentLinks(state.links, {
          documents: state.documents,
          memos: state.memos,
          dataTables,
        }),
      };
    });
  },

  saveDataTable: async (input) => {
    try {
      const saved = await api.updateDataTable(input);
      set((state) => {
        const dataTables = state.dataTables.map((table) =>
          table.id === saved.id ? saved : table,
        );
        return {
          dataTables,
          links: reconcileDocumentLinks(state.links, {
            documents: state.documents,
            memos: state.memos,
            dataTables,
          }),
        };
      });
      return saved;
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return null;
    }
  },

  deleteDataTable: async (id) => {
    try {
      await api.deleteDataTable(id);
      set((state) => {
        const dataTables = state.dataTables.filter((table) => table.id !== id);
        const selectedDataTableId =
          state.selectedDataTableId === id
            ? dataTables[0]?.id ?? null
            : state.selectedDataTableId;
        return {
          dataTables,
          selectedDataTableId,
          navigation:
            state.navigation.type === "databases" &&
            state.navigation.tableId === id
              ? { type: "databases", tableId: selectedDataTableId ?? undefined }
              : state.navigation,
        };
      });
      await get().refreshBootstrap();
      get().showToast("数据表已删除");
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  setSelectedDataTable: (id) => {
    set((state) => ({
      selectedDataTableId: id,
      navigation:
        state.navigation.type === "databases"
          ? { type: "databases", tableId: id ?? undefined }
          : state.navigation,
    }));
  },

  applySavedSummary: (summary, content) => {
    set((state) => {
      const contentHtml = content?.contentHtml;
      const nextDocuments = upsertSummary(state.documents, summary);
      const extractedLinks =
        typeof contentHtml === "string"
          ? [
              ...state.links.filter(
                (link) => link.sourceDocId !== summary.id,
              ),
              ...extractLinksFromHtml(summary.id, contentHtml),
            ]
          : state.links;
      const links = reconcileDocumentLinks(extractedLinks, {
        documents: nextDocuments,
        memos: state.memos,
        dataTables: state.dataTables,
      });
      return {
        links,
        documents: nextDocuments,
        document:
          state.document?.id === summary.id
            ? {
                ...state.document,
                ...summary,
                ...(content ?? {}),
              }
            : state.document,
      };
    });
  },

  applyRestoredDocument: (doc) => {
    const documents = get().documents;
    const summary =
      documents.find((item) => item.id === doc.id) ?? detailToSummary(doc);
    set((state) => {
      const nextDocuments = upsertSummary(state.documents, {
        ...summary,
        title: doc.title,
        excerpt: doc.excerpt,
        wordCount: doc.wordCount,
        version: doc.version,
        updatedAt: doc.updatedAt,
      });
      return {
        document: doc,
        documents: nextDocuments,
        links: reconcileDocumentLinks(
          [
            ...state.links.filter((link) => link.sourceDocId !== doc.id),
            ...extractLinksFromHtml(doc.id, doc.contentHtml),
          ],
          {
            documents: nextDocuments,
            memos: state.memos,
            dataTables: state.dataTables,
          },
        ),
        editorInstanceKey: state.editorInstanceKey + 1,
        saveStatus: "saved",
        lastSavedAt: doc.updatedAt,
        overlay: null,
        outline: [],
      };
    });
  },

  setSaveStatus: (status, savedAt) =>
    set((state) => ({
      saveStatus: status,
      lastSavedAt: savedAt === undefined ? state.lastSavedAt : savedAt,
    })),

  setNavigation: (navigation) => {
    if (!isNavigationAllowed(navigation, get().settings.disabledPlugins)) {
      get().showToast("该功能对应的插件已关闭，可在设置 → 插件中重新启用");
      return;
    }
    const apply = () => set({ navigation, overlay: null });
    if (navigation.type !== "doc") {
      void flushPendingEditors().finally(apply);
      return;
    }
    apply();
  },
  setActiveBook: (bookId) =>
    set((state) => ({
      activeBookId: bookId,
      expandedBooks: { ...state.expandedBooks, [bookId]: true },
    })),
  toggleBook: (bookId) =>
    set((state) => ({
      expandedBooks: {
        ...state.expandedBooks,
        [bookId]: !state.expandedBooks[bookId],
      },
    })),
  toggleDoc: (docId) =>
    set((state) => ({
      expandedDocs: {
        ...state.expandedDocs,
        [docId]: !state.expandedDocs[docId],
      },
    })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setOutline: (items) => set({ outline: items }),
  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  setRightPanelTab: (tab) => set({ rightPanelTab: tab }),
  setOverlay: (overlay) => set({ overlay }),

  updateSetting: async (key, value) => {
    set((state) => {
      const nextSettings = { ...state.settings, [key]: value };
      const nextDisabled =
        key === "disabledPlugins"
          ? normalizeDisabledPlugins(value)
          : state.settings.disabledPlugins;
      return {
        settings: nextSettings,
        ...(key === "showOutline" ? { rightPanelOpen: Boolean(value) } : {}),
        ...(key === "disabledPlugins" &&
        !isNavigationAllowed(state.navigation, nextDisabled)
          ? { navigation: { type: "home" } as Navigation }
          : {}),
      };
    });
    try {
      await api.setSetting(
        key,
        typeof value === "string" ? value : JSON.stringify(value),
      );
    } catch (error) {
      get().showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    }
  },

  checkForUpdates: async (options = {}) => {
    const state = get();
    if (
      state.updateStatus === "checking" ||
      state.updateStatus === "downloading" ||
      state.updateStatus === "installing"
    ) {
      return state.updateInfo;
    }
    set({ updateStatus: "checking", updateError: null });
    try {
      const info = await api.checkUpdate({
        source: state.settings.updateDownloadSource,
        customMirror: state.settings.updateCustomMirror,
      });
      const overlay = get().overlay;
      const shouldPrompt =
        info.hasUpdate && !options.manual && overlay === null;
      const keepDialogOpen =
        Boolean(get().updateDialogOpen) && info.hasUpdate;
      set({
        updateInfo: info,
        updateStatus: info.hasUpdate ? "available" : "up-to-date",
        updateError: null,
        updateProgress: null,
        updateDownloaded: info.hasUpdate ? get().updateDownloaded : null,
        updateDialogOpen: shouldPrompt || keepDialogOpen,
        lastUpdateCheckAt: Date.now(),
      });
      if (options.manual) {
        get().showToast(
          info.hasUpdate
            ? `发现新版本 v${info.latestVersion}`
            : "当前已是最新版本",
          info.hasUpdate ? "default" : "success",
        );
      } else if (info.hasUpdate && overlay !== null) {
        get().showToast(
          `发现新版本 v${info.latestVersion}，可在设置 > 更新中查看`,
        );
      }
      return info;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ updateStatus: "error", updateError: message });
      if (options.manual) get().showToast(message, "error");
      return null;
    }
  },

  openUpdateDialog: () => {
    if (get().updateInfo?.hasUpdate) {
      set({ updateDialogOpen: true });
    }
  },

  closeUpdateDialog: () => {
    const status = get().updateStatus;
    if (status === "downloading" || status === "installing") return;
    set({ updateDialogOpen: false });
  },

  startUpdateDownload: async () => {
    const state = get();
    if (
      state.updateStatus === "downloading" ||
      state.updateStatus === "installing"
    ) {
      return;
    }
    if (!state.updateInfo?.hasUpdate) return;
    const asset = state.updateInfo.asset;
    set({
      updateStatus: "downloading",
      updateError: null,
      updateDownloaded: null,
      updateProgress: {
        assetName: asset?.name ?? "",
        downloaded: 0,
        total: asset?.size ?? 0,
        percent: 0,
        phase: "probing",
        source: "正在准备下载",
        mirror: null,
      },
    });
    try {
      const result = await api.downloadUpdate({
        source: state.settings.updateDownloadSource,
        customMirror: state.settings.updateCustomMirror,
      });
      set({
        updateDownloaded: result,
        updateStatus: "downloaded",
        updateError: null,
      });
      await get().retryUpdateInstall();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ updateStatus: "error", updateError: message });
      get().showToast(message, "error");
    }
  },

  retryUpdateInstall: async () => {
    const state = get();
    if (!state.updateDownloaded) {
      await get().startUpdateDownload();
      return;
    }
    set({ updateStatus: "installing", updateError: null });
    try {
      await flushPendingEditors();
      const result = await api.installUpdate();
      if (!result.autoRestart) {
        set({
          updateStatus: "available",
          updateError: null,
          updateDownloaded: null,
          updateProgress: null,
        });
        if (get().updateDialogOpen) {
          set({ updateDialogOpen: false });
        }
        get().showToast(result.message, "success");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ updateStatus: "error", updateError: message });
      get().showToast(message, "error");
    }
  },

  setUpdateProgress: (progress) => set({ updateProgress: progress }),

  showToast: (message, tone = "default") => {
    const id = Date.now();
    set({ toast: { id, message, tone } });
    window.setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 2600);
  },

  clearToast: () => set({ toast: null }),
}));

export { DEFAULT_SETTINGS };

if (typeof window !== "undefined") {
  let lastSession = "";
  useAppStore.subscribe((state) => {
    if (!state.initialized || state.initializing) return;
    const session: PersistedSession = {
      navigation: state.navigation,
      selectedMemoId: state.selectedMemoId,
      selectedDataTableId: state.selectedDataTableId,
      sidebarCollapsed: state.sidebarCollapsed,
      rightPanelOpen: state.rightPanelOpen,
      rightPanelTab: state.rightPanelTab,
    };
    const serialized = JSON.stringify(session);
    if (serialized === lastSession) return;
    lastSession = serialized;
    writePersistedSession(session);
  });
}
