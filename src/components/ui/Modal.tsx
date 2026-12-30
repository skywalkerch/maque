import type { ReactNode } from "react";
import { Modal as AntModal } from "antd";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "medium",
  className,
  headerRight,
  closeOnEscape = true,
  maskBlur = false,
  onOpened,
}: {
  title?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "small" | "medium" | "large" | "wide" | "full";
  className?: string;
  headerRight?: ReactNode;
  closeOnEscape?: boolean;
  maskBlur?: boolean;
  onOpened?: () => void;
}) {
  const widths = {
    small: 440,
    medium: 600,
    large: 880,
    wide: 1100,
    full: "calc(100vw - 36px)",
  } as const;

  return (
    <AntModal
      open
      onCancel={onClose}
      footer={null}
      title={null}
      closable={false}
      centered
      width={widths[size]}
      destroyOnHidden
      keyboard={closeOnEscape}
      afterOpenChange={(open) => {
        if (open) onOpened?.();
      }}
      mask={{ blur: maskBlur, closable: true }}
      transitionName={size === "full" ? "maque-modal-full" : "maque-modal"}
      maskTransitionName="maque-mask"
      rootClassName={cn(
        "maque-modal-root",
        size === "full" && "maque-modal-root-full",
      )}
      className="maque-ant-modal"
      classNames={{
        container: cn("modal-panel", `modal-${size}`, className),
        body: "modal-ant-body",
      }}
      styles={{
        container: {
          padding: 0,
          display: "flex",
          flexDirection: "column",
        },
        body: { padding: 0 },
      }}
    >
      <div className="modal-layout">
        {(title || headerRight) && (
          <header className="modal-header">
            <div className="modal-heading">
              {title && <h2>{title}</h2>}
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="modal-header-actions">
              {headerRight}
              <button
                type="button"
                className="icon-button"
                onClick={onClose}
                aria-label="关闭"
                title="关闭"
              >
                <X size={18} />
              </button>
            </div>
          </header>
        )}
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </AntModal>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "确定",
  cancelLabel = "取消",
  tone = "default",
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      size="small"
      footer={
        <>
          <button type="button" className="button" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cn("button", tone === "danger" ? "danger" : "primary")}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-message">{message}</p>
    </Modal>
  );
}
