import { uid } from "../lib/utils";

export interface CodeLanguageOption {
  value: string;
  label: string;
  extension: string;
}

export interface CodeTab {
  id: string;
  label: string;
  language: string;
  code: string;
}

export const CODE_LANGUAGES: CodeLanguageOption[] = [
  { value: "plaintext", label: "纯文本", extension: "txt" },
  { value: "typescript", label: "TypeScript", extension: "ts" },
  { value: "javascript", label: "JavaScript", extension: "js" },
  { value: "html", label: "HTML / XML", extension: "html" },
  { value: "css", label: "CSS", extension: "css" },
  { value: "scss", label: "SCSS", extension: "scss" },
  { value: "json", label: "JSON", extension: "json" },
  { value: "yaml", label: "YAML", extension: "yaml" },
  { value: "markdown", label: "Markdown", extension: "md" },
  { value: "sql", label: "SQL", extension: "sql" },
  { value: "bash", label: "Bash / Shell", extension: "sh" },
  { value: "powershell", label: "PowerShell", extension: "ps1" },
  { value: "python", label: "Python", extension: "py" },
  { value: "java", label: "Java", extension: "java" },
  { value: "kotlin", label: "Kotlin", extension: "kt" },
  { value: "c", label: "C", extension: "c" },
  { value: "cpp", label: "C++", extension: "cpp" },
  { value: "csharp", label: "C#", extension: "cs" },
  { value: "go", label: "Go", extension: "go" },
  { value: "rust", label: "Rust", extension: "rs" },
  { value: "php", label: "PHP", extension: "php" },
  { value: "ruby", label: "Ruby", extension: "rb" },
  { value: "swift", label: "Swift", extension: "swift" },
  { value: "dart", label: "Dart", extension: "dart" },
  { value: "dockerfile", label: "Dockerfile", extension: "dockerfile" },
  { value: "diff", label: "Diff", extension: "diff" },
  { value: "ini", label: "INI / TOML", extension: "ini" },
  { value: "lua", label: "Lua", extension: "lua" },
  { value: "r", label: "R", extension: "r" },
  { value: "graphql", label: "GraphQL", extension: "graphql" },
];

const LANGUAGE_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  xml: "html",
  svg: "html",
  vue: "html",
  sh: "bash",
  shell: "bash",
  ps1: "powershell",
  py: "python",
  rs: "rust",
  md: "markdown",
  yml: "yaml",
  docker: "dockerfile",
  text: "plaintext",
  txt: "plaintext",
};

export function normalizeCodeLanguage(value: unknown) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!raw) return "plaintext";
  return LANGUAGE_ALIASES[raw] ?? raw;
}

export function getCodeLanguageOption(value: unknown) {
  const normalized = normalizeCodeLanguage(value);
  return (
    CODE_LANGUAGES.find((item) => item.value === normalized) ??
    CODE_LANGUAGES[0]
  );
}

export function defaultCodeTabLabel(language: unknown, index: number) {
  const option = getCodeLanguageOption(language);
  const stem = index === 0 ? "main" : `file-${index + 1}`;
  return `${stem}.${option.extension}`;
}

export function normalizeCodeTabs(value: unknown): CodeTab[] {
  if (!Array.isArray(value)) return [];
  const tabs: CodeTab[] = [];
  value.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const raw = item as Record<string, unknown>;
    const language = normalizeCodeLanguage(raw.language);
    tabs.push({
      id:
        typeof raw.id === "string" && raw.id.trim()
          ? raw.id
          : uid(),
      label:
        typeof raw.label === "string" && raw.label.trim()
          ? raw.label.trim().slice(0, 48)
          : defaultCodeTabLabel(language, index),
      language,
      code: typeof raw.code === "string" ? raw.code : "",
    });
  });
  return tabs;
}

export function decodeCodeTabs(raw: string | null) {
  if (!raw) return [];
  try {
    return normalizeCodeTabs(JSON.parse(decodeURIComponent(raw)));
  } catch {
    return [];
  }
}

export function encodeCodeTabs(tabs: CodeTab[]) {
  return encodeURIComponent(JSON.stringify(normalizeCodeTabs(tabs)));
}
