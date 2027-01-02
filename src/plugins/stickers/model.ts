import { uid } from "../../lib/utils";

export type StickerColorId =
  | "sun"
  | "rose"
  | "sky"
  | "mint"
  | "lilac"
  | "paper"
  | "coral"
  | "sage"
  | "cocoa";

export type StickerPatternId =
  | "classic"
  | "dotted"
  | "striped"
  | "checker"
  | "notebook"
  | "grid"
  | "tape"
  | "confetti"
  | "stars"
  | "hearts"
  | "stitched"
  | "waves";

export const MAX_STICKER_EMOJIS = 8;

export interface StickerItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  emojis: string[];
  color: StickerColorId;
  pattern: StickerPatternId;
}

export interface StickerBoardData {
  version: 1;
  stickers: StickerItem[];
}

export const STICKER_COLORS: Array<{
  id: StickerColorId;
  label: string;
  swatch: string;
}> = [
  { id: "sun", label: "暖阳黄", swatch: "#fff1a8" },
  { id: "rose", label: "樱花粉", swatch: "#ffd9e3" },
  { id: "sky", label: "晴空蓝", swatch: "#d8ebff" },
  { id: "mint", label: "薄荷绿", swatch: "#d5f5e4" },
  { id: "lilac", label: "丁香紫", swatch: "#e8ddff" },
  { id: "paper", label: "纸感白", swatch: "#fbfaf6" },
  { id: "coral", label: "珊瑚橘", swatch: "#ffd8c4" },
  { id: "sage", label: "鼠尾草", swatch: "#dbe8c9" },
  { id: "cocoa", label: "可可奶", swatch: "#edd8c4" },
];

export const STICKER_PATTERNS: Array<{
  id: StickerPatternId;
  label: string;
  description: string;
}> = [
  { id: "classic", label: "素色", description: "干净柔和的空白便签" },
  { id: "dotted", label: "波点", description: "均匀排列的小圆点" },
  { id: "striped", label: "斜纹", description: "轻盈的斜向纸纹" },
  { id: "checker", label: "格纹", description: "复古棋盘格纹理" },
  { id: "notebook", label: "横线本", description: "带页边线的笔记本纸" },
  { id: "grid", label: "方格纸", description: "细线方格手账纸" },
  { id: "tape", label: "胶带角", description: "右上角带和纸胶带" },
  { id: "confetti", label: "彩屑", description: "散落的多彩纸屑装饰" },
  { id: "stars", label: "星辰", description: "散落的白色与暖金星芒" },
  { id: "hearts", label: "爱心", description: "柔和排列的小爱心花纹" },
  { id: "stitched", label: "缝线", description: "一圈手缝虚线描边" },
  { id: "waves", label: "波浪", description: "轻盈的波浪线条纹理" },
];

const COLOR_IDS = new Set<StickerColorId>(
  STICKER_COLORS.map((item) => item.id),
);
const PATTERN_IDS = new Set<StickerPatternId>(
  STICKER_PATTERNS.map((item) => item.id),
);

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeColor(value: unknown): StickerColorId {
  return typeof value === "string" && COLOR_IDS.has(value as StickerColorId)
    ? (value as StickerColorId)
    : "sun";
}

function normalizePattern(value: unknown): StickerPatternId {
  return typeof value === "string" &&
    PATTERN_IDS.has(value as StickerPatternId)
    ? (value as StickerPatternId)
    : "classic";
}

export function normalizeStickerEmojis(value: unknown): string[] {
  const source = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? [value]
      : [];
  const emojis: string[] = [];
  const seen = new Set<string>();
  for (const raw of source) {
    const emoji = String(raw ?? "")
      .trim()
      .slice(0, 24);
    if (!emoji || seen.has(emoji)) continue;
    seen.add(emoji);
    emojis.push(emoji);
    if (emojis.length >= MAX_STICKER_EMOJIS) break;
  }
  return emojis;
}

