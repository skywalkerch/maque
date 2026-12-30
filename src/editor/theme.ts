import { useSyncExternalStore } from "react";

export type ResolvedTheme = "light" | "dark";

export function getResolvedTheme(): ResolvedTheme {
  const attribute = document.documentElement.dataset.theme;
  if (attribute === "dark" || attribute === "light") return attribute;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeTheme, getResolvedTheme, () => "light");
}
