import type {
  DataTable,
  DocumentLink,
  DocumentSummary,
  Memo,
} from "../types";
import { getMemoTitle } from "./utils";

function decodeLinkAttr(value: string | null) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractLinksFromHtml(
  sourceDocId: string,
  html: string,
): DocumentLink[] {
  const links: DocumentLink[] = [];
  if (!html) return links;
  const container = document.createElement("template");
  container.innerHTML = html;
  const seen = new Set<string>();
  const collect = (
    selector: string,
    targetType: DocumentLink["targetType"],
    idAttr: string,
    titleAttr: string,
  ) => {
    container.content.querySelectorAll(selector).forEach((element) => {
      const targetId = decodeLinkAttr(element.getAttribute(idAttr));
      if (!targetId) return;
      const key = `${sourceDocId}|${targetType}|${targetId}`;
      if (seen.has(key)) return;
      seen.add(key);
      links.push({
        sourceDocId,
        targetType,
        targetId,
        targetTitle: decodeLinkAttr(element.getAttribute(titleAttr)),
      });
    });
  };
  collect(
    '[data-type="doc-reference"][data-doc-id]',
    "doc",
    "data-doc-id",
    "data-doc-title",
  );
  collect(
    '[data-type="wiki-link"][data-doc-id]',
    "doc",
    "data-doc-id",
    "data-doc-title",
  );
  collect(
    '[data-type="wiki-embed"][data-doc-id]',
    "doc",
    "data-doc-id",
    "data-doc-title",
  );
  collect(
    '[data-type="memo-block"][data-memo-id]',
    "memo",
    "data-memo-id",
    "data-memo-title",
  );
  collect(
    '[data-type="database-block"][data-table-id]',
    "database",
    "data-table-id",
    "data-table-title",
  );
  return links;
}

export interface DocumentLinkTargets {
  documents: Array<Pick<DocumentSummary, "id" | "title" | "isDeleted">>;
  memos: Array<Pick<Memo, "id" | "title" | "content">>;
  dataTables: Array<Pick<DataTable, "id" | "name">>;
}

export function reconcileDocumentLinks(
  links: DocumentLink[],
  targets: DocumentLinkTargets,
): DocumentLink[] {
  const docTitles = new Map(
    targets.documents.map((doc) => [
      doc.id,
      doc.title.trim() || "无标题文档",
    ]),
  );
  const memoTitles = new Map(
    targets.memos.map((memo) => [memo.id, getMemoTitle(memo)]),
  );
  const tableNames = new Map(
    targets.dataTables.map((table) => [
      table.id,
      table.name.trim() || "未命名数据表",
    ]),
  );
  return links.map((link) => {
    const liveTitle =
      link.targetType === "doc"
        ? docTitles.get(link.targetId)
        : link.targetType === "memo"
          ? memoTitles.get(link.targetId)
          : tableNames.get(link.targetId);
    return liveTitle !== undefined && liveTitle !== link.targetTitle
      ? { ...link, targetTitle: liveTitle }
      : link;
  });
}
