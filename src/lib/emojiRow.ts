export const MAX_BLOCK_EMOJIS = 12;

export function parseBlockEmojis(value: unknown): string[] {
  let source: unknown = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      source = JSON.parse(trimmed);
    } catch {
      source = [trimmed];
    }
  }
  if (!Array.isArray(source)) return [];
  const emojis: string[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    const emoji = String(item ?? "").trim().slice(0, 24);
    if (!emoji || seen.has(emoji)) continue;
    seen.add(emoji);
    emojis.push(emoji);
    if (emojis.length >= MAX_BLOCK_EMOJIS) break;
  }
  return emojis;
}

export function addBlockEmoji(current: string[], emoji: string) {
  const normalized = String(emoji ?? "").trim().slice(0, 24);
  const list = parseBlockEmojis(current);
  if (!normalized) {
    return { emojis: list, changed: false, limited: false, duplicate: false };
  }
  if (list.includes(normalized)) {
    return {
      emojis: list,
      changed: false,
      limited: false,
      duplicate: true,
    };
  }
  if (list.length >= MAX_BLOCK_EMOJIS) {
    return { emojis: list, changed: false, limited: true, duplicate: false };
  }
  return {
    emojis: [...list, normalized],
    changed: true,
    limited: false,
    duplicate: false,
  };
}
