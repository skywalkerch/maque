import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
} from "react";
import { mergeAttributes, type Editor } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { Fragment } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { common, createLowlight } from "lowlight";
import { Select } from "antd";
import dart from "highlight.js/lib/languages/dart";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import powershell from "highlight.js/lib/languages/powershell";
import {
  Braces,
  Check,
  ChevronsDown,
  ChevronsUp,
  Copy,
  FileCode,
  Hash,
  Plus,
  TextWrap,
  X,
} from "../components/ui/icons";
import { cn, uid } from "../lib/utils";
import { registerPendingFlush } from "./bridge";
import {
  CODE_LANGUAGES,
  decodeCodeTabs,
  defaultCodeTabLabel,
  encodeCodeTabs,
  getCodeLanguageOption,
  normalizeCodeLanguage,
  normalizeCodeTabs,
  type CodeTab,
} from "./codeLanguages";

const codeLowlight = createLowlight(common);
codeLowlight.register({ dart, dockerfile, powershell });

interface CodeNodeLike {
  attrs: Record<string, unknown>;
  textContent: string;
}

function outdentDelta(line: string) {
  const match = line.match(/^( {1,2}|\t)/);
  return match ? match[0].length : 0;
}

interface CodeLine {
  start: number;
  end: number;
}

function getCodeLines(text: string) {
  const lines: CodeLine[] = [];
  let start = 0;
  while (start <= text.length) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    lines.push({ start, end });
    if (newline === -1) break;
    start = newline + 1;
  }
  return lines;
}

function findLineIndex(lines: CodeLine[], position: number) {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (position >= lines[index].start) return index;
  }
  return 0;
}

function mapCodePosition(
  position: number,
  changes: Array<{ start: number; removed: number; inserted: number }>,
) {
  let delta = 0;
  for (const change of changes) {
    if (change.inserted > 0) {
      if (position > change.start) delta += change.inserted;
      continue;
    }
    if (position <= change.start) break;
    if (position < change.start + change.removed) {
      return change.start + delta;
    }
    delta -= change.removed;
  }
  return Math.max(0, position + delta);
}

function indentCodeBlock(editor: Editor, outdent: boolean) {
  if (editor.view.composing) return false;
  const { state } = editor;
  const { selection } = state;
  const { from, to, empty } = selection;
  const $from = state.doc.resolve(from);
  if ($from.parent.type.name !== "codeBlock") return false;

  if (!outdent && empty) {
    editor.view.dispatch(state.tr.insertText("  ", from, to));
    return true;
  }

  const blockStart = $from.start();
  const blockEnd = $from.end();
  const text = state.doc.textBetween(blockStart, blockEnd, "\n");
  const localFrom = Math.max(0, Math.min(text.length, from - blockStart));
  const localTo = Math.max(localFrom, Math.min(text.length, to - blockStart));
  const lines = getCodeLines(text);
  const firstLineIndex = findLineIndex(lines, localFrom);
  const effectiveTo = localTo > localFrom ? localTo - 1 : localTo;
  const lastLineIndex = findLineIndex(lines, effectiveTo);
  const changes: Array<{
    start: number;
    end: number;
    removed: number;
    inserted: number;
  }> = [];
  const replacements: string[] = [];

  for (let index = firstLineIndex; index <= lastLineIndex; index += 1) {
    const line = lines[index];
    const source = text.slice(line.start, line.end);
    const removed = outdent ? outdentDelta(source) : 0;
    const nextLine = outdent ? source.slice(removed) : `  ${source}`;
    changes.push({
      start: line.start,
      end: line.end,
      removed,
      inserted: outdent ? 0 : 2,
    });
    replacements.push(nextLine);
  }

  const firstLine = lines[firstLineIndex];
  const lastLine = lines[lastLineIndex];
  const nextText =
    text.slice(0, firstLine.start) +
    replacements.join("\n") +
    text.slice(lastLine.end);
  if (nextText === text) return true;

  const mappedFrom = mapCodePosition(localFrom, changes);
  const mappedTo = empty ? mappedFrom : mapCodePosition(localTo, changes);
  const nextFromLocal = Math.min(nextText.length, Math.max(0, mappedFrom));
  const nextToLocal = Math.min(
    nextText.length,
    Math.max(nextFromLocal, mappedTo),
  );
  const clampOffset = (value: number) =>
    Math.min(nextText.length, Math.max(0, value));
  const transaction = state.tr.replaceWith(
    blockStart,
    blockEnd,
    nextText ? state.schema.text(nextText) : Fragment.empty,
  );
  transaction.setSelection(
    TextSelection.create(
      transaction.doc,
      blockStart + clampOffset(nextFromLocal),
      blockStart + clampOffset(nextToLocal),
    ),
  );
  editor.view.dispatch(transaction);
  return true;
}

