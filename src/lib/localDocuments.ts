import { open } from "@tauri-apps/plugin-dialog";
import { api, isTauri } from "./api";
import {
  htmlToMarkdown,
  htmlToPlainText,
  markdownToHtml,
  sanitizeEditorHtml,
} from "./markdown";
import { sanitizeLocalHtml } from "./markdownPreview";
import { estimateWordCount, makeExcerpt } from "./utils";

export const LOCAL_TEXT_EXTENSIONS = [
  "md",
  "markdown",
  "mdx",
  "txt",
  "text",
  "html",
  "htm",
  "json",
  "csv",
  "tsv",
  "xml",
  "yaml",
  "yml",
  "toml",
  "log",
  "rst",
  "org",
  "tex",
] as const;

export const IMPORTABLE_EXTENSIONS = [
  ...LOCAL_TEXT_EXTENSIONS,
  "docx",
] as const;

export const LOCAL_DOCUMENT_FILTERS = [
  { name: "文档", extensions: [...IMPORTABLE_EXTENSIONS] },
  { name: "Markdown", extensions: ["md", "markdown", "mdx"] },
  { name: "纯文本", extensions: ["txt", "text", "log", "rst", "org", "tex"] },
  {
    name: "网页与数据",
    extensions: ["html", "htm", "json", "csv", "tsv", "xml", "yaml", "yml", "toml"],
  },
  { name: "Word 文档", extensions: ["docx"] },
];

const MAX_TEXT_BYTES = 12 * 1024 * 1024;
const MAX_BINARY_BYTES = 48 * 1024 * 1024;

export interface PickedLocalFile {
  name: string;
  path?: string;
  ext: string;
  content?: string;
  bytes?: Uint8Array;
}

export interface ConvertedLocalDocument {
  title: string;
  icon: string;
  contentHtml: string;
  contentMarkdown: string;
  contentText: string;
  excerpt: string;
  wordCount: number;
}

export function fileExtension(name: string) {
  const clean = name.split(/[\\/]/).pop() ?? name;
  const index = clean.lastIndexOf(".");
  return index > 0 ? clean.slice(index + 1).toLowerCase() : "";
}

