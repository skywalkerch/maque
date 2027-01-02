import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import EmojiPickerReact, {
  EmojiStyle,
  type EmojiClickData,
} from "emoji-picker-react";
import zhEmojiData from "emoji-picker-react/data/emojis-zh";
import { AnimatePresence, motion } from "motion/react";
import { TWEEN_EXIT, TWEEN_FAST } from "../../lib/motion";
import type { Editor } from "@tiptap/react";
import { getCaretCoords } from "../../editor/caret";

const PANEL_WIDTH = 360;
const PANEL_HEIGHT = 390;

function useResolvedTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    const target = document.documentElement;
    const sync = () =>
      setTheme(target.dataset.theme === "dark" ? "dark" : "light");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(target, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return theme;
}

export function EmojiPicker({
  editor,
  open,
  onClose,
  onSelect,
  anchor,
}: {
  editor: Editor;
  open: boolean;
  onClose: (refocusEditor?: boolean) => void;
  onSelect?: (emoji: string) => void;
  anchor?: { left: number; top: number; bottom: number };
}) {
  const [position, setPosition] = useState({
    left: 24,
    top: 96,
    placement: "bottom" as "bottom" | "top",
  });
  const panelRef = useRef<HTMLElement | null>(null);
  const resolvedTheme = useResolvedTheme();

  const reposition = () => {
    if (!open) return;
    const panel = panelRef.current;
    const panelWidth = panel?.offsetWidth || PANEL_WIDTH;
    const panelHeight = panel?.offsetHeight || PANEL_HEIGHT;
    const margin = 12;
    const gap = 8;
    let caret = anchor ?? {
      left: Math.max(margin, (window.innerWidth - panelWidth) / 2),
      top: 96,
      bottom: 124,
    };
    if (!anchor) {
      try {
        const coords = getCaretCoords(editor);
        caret = { left: coords.left, top: coords.top, bottom: coords.bottom };
      } catch {
        // Keep the fallback position when the caret rect is unavailable.
      }
    }
    const maxLeft = Math.max(margin, window.innerWidth - panelWidth - margin);
    const left = Math.min(Math.max(margin, caret.left), maxLeft);
    const below = caret.bottom + gap;
    const above = caret.top - panelHeight - gap;
    let top = below;
    let placement: "bottom" | "top" = "bottom";
    if (below + panelHeight > window.innerHeight - margin) {
      if (above >= margin) {
        top = above;
        placement = "top";
      } else {
        top = Math.max(margin, window.innerHeight - panelHeight - margin);
      }
    }
    setPosition({ left, top, placement });
  };

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
    const frame = window.requestAnimationFrame(reposition);
    return () => window.cancelAnimationFrame(frame);
  }, [anchor?.bottom, anchor?.left, anchor?.top, open]);

  useEffect(() => {
    if (!open) return;
    const handleResize = () => reposition();
    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      onClose(false);
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("pointerdown", handleOutsidePointer, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointerdown", handleOutsidePointer, true);
    };
  }, [onClose, open]);

  const insert = (emoji: string) => {
    if (onSelect) {
      onSelect(emoji);
      onClose(false);
      return;
    }
    onClose(false);
    editor.chain().focus().insertContent(emoji).run();
  };

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    insert(emojiData.emoji);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.section
          ref={panelRef}
          className="emoji-picker"
          role="dialog"
          aria-modal="false"
          aria-label="选择表情"
          style={{
            left: position.left,
            top: position.top,
            transformOrigin:
              position.placement === "bottom" ? "top left" : "bottom left",
          }}
          initial={{
            opacity: 0,
            scale: 0.96,
            y: position.placement === "bottom" ? -6 : 6,
          }}
          animate={{ opacity: 1, scale: 1, y: 0, transition: TWEEN_FAST }}
          exit={{ opacity: 0, scale: 0.97, y: -4, transition: TWEEN_EXIT }}
          onKeyDownCapture={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              onClose(true);
            }
          }}
        >
          <EmojiPickerReact
            className="maque-emoji-picker"
            emojiData={zhEmojiData}
            colorScheme={resolvedTheme}
            emojiStyle={EmojiStyle.NATIVE}
            width="100%"
            height={PANEL_HEIGHT}
            previewConfig={{ showPreview: false }}
            autoFocusSearch
            lazyLoadEmojis={false}
            labels={{
              searchPlaceholder: "搜索表情，例如：开心、点赞",
              searchLabel: "搜索表情",
              categoryNavigation: "表情分类",
            }}
            onEmojiClick={handleEmojiClick}
          />
        </motion.section>
      )}
    </AnimatePresence>,
    document.body,
  );
}
