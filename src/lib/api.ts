import { invoke } from "@tauri-apps/api/core";
import type {
  Book,
  BootstrapPayload,
  CreateDocumentInput,
  CreateDataTableInput,
  CreateMemoInput,
  DataTable,
  DocumentDetail,
  DocumentSummary,
  DocumentVersion,
  Memo,
  MoveDocumentInput,
  SaveDocumentInput,
  SearchResult,
  SnapshotInput,
  UpdateBookInput,
  UpdateDataTableInput,
  UpdateMemoInput,
} from "../types";
import { localInvoke } from "./localAdapter";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (isTauri) {
    return invoke<T>(command, args);
  }
  return localInvoke<T>(command, args);
}

export const api = {
  bootstrap: () => call<BootstrapPayload>("bootstrap"),
  getDocument: (id: string) => call<DocumentDetail>("get_document", { id }),
  createDocument: (input: CreateDocumentInput) =>
    call<DocumentDetail>("create_document", { input }),
  saveDocument: (input: SaveDocumentInput) =>
    call<DocumentSummary>("save_document", { input }),
  toggleStar: (id: string) => call<boolean>("toggle_star", { id }),
  togglePin: (id: string) => call<boolean>("toggle_pin", { id }),
  trashDocument: (id: string) =>
    call<DocumentSummary[]>("trash_document", { id }),
  restoreDocument: (id: string) =>
    call<DocumentSummary[]>("restore_document", { id }),
  deleteDocumentPermanently: (id: string) =>
    call<void>("delete_document_permanently", { id }),
  duplicateDocument: (id: string) =>
    call<DocumentDetail>("duplicate_document", { id }),
  moveDocument: (input: MoveDocumentInput) =>
    call<DocumentSummary>("move_document", { input }),
  createBook: (name: string, description: string, icon: string, color: string) =>
    call<Book>("create_book", { name, description, icon, color }),
  updateBook: (input: UpdateBookInput) =>
    call<Book>("update_book", { input }),
  deleteBook: (id: string) => call<void>("delete_book", { id }),
  createMemo: (input: CreateMemoInput) =>
    call<Memo>("create_memo", { input }),
  updateMemo: (input: UpdateMemoInput) =>
    call<Memo>("update_memo", { input }),
  deleteMemo: (id: string) => call<void>("delete_memo", { id }),
  toggleMemoPin: (id: string) =>
    call<boolean>("toggle_memo_pin", { id }),
  createDataTable: (input: CreateDataTableInput = {}) =>
    call<DataTable>("create_data_table", { input }),
  updateDataTable: (input: UpdateDataTableInput) =>
    call<DataTable>("update_data_table", { input }),
  deleteDataTable: (id: string) =>
    call<void>("delete_data_table", { id }),
  searchDocuments: (query: string) =>
    call<SearchResult[]>("search_documents", { query }),
  listVersions: (documentId: string) =>
    call<DocumentVersion[]>("list_versions", { documentId }),
  snapshotDocument: (input: SnapshotInput) =>
    call<DocumentVersion>("snapshot_document", { input }),
  restoreVersion: (versionId: string) =>
    call<DocumentDetail>("restore_version", { versionId }),
  setSetting: (key: string, value: string) =>
    call<void>("set_setting", { key, value }),
  readTextFile: (path: string) =>
    call<string>("read_text_file", { path }),
  writeTextFile: (path: string, contents: string) =>
    call<void>("write_text_file", { path, contents }),
};
