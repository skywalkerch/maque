import { animate } from "motion/react";

interface ThemeViewTransition {
  ready: Promise<void>;
  finished: Promise<void>;
  updateCallbackDone: Promise<void>;
  skipTransition?: () => void;
}

type ThemeViewTransitionDocument = Document & {
  startViewTransition?: (
    callback: () => void | Promise<void>,
  ) => ThemeViewTransition;
};

export interface ThemeRevealTarget {
  bgMain: string;
  brand: string;
}

const REVEAL_DURATION = 0.68;
const REVEAL_DISTANCE = 150;
const REVEAL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
let revealRunning = false;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function waitForPaint() {
  return new Promise<void>((resolve) => {
    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(finish);
    });
    timer = window.setTimeout(finish, 80);
  });
}

function createRunner(applyChange: () => void | Promise<void>) {
  let pending: Promise<void> | null = null;
  return () => {
    if (!pending) {
      pending = Promise.resolve()
        .then(applyChange)
        .catch((error) => {
          pending = null;
          throw error;
        });
    }
    return pending;
  };
}

async function runFallbackReveal(
  runChange: () => Promise<void>,
  target?: ThemeRevealTarget,
) {
  if (typeof document === "undefined" || !document.body) {
    await runChange();
    return;
  }
  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:2147483000",
    "pointer-events:none",
    `background:${target?.bgMain ?? "var(--bg-main)"}`,
    target?.brand
      ? `background-image:radial-gradient(circle at 100% 0%, color-mix(in srgb, ${target.brand} 24%, transparent), transparent 58%)`
      : "",
    "clip-path:circle(0% at 100% 0%)",
  ]
    .filter(Boolean)
    .join(";");
  document.body.appendChild(overlay);
  try {
    await animate(0, REVEAL_DISTANCE, {
      duration: 0.56,
      ease: REVEAL_EASE,
      onUpdate: (value) => {
        overlay.style.clipPath = `circle(${value}% at 100% 0%)`;
      },
    });
    await runChange();
    await waitForPaint();
    await animate(overlay, { opacity: [1, 0] }, { duration: 0.24, ease: "easeOut" });
  } finally {
    overlay.remove();
  }
}

export async function runThemeReveal(
  applyChange: () => void | Promise<void>,
  target?: ThemeRevealTarget,
) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    await applyChange();
    return;
  }
  if (prefersReducedMotion() || revealRunning) {
    await applyChange();
    return;
  }
  const root = document.documentElement;
  const transitionDocument = document as ThemeViewTransitionDocument;
  if (typeof transitionDocument.startViewTransition !== "function") {
    revealRunning = true;
    try {
      await runFallbackReveal(createRunner(applyChange), target);
    } finally {
      revealRunning = false;
    }
    return;
  }

  revealRunning = true;
  const runChange = createRunner(applyChange);
  let transition: ThemeViewTransition | null = null;
  let revealControls: ReturnType<typeof animate> | null = null;
  let transitionKeeper: Animation | null = null;
  root.style.setProperty("--theme-reveal-radius", "0%");
  try {
    transition = transitionDocument.startViewTransition(async () => {
      await runChange();
      await waitForPaint();
    });
    await transition.ready;
    transitionKeeper = root.animate(
      [{ opacity: 1 }, { opacity: 1 }],
      {
        duration: REVEAL_DURATION * 1000 + 40,
        easing: "linear",
        fill: "both",
        pseudoElement: "::view-transition-new(root)",
      } as KeyframeAnimationOptions & { pseudoElement: string },
    );
    revealControls = animate(0, REVEAL_DISTANCE, {
      duration: REVEAL_DURATION,
      ease: REVEAL_EASE,
      onUpdate: (value) => {
        root.style.setProperty("--theme-reveal-radius", `${value}%`);
      },
    });
    await Promise.allSettled([
      revealControls,
      transitionKeeper.finished,
      transition.finished,
    ]);
  } catch {
    try {
      revealControls?.stop();
    } catch {
      // Animation may already be finished.
    }
    try {
      transitionKeeper?.cancel();
    } catch {
      // Transition pseudo-elements may already be removed.
    }
    try {
      transition?.skipTransition?.();
    } catch {
      // The transition may have been skipped already.
    }
    try {
      await runChange();
    } catch {
      // The triggering action reports its own error through the store.
    }
  } finally {
    root.style.removeProperty("--theme-reveal-radius");
    revealRunning = false;
  }
}
