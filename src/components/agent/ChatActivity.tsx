import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  BulbOutlined,
  CheckCircleOutlined,
  DownOutlined,
  ExclamationCircleOutlined,
  LoadingOutlined,
  ToolOutlined,
} from "@ant-design/icons";
import { TWEEN_BASE, TWEEN_FAST } from "../../lib/motion";
import { cn } from "../../lib/utils";

export interface ToolActivityItem {
  id: string;
  name: string;
  label?: string;
  status: "running" | "done" | "error";
  arguments?: unknown;
  detail?: string;
}

function CollapsibleActivity({
  icon,
  title,
  meta,
  status,
  className,
  children,
}: {
  icon: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  status?: "running" | "done" | "error";
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("agent-activity", open && "is-open", className)}>
      <button
        type="button"
        className="agent-activity-toggle"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="agent-activity-icon">{icon}</span>
        <span className="agent-activity-title">{title}</span>
        {meta && <span className="agent-activity-meta">{meta}</span>}
        <span className="agent-activity-spacer" />
        {status === "running" && (
          <LoadingOutlined spin className="agent-activity-status is-running" />
        )}
        {status === "done" && (
          <CheckCircleOutlined className="agent-activity-status is-done" />
        )}
        {status === "error" && (
          <ExclamationCircleOutlined className="agent-activity-status is-error" />
        )}
        <motion.span
          className="agent-activity-chevron"
          animate={{ rotate: open ? 180 : 0 }}
          transition={TWEEN_FAST}
        >
          <DownOutlined />
        </motion.span>
      </button>
      <motion.div
        className="agent-activity-content"
        initial={false}
        animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
        transition={TWEEN_BASE}
      >
        <div className="agent-activity-inner">{children}</div>
      </motion.div>
    </div>
  );
}

export function ThinkingBlock({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  if (!text.trim()) return null;
  return (
    <CollapsibleActivity
      className="agent-thinking-block"
      icon={<BulbOutlined />}
      title={streaming ? "思考中" : "思考过程"}
      meta={streaming ? undefined : `${text.length} 字`}
      status={streaming ? "running" : "done"}
    >
      <div className="agent-thinking-body">{text}</div>
    </CollapsibleActivity>
  );
}

export function ToolActivityBlock({ items }: { items: ToolActivityItem[] }) {
  if (!items.length) return null;
  const running = items.some((item) => item.status === "running");
  const hasError = items.some((item) => item.status === "error");
  return (
    <CollapsibleActivity
      className="agent-tool-activity"
      icon={<ToolOutlined />}
      title={running ? "正在调用工具" : "工具调用"}
      meta={`${items.length} 项`}
      status={running ? "running" : hasError ? "error" : "done"}
    >
      <div className="agent-tool-list">
        {items.map((item) => {
          let argsText = "";
          try {
            if (
              item.arguments &&
              typeof item.arguments === "object" &&
              Object.keys(item.arguments as Record<string, unknown>).length
            ) {
              argsText = JSON.stringify(item.arguments, null, 2);
            }
          } catch {
            argsText = "";
          }
          if (argsText.length > 4000) {
            argsText = `${argsText.slice(0, 4000)}\n…`;
          }
          const detailText =
            item.detail && item.detail.length > 10000
              ? `${item.detail.slice(0, 10000)}\n…`
              : item.detail;
          return (
            <div
              key={item.id}
              className={cn(
                "agent-tool-item",
                item.status === "error" && "is-error",
              )}
            >
              <div className="agent-tool-item-head">
                <span className="agent-tool-dot" />
                <strong>{item.label || item.name}</strong>
                <small>
                  {item.status === "running"
                    ? "执行中"
                    : item.status === "error"
                      ? "失败"
                      : "完成"}
                </small>
              </div>
              {argsText && (
                <pre className="agent-tool-args">
                  <code>{argsText}</code>
                </pre>
              )}
              {detailText && (
                <pre className="agent-tool-detail">
                  <code>{detailText}</code>
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </CollapsibleActivity>
  );
}
