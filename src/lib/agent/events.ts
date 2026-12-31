export const AGENT_CHAT_OPEN_EVENT = "maque:open-agent-chat";
export const AGENT_CHAT_TOGGLE_EVENT = "maque:toggle-agent-chat";
export const AGENT_SETTINGS_OPEN_EVENT = "maque:open-agent-settings";

export function openAgentChat(prefill?: string) {
  window.dispatchEvent(
    new CustomEvent(AGENT_CHAT_OPEN_EVENT, {
      detail: { prefill: prefill ?? "" },
    }),
  );
}

export function toggleAgentChat() {
  window.dispatchEvent(new CustomEvent(AGENT_CHAT_TOGGLE_EVENT));
}

export function openAgentSettings(tab?: string) {
  window.dispatchEvent(
    new CustomEvent(AGENT_SETTINGS_OPEN_EVENT, {
      detail: { tab },
    }),
  );
}
