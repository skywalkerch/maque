import { api } from "../api";
import type { AgentSkill } from "../../types";

export async function loadAgentSkills(): Promise<AgentSkill[]> {
  try {
    return await api.scanAgentSkills();
  } catch {
    return [];
  }
}

export function findSkill(skills: AgentSkill[], query: string) {
  const keyword = query.trim().toLowerCase();
  if (!keyword) return skills[0] ?? null;
  return (
    skills.find(
      (skill) =>
        skill.name.toLowerCase() === keyword ||
        skill.id.toLowerCase() === keyword ||
        skill.path.toLowerCase() === keyword,
    ) ??
    skills.find(
      (skill) =>
        skill.name.toLowerCase().includes(keyword) ||
        skill.description.toLowerCase().includes(keyword),
    ) ??
    null
  );
}
