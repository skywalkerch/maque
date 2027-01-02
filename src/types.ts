import type { CustomTheme } from "./theme/types";

export interface Workspace {
  id: string;
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface Book {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface DocumentSummary {
  id: string;
  bookId: string;
  bookName: string;
  parentId: string | null;
  title: string;
  icon: string;
  excerpt: string;
  wordCount: number;
  isStarred: boolean;
  isPinned: boolean;
  isDeleted: boolean;
  version: number;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface DocumentDetail extends DocumentSummary {
  contentJson: string;
  contentHtml: string;
  contentMarkdown: string;
  contentText: string;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  title: string;
  contentJson: string;
  contentHtml: string;
  contentMarkdown: string;
  label: string;
  createdAt: number;
}

export interface Memo {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TodoPriority = "none" | "low" | "medium" | "high";

export interface TodoItem {
  id: string;
  title: string;
  done: boolean;
  priority: TodoPriority;
  dueDate: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export type DataColumnType =
  | "text"
  | "longText"
  | "number"
  | "select"
  | "multiSelect"
  | "date"
  | "checkbox"
  | "url";

export interface DataColumnOption {
  id: string;
  label: string;
  color: string;
}

export interface DataColumn {
  id: string;
  name: string;
  type: DataColumnType;
  options: DataColumnOption[];
  width?: number;
}

export type DataCellValue = string | string[] | boolean | number;

export interface DataRow {
  id: string;
  cells: Record<string, DataCellValue>;
  createdAt: number;
  updatedAt: number;
}

export interface DataTable {
  id: string;
  name: string;
  description: string;
  icon: string;
  columns: DataColumn[];
  rows: DataRow[];
  createdAt: number;
  updatedAt: number;
}

export type DocumentLinkTargetType = "doc" | "memo" | "database";

export interface DocumentLink {
  sourceDocId: string;
  targetType: DocumentLinkTargetType;
  targetId: string;
  targetTitle: string;
}

export interface SearchResult {
  id: string;
  bookId: string;
  bookName: string;
  title: string;
  excerpt: string;
  updatedAt: number;
}

export interface BootstrapPayload {
  workspaces: Workspace[];
  books: Book[];
  documents: DocumentSummary[];
  memos: Memo[];
  dataTables: DataTable[];
  links: DocumentLink[];
  settings: Record<string, string>;
}

export interface CreateDocumentInput {
  bookId: string;
  parentId?: string | null;
  title?: string;
  icon?: string;
  contentJson?: string;
  contentHtml?: string;
  contentMarkdown?: string;
  contentText?: string;
  excerpt?: string;
  wordCount?: number;
}

export interface SaveDocumentInput {
  id: string;
  title: string;
  icon: string;
  contentJson: string;
  contentHtml: string;
  contentMarkdown: string;
  contentText: string;
  excerpt: string;
  wordCount: number;
}

export interface MoveDocumentInput {
  id: string;
  bookId: string;
  parentId?: string | null;
  sortOrder?: number | null;
}

export interface UpdateBookInput {
  id: string;
  name?: string;
  description?: string;
  icon?: string;
  color?: string;
}

export interface CreateMemoInput {
  title?: string;
  content?: string;
  tags?: string[];
}

export interface UpdateMemoInput {
  id: string;
  title?: string;
  content?: string;
  tags?: string[];
}

export interface CreateDataTableInput {
  name?: string;
  description?: string;
  icon?: string;
  columns?: DataColumn[];
  rows?: DataRow[];
}

export interface UpdateDataTableInput {
  id: string;
  name?: string;
  description?: string;
  icon?: string;
  columns?: DataColumn[];
  rows?: DataRow[];
}

export interface SnapshotInput {
  documentId: string;
  label?: string;
}

export type ThemeMode = "light" | "dark" | "system";
export type FontFamilyId = "rounded" | "pingfang" | "system";
export type CodeFontFamilyId = "jetbrains" | "cascadia" | "consolas" | "system";
export type UpdateDownloadSource = "auto" | "github" | "custom";
export type ModelApiKind =
  | "openai-completions"
  | "anthropic-messages"
  | "google-generative-ai";
export type ModelProviderPreset =
  | "openai"
  | "anthropic"
  | "google"
  | "openrouter"
  | "deepseek"
  | "siliconflow"
  | "ollama"
  | "custom";
export type AgentReasoningLevel =
  | "off"
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";
export type AgentFileScope = "workspace" | "system";

export interface ProviderApiKey {
  id: string;
  label: string;
  key: string;
}

export interface ModelProviderConfig {
  id: string;
  name: string;
  preset: ModelProviderPreset;
  api: ModelApiKind;
  baseUrl: string;
  enabled: boolean;
  apiKeys: ProviderApiKey[];
  activeKeyId: string | null;
  models: string[];
  fetchedAt?: number | null;
}

export interface SelectedModelRef {
  providerId: string;
  modelId: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: "http" | "stdio";
  url: string;
  command: string;
  args: string[];
  headers: Record<string, string>;
  env: Record<string, string>;
  enabled: boolean;
}

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  path: string;
  content: string;
}

export interface OutboundMcpStatus {
  running: boolean;
  port: number;
  endpoint: string;
  error: string | null;
}

export interface EditorSettings {
  theme: ThemeMode;
  lightThemeId: string;
  darkThemeId: string;
  customThemes: CustomTheme[];
  uiFontFamily: FontFamilyId;
  uiFontSize: number;
  editorFontFamily: FontFamilyId;
  editorFontSize: number;
  codeFontFamily: CodeFontFamilyId;
  codeFontSize: number;
  agentFontFamily: FontFamilyId;
  agentFontSize: number;
  lineHeight: number;
  paperWidth: number;
  autoSaveDelay: number;
  showOutline: boolean;
  spellcheck: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiApiKey: string;
  modelProviders: ModelProviderConfig[];
  selectedModel: SelectedModelRef | null;
  agentReasoning: AgentReasoningLevel;
  shortcuts: Record<string, string>;
  mcpServers: McpServerConfig[];
  agentFileScope: AgentFileScope;
  agentFileWrite: boolean;
  outboundMcpEnabled: boolean;
  outboundMcpPort: number;
  outboundMcpToken: string;
  disabledPlugins: string[];
  autoCheckUpdates: boolean;
  updateDownloadSource: UpdateDownloadSource;
  updateCustomMirror: string;
}

export type UpdateCheckStatus =
  | "idle"
  | "checking"
  | "up-to-date"
  | "available"
  | "downloading"
  | "downloaded"
  | "installing"
  | "error";

export interface UpdateAsset {
  name: string;
  size: number;
  sha256: string | null;
  installKind: string;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  tagName: string;
  releaseName: string;
  publishedAt: string | null;
  notes: string;
  releaseUrl: string;
  asset: UpdateAsset | null;
  hasUpdate: boolean;
  checkedAt: number;
}

export interface UpdateDownloadProgress {
  assetName: string;
  downloaded: number;
  total: number;
  percent: number;
  phase: "probing" | "downloading" | "verifying";
  source: string;
  mirror: string | null;
}

export interface UpdateDownloadResult {
  version: string;
  assetName: string;
  fileSize: number;
  sha256: string;
  source: string;
  mirror: string | null;
}

export interface UpdateInstallResult {
  message: string;
  autoRestart: boolean;
}

export type Navigation =
  | { type: "home" }
  | { type: "recent" }
  | { type: "favorites" }
  | { type: "trash" }
  | { type: "books"; bookId?: string }
  | { type: "memos" }
  | { type: "todos" }
  | { type: "databases"; tableId?: string }
  | { type: "graph" }
  | { type: "wiki" }
  | { type: "whiteboard" }
  | { type: "doc"; docId: string };

export interface DocumentSnapshot {
  id: string;
  title: string;
  icon: string;
  contentJson: string;
  contentHtml: string;
  contentMarkdown: string;
  contentText: string;
  excerpt: string;
  wordCount: number;
}

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
  position: number;
}

export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error";
