import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Columns3,
  Combine,
  Rows3,
  Split,
  TableProperties,
  Trash2,
} from "lucide-react";

function TableAction({
  title,
  disabled,
  danger,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={danger ? "danger" : undefined}
      disabled={disabled}
      aria-label={title}
      data-tooltip={title}
      data-tooltip-placement="top"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function TableContextToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      inTable: current.isActive("table"),
      from: current.state.selection.from,
      to: current.state.selection.to,
      canMerge: current.can().mergeCells(),
      canSplit: current.can().splitCell(),
      canDeleteRow: current.can().deleteRow(),
      canDeleteColumn: current.can().deleteColumn(),
    }),
  });
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [composing, setComposing] = useState(false);
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    visible: false,
  });

  const updatePosition = useCallback(() => {
    if (!state.inTable || composing || editor.view.composing) return;
    let table: HTMLTableElement | null = null;
    try {
      const domPosition = editor.view.domAtPos(state.from);
      const node =
        domPosition.node instanceof Element
          ? domPosition.node
          : domPosition.node.parentElement;
      table = node?.closest("table") ?? null;
    } catch {
      table = null;
    }
    if (!table) {
      setPosition((current) =>
        current.visible ? { ...current, visible: false } : current,
      );
      return;
    }
    const tableRect = table.getBoundingClientRect();
    const toolbarRect = toolbarRef.current?.getBoundingClientRect();
    const toolbarWidth = toolbarRect?.width || 344;
    const toolbarHeight = toolbarRect?.height || 38;
    const margin = 8;
    const gap = 8;
    const left = Math.min(
      Math.max(margin, tableRect.left + tableRect.width / 2 - toolbarWidth / 2),
      Math.max(margin, window.innerWidth - toolbarWidth - margin),
    );
    const top = Math.max(margin, tableRect.top - toolbarHeight - gap);
    const inViewport =
      tableRect.bottom > margin && tableRect.top < window.innerHeight - margin;
    setPosition((current) => {
      if (
        current.left === left &&
        current.top === top &&
        current.visible === inViewport
      ) {
        return current;
      }
      return { left, top, visible: inViewport };
    });
  }, [composing, editor, state.from, state.inTable]);

  useEffect(() => {
    const dom = editor.view.dom;
    const handleStart = () => setComposing(true);
    const handleEnd = () => setComposing(false);
    dom.addEventListener("compositionstart", handleStart, true);
    dom.addEventListener("compositionend", handleEnd, true);
    return () => {
      dom.removeEventListener("compositionstart", handleStart, true);
      dom.removeEventListener("compositionend", handleEnd, true);
    };
  }, [editor]);

  useLayoutEffect(() => {
    if (!state.inTable) return;
    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(frame);
  }, [state.from, state.inTable, state.to, updatePosition]);

  useEffect(() => {
    if (!state.inTable) return;
    editor.on("transaction", updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    const observer = new ResizeObserver(updatePosition);
    observer.observe(editor.view.dom);
    return () => {
      editor.off("transaction", updatePosition);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      observer.disconnect();
    };
  }, [editor, state.inTable, updatePosition]);

  if (!state.inTable || composing || editor.view.composing) return null;

  return createPortal(
    <div
      ref={toolbarRef}
      className="table-context-toolbar"
      role="toolbar"
      aria-label="表格操作"
      style={{
        left: position.left,
        top: position.top,
        visibility: position.visible ? "visible" : "hidden",
      }}
    >
      <span className="table-context-label">
        <TableProperties size={14} />
        表格
      </span>
      <span className="table-context-divider" />
      <TableAction
        title="上方插入行"
        onClick={() => editor.chain().focus().addRowBefore().run()}
      >
        <ArrowUpToLine size={15} />
      </TableAction>
      <TableAction
        title="下方插入行"
        onClick={() => editor.chain().focus().addRowAfter().run()}
      >
        <ArrowDownToLine size={15} />
      </TableAction>
      <TableAction
        title="删除当前行"
        danger
        disabled={!state.canDeleteRow}
        onClick={() => editor.chain().focus().deleteRow().run()}
      >
        <Rows3 size={15} />
      </TableAction>
      <span className="table-context-divider" />
      <TableAction
        title="左侧插入列"
        onClick={() => editor.chain().focus().addColumnBefore().run()}
      >
        <BetweenVerticalStart size={15} />
      </TableAction>
      <TableAction
        title="右侧插入列"
        onClick={() => editor.chain().focus().addColumnAfter().run()}
      >
        <BetweenVerticalEnd size={15} />
      </TableAction>
      <TableAction
        title="删除当前列"
        danger
        disabled={!state.canDeleteColumn}
        onClick={() => editor.chain().focus().deleteColumn().run()}
      >
        <Columns3 size={15} />
      </TableAction>
      <span className="table-context-divider" />
      <TableAction
        title="合并所选单元格"
        disabled={!state.canMerge}
        onClick={() => editor.chain().focus().mergeCells().run()}
      >
        <Combine size={15} />
      </TableAction>
      <TableAction
        title="拆分当前单元格"
        disabled={!state.canSplit}
        onClick={() => editor.chain().focus().splitCell().run()}
      >
        <Split size={15} />
      </TableAction>
      <TableAction
        title="切换表头行"
        onClick={() => editor.chain().focus().toggleHeaderRow().run()}
      >
        <TableProperties size={15} />
      </TableAction>
      <span className="table-context-divider" />
      <TableAction
        title="删除表格"
        danger
        onClick={() => editor.chain().focus().deleteTable().run()}
      >
        <Trash2 size={15} />
      </TableAction>
    </div>,
    document.body,
  );
}
