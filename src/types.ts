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

export interface EditorSettings {
  theme: ThemeMode;
  fontFamily: FontFamilyId;
  fontSize: number;
  lineHeight: number;
  paperWidth: number;
  autoSaveDelay: number;
  showOutline: boolean;
  spellcheck: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiApiKey: string;
}

export type Navigation =
  | { type: "home" }
  | { type: "recent" }
  | { type: "favorites" }
  | { type: "trash" }
  | { type: "books"; bookId?: string }
  | { type: "memos" }
  | { type: "databases"; tableId?: string }
  | { type: "graph" }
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
