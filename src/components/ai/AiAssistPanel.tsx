import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  Check,
  Copy,
  CornerDownLeft,
  Lightbulb,
  LoaderCircle,
  Replace,
  Sparkles,
  X,
} from "lucide-react";
import { AI_ACTIONS, generateAiDraft, type AiActionId } from "../../lib/ai";
import { markdownToHtml } from "../../lib/markdown";
import { useAppStore } from "../../store/useAppStore";
import { cn } from "../../lib/utils";

export type AiApplyMode = "insert" | "replace" | "append";

export function AiAssistPanel({
  open,
  onClose,
  context,
  contextLabel,
  hasSelection,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  context: string;
  contextLabel: string;
  hasSelection: boolean;
  onApply: (markdown: string, mode: AiApplyMode) => void;
}) {
  const settings = useAppStore((state) => state.settings);
  const [action, setAction] = useState<AiActionId>("polish");
  const [instruction, setInstruction] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState("");
  const [source, setSource] = useState<"remote" | "local">("local");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const mountedRef = useRef(true);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    if (!open) return;
    setResult("");
    setNotice("");
    setError("");
    setCopied(false);
    setInstruction("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  const currentAction =
    AI_ACTIONS.find((item) => item.id === action) ?? AI_ACTIONS[0];
  const previewHtml = useMemo(
    () => (result ? markdownToHtml(result) : ""),
    [result],
  );
  const contextPreview = context.trim();
  const canGenerate = Boolean(contextPreview || instruction.trim());

  const handleGenerate = async () => {
    if (loading || !canGenerate) {
      if (!loading && !canGenerate) {
        setError("请先选中一段文字，或输入一句写作要求。");
      }
      return;
    }
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    setNotice("");
    setResult("");
    try {
      const output = await generateAiDraft({
        action,
        instruction: instruction.trim(),
        context: contextPreview || `写作主题：${instruction.trim()}`,
        settings: {
          aiBaseUrl: settings.aiBaseUrl,
          aiModel: settings.aiModel,
          aiApiKey: settings.aiApiKey,
        },
        signal: controller.signal,
      });
      if (!mountedRef.current || requestId !== requestRef.current) return;
      setResult(output.markdown);
      setSource(output.source);
      setNotice(output.notice ?? "");
    } catch (caught) {
      if (!mountedRef.current || requestId !== requestRef.current) return;
      if (controller.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current && requestId === requestRef.current) {
        setLoading(false);
      }
    }
  };

  const applyResult = (mode: AiApplyMode) => {
    if (!result.trim()) return;
    onApply(result, mode);
    onClose();
  };

  const copyResult = async () => {
    if (!result.trim()) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setCopied(false);
      }, 1800);
    } catch {
      setError("复制失败，请手动选择结果文本复制。");
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.aside
          className="ai-panel"
          role="dialog"
          aria-modal="false"
          aria-label="AI 帮你写"
          initial={{ opacity: 0, x: 28, scale: 0.985 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 22, scale: 0.985 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <header className="ai-panel-head">
            <div className="ai-panel-title">
              <span className="ai-panel-logo">
                <Sparkles size={17} />
              </span>
              <div>
                <strong>AI 帮你写</strong>
                <small>
                  {settings.aiModel || "gpt-4o-mini"} ·{" "}
                  {settings.aiApiKey.trim() ? "已配置自定义接口" : "本地离线模式"}
                </small>
              </div>
            </div>
            <button
              type="button"
              className="icon-button subtle"
              onClick={onClose}
              aria-label="关闭 AI 面板"
              title="关闭"
            >
              <X size={17} />
            </button>
          </header>

          <div className="ai-panel-body">
            <section className="ai-section">
              <div className="ai-section-label">
                <span>写作动作</span>
                <em>{currentAction.hint}</em>
              </div>
              <div className="ai-action-grid" role="group" aria-label="写作动作">
                {AI_ACTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={cn(
                      "ai-action-chip",
                      action === item.id && "active",
                    )}
                    onClick={() => {
                      if (item.id === action) return;
                      setAction(item.id);
                      if (result || notice || error) {
                        setResult("");
                        setNotice("");
                        setError("");
                      }
                    }}
                    title={item.hint}
                    aria-pressed={action === item.id}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="ai-section">
              <div className="ai-section-label">
                <span>{contextLabel}</span>
                {contextPreview && (
                  <em>{contextPreview.length.toLocaleString("zh-CN")} 字</em>
                )}
              </div>
              <div className="ai-context-box">
                {contextPreview ? (
                  contextPreview.slice(0, 320)
                ) : (
                  <span className="ai-context-placeholder">
                    未选中文字，将根据下方写作要求生成内容。
                  </span>
                )}
              </div>
            </section>

            <section className="ai-section">
              <label className="ai-section-label" htmlFor="ai-instruction">
                <span>补充要求（可选）</span>
                <em>{instruction.length}/300</em>
              </label>
              <textarea
                id="ai-instruction"
                ref={promptRef}
                className="ai-prompt-input"
                value={instruction}
                maxLength={300}
                rows={3}
                placeholder="例如：语气更轻松、控制在 200 字以内、补充一个实际例子…"
                onChange={(event) => {
                  setInstruction(event.target.value);
                  setError("");
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) {
                    return;
                  }
                  if (
                    event.key === "Enter" &&
                    (event.ctrlKey || event.metaKey)
                  ) {
                    event.preventDefault();
                    void handleGenerate();
                  }
                }}
              />
            </section>

            <button
              type="button"
              className="button primary ai-generate-button"
              onClick={() => void handleGenerate()}
              disabled={loading || !canGenerate}
            >
              {loading ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Sparkles size={16} />
              )}
              {loading ? "正在生成…" : `开始${currentAction.label}`}
              <kbd>
                <CornerDownLeft size={12} />
                Ctrl
              </kbd>
            </button>

            {notice && !error && (
              <div className="ai-notice">
                <Lightbulb size={14} />
                <span>{notice}</span>
              </div>
            )}
            {error && (
              <div className="ai-error">
                <AlertCircle size={14} />
                <span>{error}</span>
              </div>
            )}

            {result && (
              <section className="ai-result">
                <div className="ai-result-head">
                  <span className="ai-section-label">
                    <span>生成结果</span>
                    <em>{source === "remote" ? "AI 生成" : "离线辅助"}</em>
                  </span>
                  <button
                    type="button"
                    className="ai-copy-button"
                    onClick={() => void copyResult()}
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? "已复制" : "复制"}
                  </button>
                </div>
                <div
                  className="ai-result-preview"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
                <div className="ai-result-actions">
                  <button
                    type="button"
                    className="button primary small"
                    onClick={() => applyResult("insert")}
                  >
                    插入到光标
                  </button>
                  <button
                    type="button"
                    className="button small"
                    onClick={() => applyResult("replace")}
                    disabled={!hasSelection}
                    title={
                      hasSelection
                        ? "用生成结果替换当前选中的文字"
                        : "当前没有选中文字"
                    }
                  >
                    <Replace size={13} />
                    替换选区
                  </button>
                  <button
                    type="button"
                    className="button small"
                    onClick={() => applyResult("append")}
                  >
                    追加到文末
                  </button>
                </div>
                <p className="ai-result-foot">
                  生成结果会作为可编辑正文插入，你可以继续使用富文本工具栏或 Markdown 快捷输入修改。
                </p>
              </section>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>,
    document.body,
  );
}
