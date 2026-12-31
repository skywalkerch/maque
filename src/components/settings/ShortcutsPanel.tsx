import { useEffect, useMemo, useState } from "react";
import { Button } from "antd";
import { CloseOutlined, ReloadOutlined } from "@ant-design/icons";
import { useAppStore } from "../../store/useAppStore";
import {
  SHORTCUT_ACTIONS,
  bindingFromEvent,
  formatBinding,
  resolveShortcuts,
  type ShortcutActionId,
} from "../../lib/shortcuts";
import { cn } from "../../lib/utils";

const GROUPS = ["AI 助手", "全局", "文件", "界面"];

const BUILTIN_SHORTCUTS: Array<[string, string]> = [
  ["加粗", "Ctrl / ⌘ + B"],
  ["斜体", "Ctrl / ⌘ + I"],
  ["下划线", "Ctrl / ⌘ + U"],
  ["删除线", "Ctrl / ⌘ + Shift + X"],
  ["撤销 / 重做", "Ctrl / ⌘ + Z / Shift + Z"],
];

const MARKDOWN_SHORTCUTS: Array<[string, string]> = [
  ["一级至三级标题", "# / ## / ### + 空格"],
  ["无序 / 有序列表", "- / 1. + 空格"],
  ["任务列表", "[ ] + 空格"],
  ["引用 / 提示块", "> + 空格"],
  ["代码块", "``` + 语言名称"],
  ["分割线", "---"],
];

export function ShortcutsPanel() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const resolved = useMemo(
    () => resolveShortcuts(settings.shortcuts),
    [settings.shortcuts],
  );

  useEffect(() => {
    if (!recordingId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") {
        setRecordingId(null);
        setHint(null);
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        void updateSetting("shortcuts", { ...resolved, [recordingId]: "" });
        setRecordingId(null);
        setHint(null);
        return;
      }
      if (["Control", "Meta", "Alt", "Shift"].includes(event.key)) return;
      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !/^F\d+$/.test(event.key)
      ) {
        setHint("请按下包含 Ctrl / Alt 的组合键，或使用 F1–F12 功能键");
        return;
      }
      const binding = bindingFromEvent(event);
      if (!binding) return;
      const conflict = SHORTCUT_ACTIONS.find(
        (action) =>
          action.id !== recordingId &&
          resolved[action.id].toLowerCase() === binding.toLowerCase(),
      );
      if (conflict) {
        setHint(`该快捷键已被「${conflict.label}」使用，请先修改或清除对方`);
        return;
      }
      void updateSetting("shortcuts", { ...resolved, [recordingId]: binding });
      setRecordingId(null);
      setHint(null);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [recordingId, resolved, updateSetting]);

  const resetAll = () => {
    setRecordingId(null);
    setHint(null);
    void updateSetting("shortcuts", {});
    showToast("已恢复默认快捷键", "success");
  };

  return (
    <div className="shortcuts-panel">
      <div className="shortcuts-panel-head">
        <div>
          <h3>快捷键</h3>
          <p>
            点击右侧按键即可重新录制；按 Esc 取消录制，按 Backspace
            清除当前绑定。
          </p>
        </div>
        <Button
          size="small"
          icon={<ReloadOutlined />}
          onClick={resetAll}
        >
          恢复默认
        </Button>
      </div>
      {hint && <div className="shortcut-recording-hint">{hint}</div>}
      {GROUPS.map((group) => (
        <div key={group} className="shortcut-group">
          <h4>{group}</h4>
          <div className="shortcut-editor-list">
            {SHORTCUT_ACTIONS.filter((action) => action.group === group).map(
              (action) => {
                const binding = resolved[action.id];
                const recording = recordingId === action.id;
                return (
                  <div
                    key={action.id}
                    className={cn(
                      "shortcut-editor-row",
                      recording && "is-recording",
                    )}
                  >
                    <div className="shortcut-editor-copy">
                      <strong>{action.label}</strong>
                      <small>{action.description}</small>
                    </div>
                    <div className="shortcut-editor-controls">
                      <button
                        type="button"
                        className={cn(
                          "shortcut-recorder",
                          recording && "active",
                        )}
                        onClick={() => {
                          if (recording) {
                            setRecordingId(null);
                            setHint(null);
                          } else {
                            setRecordingId(action.id);
                            setHint(
                              "请按下新的组合键，Esc 取消，Backspace 清除绑定",
                            );
                          }
                        }}
                        aria-label={`设置${action.label}快捷键`}
                      >
                        {recording ? (
                          "按下快捷键…"
                        ) : binding ? (
                          <kbd>{formatBinding(binding)}</kbd>
                        ) : (
                          <span className="shortcut-unset">未设置</span>
                        )}
                      </button>
                      {binding && !recording && (
                        <button
                          type="button"
                          className="shortcut-clear"
                          onClick={() =>
                            void updateSetting("shortcuts", {
                              ...resolved,
                              [action.id]: "",
                            })
                          }
                          aria-label={`清除${action.label}快捷键`}
                          title="清除快捷键"
                        >
                          <CloseOutlined />
                        </button>
                      )}
                    </div>
                  </div>
                );
              },
            )}
          </div>
        </div>
      ))}
      <h3>编辑器内置快捷键</h3>
      <div className="shortcut-list">
        {BUILTIN_SHORTCUTS.map(([label, keys]) => (
          <div key={label}>
            <span>{label}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </div>
      <h3>Markdown 输入</h3>
      <div className="shortcut-list">
        {MARKDOWN_SHORTCUTS.map(([label, keys]) => (
          <div key={label}>
            <span>{label}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </div>
    </div>
  );
}