export function toggleStickerEmoji(
  current: string[],
  emoji: string,
): { emojis: string[]; changed: boolean; limited: boolean } {
  const normalized = String(emoji ?? "")
    .trim()
    .slice(0, 24);
  const list = normalizeStickerEmojis(current);
  if (!normalized) {
    return { emojis: list, changed: false, limited: false };
  }
  if (list.includes(normalized)) {
    return {
      emojis: list.filter((item) => item !== normalized),
      changed: true,
      limited: false,
    };
  }
  if (list.length >= MAX_STICKER_EMOJIS) {
    return { emojis: list, changed: false, limited: true };
  }
  return {
    emojis: [...list, normalized],
    changed: true,
    limited: false,
  };
}

function normalizeSticker(raw: unknown): StickerItem | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Partial<StickerItem> & { emoji?: unknown };
  const emojis = Array.isArray(record.emojis)
    ? normalizeStickerEmojis(record.emojis)
    : normalizeStickerEmojis(record.emoji);
  return {
    id: String(record.id ?? "").trim() || uid(),
    x: clamp(Number(record.x) || 0.5, 0.06, 0.94),
    y: clamp(Number(record.y) || 0.5, 0.08, 0.92),
    width: clamp(Number(record.width) || 168, 104, 320),
    height: clamp(Number(record.height) || 116, 76, 240),
    text: String(record.text ?? "").slice(0, 300),
    emojis,
    color: normalizeColor(record.color),
    pattern: normalizePattern(record.pattern),
  };
}

export function normalizeStickerBoardData(value: unknown): StickerBoardData {
  let raw: unknown = value;
  if (typeof value === "string") {
    if (!value.trim()) return { version: 1, stickers: [] };
    try {
      raw = JSON.parse(value);
    } catch {
      raw = null;
    }
  }
  if (Array.isArray(raw)) {
    return {
      version: 1,
      stickers: raw
        .map(normalizeSticker)
        .filter((item): item is StickerItem => Boolean(item)),
    };
  }
  if (!raw || typeof raw !== "object") {
    return { version: 1, stickers: [] };
  }
  const source = (raw as { stickers?: unknown }).stickers;
  const stickers = Array.isArray(source)
    ? source
        .map(normalizeSticker)
        .filter((item): item is StickerItem => Boolean(item))
    : [];
  return { version: 1, stickers };
}

export function encodeStickerBoard(data: StickerBoardData): string {
  return JSON.stringify(normalizeStickerBoardData(data));
}

export function decodeStickerBoard(raw: unknown): StickerBoardData {
  return normalizeStickerBoardData(raw);
}

export function createStickerItem(
  index: number,
  overrides: Partial<StickerItem> = {},
): StickerItem {
  const column = index % 3;
  const row = Math.floor(index / 3) % 2;
  const base: StickerItem = {
    id: uid(),
    x: 0.3 + column * 0.2,
    y: 0.34 + row * 0.26,
    width: 168,
    height: 116,
    text: "",
    emojis: ["✨"],
    color: STICKER_COLORS[index % STICKER_COLORS.length].id,
    pattern: "classic",
  };
  const merged = { ...base, ...overrides };
  return {
    ...merged,
    emojis: normalizeStickerEmojis(overrides.emojis ?? base.emojis),
  };
}

export function createStickerBoardData(
  initial?: Array<{
    text?: string;
    emoji?: string;
    emojis?: string[];
    color?: StickerColorId;
    pattern?: StickerPatternId;
  }>,
): StickerBoardData {
  const stickers = (initial ?? []).map((item, index) => {
    const hasEmojiConfig =
      Array.isArray(item.emojis) || typeof item.emoji === "string";
    const emojis = Array.isArray(item.emojis)
      ? item.emojis
      : item.emoji
        ? [item.emoji]
        : ["✨"];
    return createStickerItem(index, {
      text: item.text ?? "",
      emojis: hasEmojiConfig ? emojis : ["✨"],
      color: item.color ?? STICKER_COLORS[index % STICKER_COLORS.length].id,
      pattern:
        item.pattern ??
        STICKER_PATTERNS[index % STICKER_PATTERNS.length].id,
    });
  });
  return { version: 1, stickers };
}