export function fileBaseName(name: string) {
  const clean = name.split(/[\\/]/).pop() ?? name;
  const index = clean.lastIndexOf(".");
  return (index > 0 ? clean.slice(0, index) : clean).trim() || "未命名文档";
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fenceFor(value: string) {
  const matches = value.match(/`{3,}/g) ?? [];
  const longest = matches.reduce((max, item) => Math.max(max, item.length), 2);
  return "`".repeat(longest + 1);
}

function splitFrontmatter(markdown: string) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { body: markdown, title: "" };
  const titleMatch = match[1].match(/^title\s*:\s*["']?(.+?)["']?\s*$/m);
  return {
    body: markdown.slice(match[0].length),
    title: titleMatch?.[1]?.trim() ?? "",
  };
}

function parseDelimitedRows(text: string, delimiter: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && !cell) {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some((item) => item.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    if (row.some((item) => item.trim())) rows.push(row);
  }
  return rows;
}

function escapeTableCell(value: string) {
  return value
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, "<br>")
    .trim();
}

function delimitedToMarkdown(text: string, delimiter: string) {
  const rows = parseDelimitedRows(text, delimiter).slice(0, 500);
  if (!rows.length) return null;
  const width = Math.max(...rows.map((row) => row.length));
  if (width < 2 || width > 80) return null;
  const columns = Array.from({ length: width }, (_, index) =>
    escapeTableCell(rows[0][index] ?? "") || `列 ${index + 1}`,
  );
  const lines = [
    `| ${columns.join(" | ")} |`,
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.slice(1).map((row) => {
      const cells = Array.from({ length: width }, (_, index) =>
        escapeTableCell(row[index] ?? ""),
      );
      return `| ${cells.join(" | ")} |`;
    }),
  ];
  return lines.join("\n");
}

function plainTextToHtml(text: string) {
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  if (!paragraphs.length) return "<p></p>";
  return paragraphs
    .map(
      (paragraph) =>
        `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
}

function codeBlockHtml(content: string, language: string) {
  const label = language.replace(/[^a-z0-9-]/gi, "") || "plaintext";
  return `<pre><code class="language-${label}">${escapeHtml(content)}</code></pre>`;
}

function codeBlockMarkdown(content: string, language: string) {
  const fence = fenceFor(content);
  const label = language.replace(/[^a-z0-9-]/gi, "") || "text";
  return `${fence}${label}\n${content.replace(/\r\n/g, "\n")}\n${fence}`;
}

interface MammothModule {
  convertToHtml: (input: { arrayBuffer: ArrayBuffer }) => Promise<{
    value: string;
  }>;
}

async function convertDocx(file: PickedLocalFile) {
  if (!file.bytes?.byteLength) throw new Error("Word 文档内容为空");
  const mod = (await import("mammoth")) as unknown as {
    default?: MammothModule;
  } & MammothModule;
  const mammoth = mod.default ?? mod;
  const arrayBuffer = file.bytes.buffer.slice(
    file.bytes.byteOffset,
    file.bytes.byteOffset + file.bytes.byteLength,
  ) as ArrayBuffer;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return sanitizeEditorHtml(result.value || "<p></p>");
}

export function localFileIcon(ext: string) {
  if (ext === "md" || ext === "markdown" || ext === "mdx") return "file-text";
  if (ext === "json" || ext === "xml" || ext === "yaml" || ext === "yml" || ext === "toml") {
    return "code-2";
  }
  return "file-text";
}

export async function convertLocalFileToDocument(
  file: PickedLocalFile,
): Promise<ConvertedLocalDocument> {
  const ext = file.ext || fileExtension(file.name);
  let contentHtml = "";
  let contentMarkdown = "";
  let title = "";

  if (ext === "docx") {
    contentHtml = await convertDocx(file);
    contentMarkdown = htmlToMarkdown(contentHtml);
  } else {
    const raw = file.content ?? "";
    if (raw.length > MAX_TEXT_BYTES) {
      throw new Error(`文件「${file.name}」超过 12 MB，暂不支持导入`);
    }
    if (ext === "md" || ext === "markdown" || ext === "mdx") {
      const frontmatter = splitFrontmatter(raw);
      title = frontmatter.title;
      contentMarkdown = frontmatter.body;
      contentHtml = markdownToHtml(frontmatter.body);
    } else if (ext === "html" || ext === "htm") {
      contentHtml = sanitizeLocalHtml(raw);
      contentHtml = sanitizeEditorHtml(contentHtml);
      contentMarkdown = htmlToMarkdown(contentHtml);
    } else if (ext === "csv" || ext === "tsv") {
      const table = delimitedToMarkdown(raw, ext === "tsv" ? "\t" : ",");
      if (table) {
        contentHtml = markdownToHtml(table);
        contentMarkdown = table;
      } else {
        contentHtml = codeBlockHtml(raw, ext);
        contentMarkdown = codeBlockMarkdown(raw, ext);
      }
    } else if (["json", "xml", "yaml", "yml", "toml"].includes(ext)) {
      const language = ext === "yml" ? "yaml" : ext;
      contentHtml = codeBlockHtml(raw, language);
      contentMarkdown = codeBlockMarkdown(raw, language);
    } else if (["rst", "org", "tex"].includes(ext)) {
      contentHtml = codeBlockHtml(raw, ext === "rst" ? "plaintext" : ext);
      contentMarkdown = codeBlockMarkdown(raw, ext === "rst" ? "text" : ext);
    } else {
      contentHtml = plainTextToHtml(raw);
      contentMarkdown = htmlToMarkdown(contentHtml);
    }
  }

  const contentText = htmlToPlainText(contentHtml).trim();
  if (!title) {
    const heading = contentMarkdown.match(/^\s*#\s+(.+?)\s*$/m)?.[1];
    title =
      heading?.replace(/[*_`~]/g, "").trim() || fileBaseName(file.name);
  }
  if (!contentText && !contentHtml.trim()) {
    contentHtml = "<p></p>";
  }
  return {
    title: title.trim() || "导入的文档",
    icon: localFileIcon(ext),
    contentHtml,
    contentMarkdown,
    contentText,
    excerpt: makeExcerpt(contentText),
    wordCount: estimateWordCount(contentText),
  };
}

export async function readLocalFileFromPath(
  path: string,
): Promise<PickedLocalFile> {
  const name = path.split(/[\\/]/).pop() || "未命名文档";
  const ext = fileExtension(name);
  if (ext === "docx") {
    const bytes = await api.readBinaryFile(path, MAX_BINARY_BYTES);
    return { name, path, ext, bytes: Uint8Array.from(bytes) };
  }
  const content = await api.readTextFile(path);
  if (content.length > MAX_TEXT_BYTES) {
    throw new Error(`文件「${name}」超过 12 MB，暂不支持导入`);
  }
  return { name, path, ext, content };
}

