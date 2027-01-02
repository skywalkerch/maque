export type WikiEntryKind = "doc" | "memo" | "table";

export interface WikiEntry {
  id: string;
  kind: WikiEntryKind;
  targetId: string;
  title: string;
  bookId?: string;
  bookName?: string;
  summary: string;
  keywords: string[];
  headings: string[];
  tags: string[];
  links: string[];
  relatedIds: string[];
  category?: string;
  wordCount: number;
  contentHash: string;
  updatedAt: number;
  indexedAt: number;
  stale?: boolean;
}

export interface WikiCategory {
  name: string;
  summary: string;
  entryIds: string[];
}

export interface WikiIndexStats {
  documents: number;
  memos: number;
  tables: number;
}

export interface WikiIndex {
  version: 1;
  compiledBy: "local" | "llm";
  provider?: string;
  model?: string;
  generatedAt: number;
  lastLlmAt?: number;
  overview: string;
  categories: WikiCategory[];
  entries: WikiEntry[];
  sourceSignature: string;
  stats: WikiIndexStats;
}

export interface WikiSettings {
  autoIndex: boolean;
  intervalMinutes: number;
}
