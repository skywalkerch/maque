import { lazy, Suspense, useRef, useState } from "react";
import { Button, Input } from "antd";
import { LoaderCircle, PencilRuler, Save } from "../ui/icons";
import { Modal } from "../ui/Modal";
import { useResolvedTheme } from "../../editor/theme";
import type { FreeboardEditorHandle } from "../../plugins/whiteboard/FreeboardCanvas";
import "../../plugins/whiteboard/whiteboard.css";

const FreeboardCanvas = lazy(
  () => import("../../plugins/whiteboard/FreeboardCanvas"),
);

function WhiteboardSkeleton() {
  return (
    <div className="whiteboard-modal-skeleton">
      <LoaderCircle size={20} className="spin" />
      正在打开自由画板…
    </div>
  );
}

export function WhiteboardModal({
  scene,
  svg,
  title,
  onSave,
  onClose,
}: {
  scene: string;
  svg: string;
  title: string;
  onSave: (result: { scene: string; svg: string; title: string }) => void;
  onClose: () => void;
}) {
  const theme = useResolvedTheme();
  const canvasRef = useRef<FreeboardEditorHandle | null>(null);
  const [titleDraft, setTitleDraft] = useState(title || "未命名画板");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const snapshot = await canvasRef.current?.getSnapshot({ includeSvg: true });
      onSave({
        scene: snapshot?.scene ?? scene,
        svg: snapshot?.svg ?? svg,
        title: titleDraft.trim() || "未命名画板",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      size="full"
      className="whiteboard-modal"
      closeOnEscape={false}
    >
      <div className="whiteboard-editor">
        <header className="drawing-canvas-bar whiteboard-editor-bar">
          <div className="drawing-title-field">
            <span className="drawing-kind-badge">
              <PencilRuler size={16} />
            </span>
            <Input
              variant="borderless"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              maxLength={160}
              placeholder="画板标题"
              className="whiteboard-editor-title"
            />
          </div>
          <div className="drawing-canvas-actions">
            <Button onClick={onClose}>取消</Button>
            <Button
              type="primary"
              icon={<Save size={14} />}
              loading={saving}
              onClick={() => void handleSave()}
            >
              保存到文档
            </Button>
          </div>
        </header>
        <div className="whiteboard-editor-canvas">
          <Suspense fallback={<WhiteboardSkeleton />}>
            <FreeboardCanvas
              ref={canvasRef}
              initialScene={scene}
              theme={theme}
            />
          </Suspense>
        </div>
      </div>
    </Modal>
  );
}