function pickBrowserFiles(multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    input.accept = [
      ...IMPORTABLE_EXTENSIONS.map((ext) => `.${ext}`),
      "text/markdown",
      "text/plain",
      "text/html",
      "application/json",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ].join(",");
    input.oncancel = () => resolve([]);
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}

export async function pickLocalFiles(
  multiple = true,
): Promise<PickedLocalFile[]> {
  if (isTauri) {
    const selected = await open({
      multiple,
      directory: false,
      filters: LOCAL_DOCUMENT_FILTERS,
    });
    if (!selected) return [];
    const paths = Array.isArray(selected) ? selected : [selected];
    const results: PickedLocalFile[] = [];
    for (const path of paths) {
      try {
        results.push(await readLocalFileFromPath(path));
      } catch (error) {
        const name = path.split(/[\\/]/).pop() || path;
        throw new Error(
          `读取「${name}」失败：${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return results;
  }
  const files = await pickBrowserFiles(multiple);
  const results: PickedLocalFile[] = [];
  for (const file of files) {
    const ext = fileExtension(file.name);
    if (ext === "docx") {
      if (file.size > MAX_BINARY_BYTES) {
        throw new Error(`文件「${file.name}」超过 48 MB`);
      }
      results.push({
        name: file.name,
        ext,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
    } else {
      if (file.size > MAX_TEXT_BYTES) {
        throw new Error(`文件「${file.name}」超过 12 MB`);
      }
      results.push({ name: file.name, ext, content: await file.text() });
    }
  }
  return results;
}

export async function importLocalFilesToKnowledgeBase(options?: {
  bookId?: string;
  parentId?: string | null;
  files?: PickedLocalFile[];
  openFirst?: boolean;
}) {
  const [{ useAppStore }, { flushActiveEditor }] = await Promise.all([
    import("../store/useAppStore"),
    import("../editor/bridge"),
  ]);
  const state = useAppStore.getState();
  const bookId =
    options?.bookId ?? state.activeBookId ?? state.books[0]?.id ?? null;
  if (!bookId) {
    state.showToast("请先创建一个知识库", "error");
    state.setOverlay("create-book");
    return [];
  }
  let files = options?.files;
  if (!files) {
    try {
      files = await pickLocalFiles(true);
    } catch (error) {
      state.showToast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
      return [];
    }
  }
  if (!files.length) return [];
  await flushActiveEditor();

  const imported: Array<{ id: string; title: string }> = [];
  const failures: string[] = [];
  for (const file of files) {
    try {
      const converted = await convertLocalFileToDocument(file);
      const created = await api.createDocument({
        bookId,
        parentId: options?.parentId ?? null,
        ...converted,
        contentJson: "",
      });
      imported.push({ id: created.id, title: created.title });
    } catch (error) {
      failures.push(
        `${file.name}：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  await state.refreshBootstrap();
  if (imported.length) {
    if (options?.openFirst !== false) {
      await state.openDocument(imported[0].id);
    }
    state.showToast(
      failures.length
        ? `已导入 ${imported.length} 篇文档，${failures.length} 篇失败`
        : `已导入 ${imported.length} 篇文档`,
      failures.length ? "error" : "success",
    );
  } else if (failures.length) {
    state.showToast(`导入失败：${failures[0]}`, "error");
  }
  return imported;
}

export async function importMarkdownAsDocument(
  bookId: string,
  parentId: string | null = null,
) {
  const imported = await importLocalFilesToKnowledgeBase({
    bookId,
    parentId,
    openFirst: true,
  });
  return imported[0] ?? null;
}

export function buildDocumentFromMarkdownContent(options: {
  title?: string;
  markdown: string;
}): ConvertedLocalDocument {
  const { body, title: frontTitle } = splitFrontmatter(options.markdown);
  const contentHtml = markdownToHtml(body);
  const contentText = htmlToPlainText(contentHtml).trim();
  const heading = body.match(/^\s*#\s+(.+?)\s*$/m)?.[1];
  return {
    title:
      options.title?.trim() ||
      frontTitle ||
      heading?.replace(/[*_`~]/g, "").trim() ||
      "导入的文档",
    icon: "file-text",
    contentHtml,
    contentMarkdown: body,
    contentText,
    excerpt: makeExcerpt(contentText),
    wordCount: estimateWordCount(contentText),
  };
}
