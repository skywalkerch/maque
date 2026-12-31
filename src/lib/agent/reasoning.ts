import type { AgentReasoningLevel } from "../../types";

export interface ReasoningOption {
  value: AgentReasoningLevel;
  label: string;
  description: string;
}

export const REASONING_OPTIONS: ReasoningOption[] = [
  {
    value: "off",
    label: "None",
    description: "关闭思考，直接生成答案",
  },
  {
    value: "low",
    label: "Low",
    description: "轻量思考，响应更快",
  },
  {
    value: "high",
    label: "High",
    description: "充分思考，适合大多数任务",
  },
  {
    value: "max",
    label: "Max",
    description: "最大推理强度，适合复杂任务",
  },
  {
    value: "xhigh",
    label: "Persistent",
    description: "持续深度思考，优先质量",
  },
];

const LEGACY_ALIASES: Partial<Record<string, AgentReasoningLevel>> = {
  minimal: "low",
  medium: "high",
};

export function normalizeReasoningLevel(
  raw: unknown,
  fallback: AgentReasoningLevel = "high",
): AgentReasoningLevel {
  if (typeof raw !== "string") return fallback;
  const aliased = LEGACY_ALIASES[raw] ?? raw;
  return REASONING_OPTIONS.some((option) => option.value === aliased)
    ? (aliased as AgentReasoningLevel)
    : fallback;
}

export function reasoningLabel(level: AgentReasoningLevel) {
  return (
    REASONING_OPTIONS.find((option) => option.value === level)?.label ??
    "High"
  );
}
