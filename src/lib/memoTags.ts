export function extractMemoTags(content: string) {
  const cleaned = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/https?:\/\/\S+/g, " ");
  const pattern =
    /(^|[\s\u3000,.;；，。！？、:：])#([\p{L}\p{N}_/-]{1,24})/gu;
  const seen = new Set<string>();
  const tags: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned))) {
    const tag = match[2].replace(/^[-/]+|[-/]+$/g, "");
    if (!tag || seen.has(tag)) continue;
    if (/^\d+$/.test(tag)) continue;
    if (/^[0-9a-f]{3,8}$/i.test(tag) && /\d/.test(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  return tags;
}

export function extractHashtagQuery(content: string, cursor: number) {
  const before = content.slice(0, cursor);
  const match = /(?:^|\s)#([\p{L}\p{N}_/-]*)$/u.exec(before);
  if (!match) return null;
  return {
    query: match[1],
    start: cursor - match[1].length - 1,
  };
}
