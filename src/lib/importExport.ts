import { flushActiveEditor } from "../editor/bridge";
import { useAppStore } from "../store/useAppStore";
import type { DocumentDetail } from "../types";
import {
  pickMarkdownFile,
  saveTextFile,
} from "./desktop";
import {
  htmlToMarkdown,
  htmlToPlainText,
  markdownToHtml,
} from "./markdown";
import {
  estimateWordCount,
  makeExcerpt,
} from "./utils";

function safeFilename(title: string) {
  const cleaned = title.replace(/[\\/:*?"<>|]/g, "_").trim();
  return cleaned || "无标题文档";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function importMarkdownAsDocument(
  bookId: string,
  parentId: string | null = null,
) {
  const picked = await pickMarkdownFile();
  if (!picked) return null;
  const contentHtml = markdownToHtml(picked.content);
  const contentText = htmlToPlainText(contentHtml);
  const heading = picked.content.match(/^\s*#\s+(.+?)\s*$/m)?.[1];
  const title =
    heading?.replace(/[*_`~]/g, "").trim() ||
    picked.name.replace(/\.(md|markdown|txt)$/i, "").trim() ||
    "导入的文档";
  return useAppStore.getState().createDocument({
    bookId,
    parentId,
    title,
    icon: "file-text",
    contentJson: "",
    contentHtml,
    contentMarkdown: picked.content,
    contentText,
    excerpt: makeExcerpt(contentText),
    wordCount: estimateWordCount(contentText),
  });
}

async function latestDocument(doc: DocumentDetail) {
  await flushActiveEditor();
  const current = useAppStore.getState().document;
  return current?.id === doc.id ? current : doc;
}

export async function exportDocumentAsMarkdown(doc: DocumentDetail) {
  const latest = await latestDocument(doc);
  const markdown =
    latest.contentMarkdown.trim() || htmlToMarkdown(latest.contentHtml);
  const saved = await saveTextFile(
    `${safeFilename(latest.title)}.md`,
    `${markdown.trim()}\n`,
  );
  if (saved) {
    useAppStore.getState().showToast("已导出 Markdown", "success");
  }
  return saved;
}

export async function exportDocumentAsHtml(doc: DocumentDetail) {
  const latest = await latestDocument(doc);
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(latest.title || "无标题文档")}</title>
  <style>
    body { margin: 0; background: #f4f5f5; color: #262626; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; line-height: 1.8; }
    main { box-sizing: border-box; max-width: 860px; margin: 32px auto; padding: 48px 56px; background: #fff; border-radius: 8px; }
    img { max-width: 100%; border-radius: 6px; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #dfe2e1; padding: 8px 12px; text-align: left; }
    pre { overflow: auto; padding: 16px; border-radius: 6px; background: #f6f7f7; }
    blockquote { margin: 16px 0; padding: 4px 16px; border-left: 3px solid #00b96b; color: #585a5a; }
  </style>
</head>
<body>
  <main>${latest.contentHtml}</main>
</body>
</html>
`;
  const saved = await saveTextFile(
    `${safeFilename(latest.title)}.html`,
    html,
    "text/html;charset=utf-8",
  );
  if (saved) {
    useAppStore.getState().showToast("已导出 HTML", "success");
  }
  return saved;
}
