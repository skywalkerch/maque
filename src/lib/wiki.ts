import type { DocumentSummary } from "../types";

export interface ParsedWikiInner {
  raw: string;
  target: string;
  label: string;
  title: string;
  heading: string;
}

export interface WikiImageSize {
  alt: string;
  width: number | null;
  height: number | null;
}

export function splitWikiTarget(target: string) {
  const trimmed = target.trim();
  const hashIndex = trimmed.indexOf("#");
  if (hashIndex < 0) {
    return { title: trimmed, heading: "" };
  }
  return {
    title: trimmed.slice(0, hashIndex).trim(),
    heading: trimmed.slice(hashIndex + 1).trim(),
  };
}

export function parseWikiInner(inner: string): ParsedWikiInner {
  const raw = inner.trim();
  let pipeIndex = -1;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === "\\" && (raw[index + 1] === "|" || raw[index + 1] === "#")) {
      index += 1;
      continue;
    }
    if (char === "|") {
      pipeIndex = index;
      break;
    }
  }
  const targetPart =
    pipeIndex >= 0 ? raw.slice(0, pipeIndex) : raw;
  const labelPart = pipeIndex >= 0 ? raw.slice(pipeIndex + 1) : "";
  const target = targetPart.replace(/\\([|#])/g, "$1").trim();
  const label = labelPart.replace(/\\\|/g, "|").trim();
  const { title, heading } = splitWikiTarget(target);
  return { raw, target, label, title, heading };
}

function normalizedDocumentTitle(value: string) {
  const withoutExtension = value.trim().replace(/\.md$/i, "");
  const segments = withoutExtension.replace(/\\/g, "/").split("/");
  return segments[segments.length - 1]?.trim() ?? "";
}

export function resolveWikiDocument<
  T extends Pick<DocumentSummary, "id" | "title" | "isDeleted">,
>(
  documents: T[],
  target: string,
  currentDocId?: string | null,
  currentDocTitle?: string,
  preferredId?: string | null,
): T | null {
  if (preferredId) {
    const preferred = documents.find(
      (doc) => !doc.isDeleted && doc.id === preferredId,
    );
    if (preferred) return preferred;
  }
  const trimmedTarget = target.trim();
  const { title } = splitWikiTarget(trimmedTarget);
  const lookup = title || (trimmedTarget.startsWith("#") ? currentDocTitle ?? "" : "");
  if (!lookup) {
    if (!currentDocId) return null;
    return documents.find((doc) => doc.id === currentDocId && !doc.isDeleted) ?? null;
  }
  const idMatch = documents.find(
    (doc) => !doc.isDeleted && doc.id === lookup,
  );
  if (idMatch) return idMatch;
  const active = documents.filter((doc) => !doc.isDeleted);
  const exact = active.find((doc) => doc.title.trim() === lookup);
  if (exact) return exact;
  const lowerLookup = lookup.toLowerCase();
  const insensitive = active.find(
    (doc) => doc.title.trim().toLowerCase() === lowerLookup,
  );
  if (insensitive) return insensitive;
  const normalizedLookup = normalizedDocumentTitle(lookup).toLowerCase();
  if (!normalizedLookup) return null;
  return (
    active.find(
      (doc) =>
        normalizedDocumentTitle(doc.title).toLowerCase() === normalizedLookup,
    ) ?? null
  );
}

export function isImageWikiTarget(target: string) {
  const trimmed = target.trim();
  if (!trimmed) return false;
  if (/^data:image\//i.test(trimmed)) return true;
  if (/^(?:https?:)?\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed, "https://maque.local");
      return /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(url.pathname);
    } catch {
      return /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)(?:[?#].*)?$/i.test(
        trimmed,
      );
    }
  }
  return /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)(?:[?#].*)?$/i.test(trimmed);
}

export function parseWikiImageSize(label: string): WikiImageSize {
  const trimmed = label.trim();
  const match = /^(\d{1,5})(?:x(\d{1,5}))?$/i.exec(trimmed);
  if (!match) {
    return { alt: trimmed, width: null, height: null };
  }
  const clamp = (value: string) =>
    Math.max(16, Math.min(4096, Number(value)));
  return {
    alt: "",
    width: clamp(match[1]),
    height: match[2] ? clamp(match[2]) : null,
  };
}

function normalizeHeadingText(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractHtmlSection(html: string, heading: string) {
  if (!html || !heading.trim()) return null;
  const template = document.createElement("template");
  template.innerHTML = html;
  const headings = Array.from(
    template.content.querySelectorAll("h1,h2,h3,h4,h5,h6"),
  );
  const candidates = [heading.trim()];
  const parts = heading
    .split("#")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) candidates.unshift(parts[parts.length - 1]);
  const normalizedCandidates = new Set(
    candidates.map((candidate) => normalizeHeadingText(candidate)),
  );
  const targetHeading = headings.find((element) =>
    normalizedCandidates.has(normalizeHeadingText(element.textContent ?? "")),
  );
  if (!targetHeading) return null;
  const level = Number(targetHeading.tagName.slice(1));
  const wrapper = document.createElement("div");
  wrapper.appendChild(targetHeading.cloneNode(true));
  let sibling = targetHeading.nextElementSibling;
  while (sibling) {
    if (/^H[1-6]$/.test(sibling.tagName)) {
      const siblingLevel = Number(sibling.tagName.slice(1));
      if (siblingLevel <= level) break;
    }
    wrapper.appendChild(sibling.cloneNode(true));
    sibling = sibling.nextElementSibling;
  }
  return wrapper.innerHTML;
}

export function formatWikiMarkdown(
  target: string,
  label: string,
  embed = false,
) {
  const safeTarget = target.replace(/\|/g, "\\|");
  const safeLabel = label.replace(/\|/g, "\\|");
  const inner =
    safeLabel && safeLabel !== safeTarget
      ? `${safeTarget}|${safeLabel}`
      : safeTarget;
  return `${embed ? "!" : ""}[[${inner}]]`;
}
