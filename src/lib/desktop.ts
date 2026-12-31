import { open, save } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { api, isTauri } from "./api";

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  json: "application/json",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

function guessMimeFromName(name: string) {
  const extension = (name.split(".").pop() || "").toLowerCase();
  return MIME_BY_EXTENSION[extension] || "application/octet-stream";
}

export async function openExternalUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (isTauri) {
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function pickMarkdownFile(): Promise<{
  name: string;
  content: string;
} | null> {
  if (isTauri) {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
    });
    if (!path || Array.isArray(path)) return null;
    const content = await api.readTextFile(path);
    const name = path.split(/[\\/]/).pop() || "未命名.md";
    return { name, content };
  }

  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.markdown,.txt,text/markdown,text/plain";
    input.oncancel = () => resolve(null);
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve({ name: file.name, content: await file.text() });
      } catch (error) {
        reject(error);
      }
    };
    input.click();
  });
}

export async function saveTextFile(
  suggestedName: string,
  contents: string,
  mimeType = "text/markdown;charset=utf-8",
) {
  if (isTauri) {
    const extension = (suggestedName.split(".").pop() || "md").toLowerCase();
    const filterNames: Record<string, string> = {
      html: "HTML",
      htm: "HTML",
      svg: "SVG",
      md: "Markdown",
      markdown: "Markdown",
      txt: "纯文本",
    };
    const filterName = filterNames[extension] ?? "文件";
    const path = await save({
      defaultPath: suggestedName,
      filters: [{ name: filterName, extensions: [extension] }],
    });
    if (!path) return false;
    await api.writeTextFile(path, contents);
    return true;
  }

  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = suggestedName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function readImageAsDataUrl(file: File): Promise<string> {
  return readFileAsDataUrl(file);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

export async function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml";
    input.oncancel = () => resolve(null);
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function pickImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "image/png,image/jpeg,image/gif,image/webp,image/svg+xml";
    input.oncancel = () => resolve([]);
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}

export interface PickedLocalFile {
  name: string;
  path: string;
  size: number;
  mime: string;
  dataUrl: string;
}

export async function pickLocalFile(): Promise<PickedLocalFile | null> {
  if (isTauri) {
    const selected = await open({ multiple: false, directory: false });
    if (!selected || Array.isArray(selected)) return null;
    const name = selected.split(/[\\/]/).pop() || "本地文件";
    return {
      name,
      path: selected,
      size: 0,
      mime: guessMimeFromName(name),
      dataUrl: "",
    };
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.oncancel = () => resolve(null);
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      let dataUrl = "";
      if (file.size <= 8 * 1024 * 1024) {
        try {
          dataUrl = await readFileAsDataUrl(file);
        } catch {
          dataUrl = "";
        }
      }
      resolve({
        name: file.name,
        path: "",
        size: file.size,
        mime: file.type || guessMimeFromName(file.name),
        dataUrl,
      });
    };
    input.click();
  });
}

export async function openLocalFile(
  path: string,
  dataUrl: string,
  name: string,
) {
  if (isTauri && path) {
    await openPath(path);
    return;
  }
  if (!dataUrl) return;
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = name || "下载文件";
  anchor.rel = "noopener";
  anchor.click();
}
