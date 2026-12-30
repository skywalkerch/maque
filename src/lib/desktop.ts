import { open, save } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, isTauri } from "./api";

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