function getRawTabs(node: CodeNodeLike) {
  return normalizeCodeTabs(node.attrs.tabs);
}

function getTabsForNode(node: CodeNodeLike): CodeTab[] {
  const rawTabs = getRawTabs(node);
  const directLanguage = String(node.attrs.language ?? "").trim();
  if (!rawTabs.length) {
    const language = normalizeCodeLanguage(directLanguage);
    return [
      {
        id: "main",
        label: defaultCodeTabLabel(language, 0),
        language,
        code: node.textContent,
      },
    ];
  }
  const activeIndex = Math.min(
    rawTabs.length - 1,
    Math.max(0, Number(node.attrs.activeTab) || 0),
  );
  const activeLanguage = directLanguage
    ? normalizeCodeLanguage(directLanguage)
    : rawTabs[activeIndex].language;
  return rawTabs.map((tab, index) =>
    index === activeIndex
      ? { ...tab, code: node.textContent, language: activeLanguage }
      : tab,
  );
}

function setClipboardFallback(value: string) {
  const input = document.createElement("textarea");
  input.value = value;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
}

function CodeBlockToolButton({
  title,
  active,
  disabled,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn("code-block-tool", active && "active")}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function CodeBlockNodeView({
  node,
  editor,
  getPos,
  updateAttributes,
}: NodeViewProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [copied, setCopied] = useState(false);
  const [focused, setFocused] = useState(false);
  const [focusExpanded, setFocusExpanded] = useState(false);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const focusFrameRef = useRef<number | null>(null);

  const tabs = useMemo(
    () => getTabsForNode(node as unknown as CodeNodeLike),
    [node],
  );
  const activeIndex = Math.min(
    tabs.length - 1,
    Math.max(0, Number(node.attrs.activeTab) || 0),
  );
  const activeTab = tabs[activeIndex];
  const language = activeTab?.language ?? "plaintext";
  const wrap = Boolean(node.attrs.wrap);
  const lineNumbers = node.attrs.lineNumbers !== false;
  const collapsed = Boolean(node.attrs.collapsed);
  const lineCount = Math.max(1, node.textContent.split("\n").length);
  const canCollapse = lineCount > 3;
  const visuallyCollapsed =
    collapsed && !focusExpanded && focused === false && canCollapse
      ? true
      : collapsed && !focusExpanded && canCollapse;
  const gutterVisible = lineNumbers && !wrap;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (focusFrameRef.current !== null) {
        window.cancelAnimationFrame(focusFrameRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!renamingId) return;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [renamingId]);

  const focusEditorAtEnd = (pos: number, codeLength: number) => {
    editor.view.focus();
    if (focusFrameRef.current !== null) {
      window.cancelAnimationFrame(focusFrameRef.current);
    }
    focusFrameRef.current = window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      const next = getPos();
      if (typeof next === "number") {
        const end = Math.min(
          editor.state.doc.content.size,
          next + 1 + codeLength,
        );
        editor.chain()
          .setTextSelection(
            TextSelection.create(editor.state.doc, Math.max(next + 1, end)),
          )
          .focus()
          .run();
      } else {
        editor.view.focus();
      }
    });
    void pos;
  };

  const replaceActiveCode = (
    attrsPatch: Record<string, unknown>,
    code: string,
  ) => {
    if (editor.view.composing) return;
    const pos = getPos();
    if (typeof pos !== "number") return;
    const current = editor.state.doc.nodeAt(pos);
    if (!current || current.type.name !== "codeBlock") return;
    const nextNode = current.type.create(
      { ...current.attrs, ...attrsPatch },
      code ? editor.schema.text(code) : null,
    );
    const transaction = editor.state.tr.replaceWith(
      pos,
      pos + current.nodeSize,
      nextNode,
    );
    const end = pos + 1 + code.length;
    transaction.setSelection(
      TextSelection.create(
        transaction.doc,
        Math.max(pos + 1, Math.min(transaction.doc.content.size - 1, end)),
      ),
    );
    editor.view.dispatch(transaction);
    focusEditorAtEnd(pos, code.length);
  };

  const switchTab = (index: number) => {
    if (editor.view.composing || index === activeIndex) return;
    const target = tabs[index];
    if (!target) return;
    replaceActiveCode(
      {
        tabs,
        activeTab: index,
        language: target.language,
        collapsed: false,
      },
      target.code,
    );
  };

  const addTab = () => {
    if (editor.view.composing) return;
    const nextLanguage =
      language === "plaintext" ? "plaintext" : language;
    const nextTab: CodeTab = {
      id: uid(),
      label: defaultCodeTabLabel(nextLanguage, tabs.length),
      language: nextLanguage,
      code: "",
    };
    const nextTabs = [...tabs, nextTab];
    replaceActiveCode(
      {
        tabs: nextTabs,
        activeTab: nextTabs.length - 1,
        language: nextLanguage,
        collapsed: false,
      },
      "",
    );
  };

  const deleteTab = (index: number) => {
    if (editor.view.composing || tabs.length <= 1) return;
    const nextTabs = tabs.filter((_, tabIndex) => tabIndex !== index);
    const nextIndex = Math.min(
      index < activeIndex ? activeIndex - 1 : activeIndex,
      nextTabs.length - 1,
    );
    const target = nextTabs[nextIndex];
    replaceActiveCode(
      {
        tabs: nextTabs,
        activeTab: nextIndex,
        language: target.language,
        collapsed: false,
      },
      target.code,
    );
  };

  const commitRename = (tabId: string, exit = true) => {
    const nextValue = renameValue.trim();
    const currentIndex = tabs.findIndex((tab) => tab.id === tabId);
    if (currentIndex < 0) {
      if (exit) setRenamingId(null);
      return;
    }
    const fallback = defaultCodeTabLabel(tabs[currentIndex].language, currentIndex);
    const nextLabel = (nextValue || fallback).slice(0, 48);
    if (nextLabel === tabs[currentIndex].label) {
      if (exit) setRenamingId(null);
      return;
    }
    const nextTabs = tabs.map((tab, index) =>
      index === currentIndex
        ? { ...tab, label: nextLabel }
        : tab,
    );
    updateAttributes({ tabs: nextTabs });
    if (exit) setRenamingId(null);
  };
  const commitRenameRef = useRef(commitRename);
  commitRenameRef.current = commitRename;

  useEffect(() => {
    if (!renamingId) return;
    const tabId = renamingId;
    return registerPendingFlush(() => {
      commitRenameRef.current(tabId, false);
    });
  }, [renamingId]);

  const changeLanguage = (value: string) => {
    const nextLanguage = normalizeCodeLanguage(value);
    const nextTabs = tabs.map((tab, index) => {
      if (index !== activeIndex) return tab;
      const oldDefault = defaultCodeTabLabel(tab.language, index);
      return {
        ...tab,
        language: nextLanguage,
        label:
          tab.label === oldDefault
            ? defaultCodeTabLabel(nextLanguage, index)
            : tab.label,
      };
    });
    updateAttributes({ language: nextLanguage, tabs: nextTabs });
  };

  const toggleWrap = () => {
    const next = !wrap;
    updateAttributes({ wrap: next });
  };

  const toggleLineNumbers = () => {
    if (wrap) return;
    updateAttributes({ lineNumbers: !lineNumbers });
  };

  const toggleCollapsed = () => {
    if (!canCollapse) return;
    const next = !collapsed;
    setFocusExpanded(false);
    updateAttributes({ collapsed: next });
    if (next) editor.commands.blur();
  };

  const copyCode = async () => {
    const code = activeTab?.code ?? node.textContent;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        setClipboardFallback(code);
      }
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1500);
    } catch {
      setClipboardFallback(code);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1500);
    }
  };

  const handleBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setFocused(false);
    setFocusExpanded(false);
  };

  return (
    <NodeViewWrapper
      className={cn(
        "code-block-node",
        wrap && "is-wrap",
        visuallyCollapsed && "is-collapsed",
        focused && "is-focused",
      )}
      data-language={language}
    >
      <div
        className="code-block-inner"
        onFocusCapture={() => {
          setFocused(true);
          if (collapsed) setFocusExpanded(true);
        }}
        onBlurCapture={handleBlur}
      >
        <div
          className="code-block-header"
          contentEditable={false}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="code-block-tab-strip" role="tablist" aria-label="代码标签页">
            {tabs.map((tab, index) => {
              const active = index === activeIndex;
              if (renamingId === tab.id) {
                return (
                  <div key={tab.id} className="code-block-tab is-active">
                    <input
                      ref={renameInputRef}
                      className="code-block-tab-rename"
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onBlur={() => commitRename(tab.id)}
                      onKeyDown={(event) => {
                        if (
                          event.nativeEvent.isComposing ||
                          event.keyCode === 229
                        ) {
                          return;
                        }
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitRename(tab.id);
                        } else if (event.key === "Escape") {
                          event.preventDefault();
                          setRenamingId(null);
                          editor.view.focus();
                        }
                      }}
                      maxLength={48}
                      spellCheck={false}
                      aria-label="标签页名称"
                    />
                  </div>
                );
              }
              return (
                <div
                  key={tab.id}
                  className={cn("code-block-tab", active && "is-active")}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className="code-block-tab-main"
                    title="点击切换，双击重命名"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => switchTab(index)}
                    onDoubleClick={() => {
                      setRenameValue(tab.label);
                      setRenamingId(tab.id);
                    }}
                  >
                    <FileCode size={13} />
                    <span>{tab.label}</span>
                  </button>
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      className="code-block-tab-close"
                      title="关闭标签页"
                      aria-label={`关闭标签页 ${tab.label}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        deleteTab(index);
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="code-block-add-tab"
              title="新建代码标签页"
              aria-label="新建代码标签页"
              onMouseDown={(event) => event.preventDefault()}
              onClick={addTab}
            >
              <Plus size={14} />
            </button>
          </div>

          <div className="code-block-controls">
            <div className="code-block-language">
              <Braces size={13} />
              <Select
                className="code-block-language-select"
                size="small"
                variant="borderless"
                value={getCodeLanguageOption(language).value}
                popupMatchSelectWidth={false}
                options={CODE_LANGUAGES.map((option) => ({
                  value: option.value,
                  label: option.label,
                }))}
                onChange={(value) => changeLanguage(value)}
                aria-label="代码语言"
              />
            </div>
            <CodeBlockToolButton
              title={wrap ? "关闭自动换行" : "自动换行"}
              active={wrap}
              onClick={toggleWrap}
            >
              <TextWrap size={14} />
            </CodeBlockToolButton>
            <CodeBlockToolButton
              title={
                wrap ? "关闭自动换行后可使用行号" : "显示或隐藏行号"
              }
              active={lineNumbers && !wrap}
              disabled={wrap}
              onClick={toggleLineNumbers}
            >
              <Hash size={14} />
            </CodeBlockToolButton>
            <CodeBlockToolButton
              title={
                !canCollapse
                  ? "至少 4 行代码才可折叠"
                  : collapsed
                    ? "展开代码"
                    : "折叠代码"
              }
              active={collapsed}
              disabled={!canCollapse}
              onClick={toggleCollapsed}
            >
              {collapsed ? <ChevronsDown size={14} /> : <ChevronsUp size={14} />}
            </CodeBlockToolButton>
            <CodeBlockToolButton
              title={copied ? "已复制" : "复制当前标签页代码"}
              onClick={() => void copyCode()}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </CodeBlockToolButton>
          </div>
        </div>

        <div className="code-block-viewport">
          <div className="code-block-body">
            {gutterVisible && (
              <div className="code-block-gutter" aria-hidden="true">
                {Array.from({ length: lineCount }, (_, index) => (
                  <span key={index}>{index + 1}</span>
                ))}
              </div>
            )}
            <pre
              className={cn(
                "code-block-pre",
                wrap && "is-wrap",
                visuallyCollapsed && "is-collapsed",
              )}
              onPointerDownCapture={() => {
                if (collapsed) setFocusExpanded(true);
              }}
            >
              <NodeViewContent<"code">
                as="code"
                className={cn(
                  "code-block-code",
                  `language-${language}`,
                )}
                style={{
                  whiteSpace: wrap ? "pre-wrap" : "pre",
                  overflowWrap: wrap ? "anywhere" : "normal",
                }}
              />
            </pre>
          </div>
          {visuallyCollapsed && (
            <button
              type="button"
              className="code-block-expand"
              contentEditable={false}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setFocusExpanded(false);
                updateAttributes({ collapsed: false });
                editor.view.focus();
              }}
            >
              <ChevronsDown size={14} />
              展开全部 {lineCount} 行
            </button>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}

function parseBooleanAttribute(
  element: HTMLElement,
  name: string,
  fallback: boolean,
) {
  const value = element.getAttribute(name);
  if (value === null) return fallback;
  return value === "true";
}

export const MultiTabCodeBlock = CodeBlockLowlight.extend({
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        props: {
          handleKeyDown: (view, event) => {
            if (event.key !== "Tab") return false;
            if (view.state.selection.$from.parent.type.name !== "codeBlock") {
              return false;
            }
            if (
              view.composing ||
              event.isComposing ||
              event.keyCode === 229
            ) {
              return true;
            }
            return indentCodeBlock(this.editor, event.shiftKey);
          },
        },
      }),
    ];
  },
  addAttributes() {
    const parentAttributes = (this.parent?.() ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    const languagePrefix =
      this.options.languageClassPrefix || "language-";
    return {
      ...parentAttributes,
      language: {
        ...(parentAttributes.language ?? {}),
        parseHTML: (element: HTMLElement) => {
          const direct = element.getAttribute("data-language");
          if (direct) return normalizeCodeLanguage(direct);
          const code = element.querySelector("pre code");
          const codeClass = code
            ? [...code.classList].find((name) =>
                name.startsWith(languagePrefix),
              )
            : undefined;
          if (codeClass) {
            return normalizeCodeLanguage(
              codeClass.slice(languagePrefix.length),
            );
          }
          const first = element.firstElementChild;
          const firstClass = first
            ? [...first.classList].find((name) =>
                name.startsWith(languagePrefix),
              )
            : undefined;
          if (firstClass) {
            return normalizeCodeLanguage(
              firstClass.slice(languagePrefix.length),
            );
          }
          return this.options.defaultLanguage ?? null;
        },
        rendered: false,
      },
      tabs: {
        default: [],
        parseHTML: (element) =>
          decodeCodeTabs(element.getAttribute("data-tabs")),
        rendered: false,
      },
      activeTab: {
        default: 0,
        parseHTML: (element) =>
          Math.max(0, Number(element.getAttribute("data-active-tab")) || 0),
        rendered: false,
      },
      collapsed: {
        default: false,
        parseHTML: (element) =>
          parseBooleanAttribute(element, "data-collapsed", false),
        rendered: false,
      },
      wrap: {
        default: false,
        parseHTML: (element) =>
          parseBooleanAttribute(element, "data-wrap", false),
        rendered: false,
      },
      lineNumbers: {
        default: true,
        parseHTML: (element) =>
          parseBooleanAttribute(element, "data-line-numbers", true),
        rendered: false,
      },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-type="code-block"]',
        preserveWhitespace: "full",
        contentElement: (element) =>
          element.querySelector("pre code") ?? element,
      },
      {
        tag: "pre",
        preserveWhitespace: "full",
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    const nodeLike = node as unknown as CodeNodeLike;
    const tabs = getTabsForNode(nodeLike);
    const rawTabs = getRawTabs(nodeLike);
    const activeIndex = Math.min(
      tabs.length - 1,
      Math.max(0, Number(node.attrs.activeTab) || 0),
    );
    const language = normalizeCodeLanguage(
      node.attrs.language || tabs[activeIndex]?.language,
    );
    const attributes = mergeAttributes(
      this.options.HTMLAttributes,
      HTMLAttributes,
      {
        "data-type": "code-block",
        "data-language": language,
        "data-active-tab": String(activeIndex),
        "data-collapsed": String(Boolean(node.attrs.collapsed)),
        "data-wrap": String(Boolean(node.attrs.wrap)),
        "data-line-numbers": String(node.attrs.lineNumbers !== false),
        ...(rawTabs.length
          ? { "data-tabs": encodeCodeTabs(tabs) }
          : {}),
      },
    );
    return [
      "div",
      attributes,
      [
        "pre",
        { class: "code-block-pre" },
        [
          "code",
          {
            class: cn(
              "code-block-code",
              language ? `${this.options.languageClassPrefix}${language}` : null,
            ),
          },
          0,
        ],
      ],
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockNodeView, {
      stopEvent: ({ event }) => {
        const target = event.target;
        if (!(target instanceof Element)) return false;
        return Boolean(target.closest(".code-block-header, .code-block-expand"));
      },
    });
  },
});

export { codeLowlight };
