import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ColorPicker, Input, Select, Slider, Switch } from "antd";
import {
  APPEARANCE_FONT_LIMITS,
  CODE_FONT_FAMILIES,
  FONT_FAMILIES,
} from "../../theme/appearance";
import {
  BRAND_MARK_OPTIONS,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  ICON_STYLE_OPTIONS,
  createCustomTheme,
  customThemeToPalette,
  getDefaultThemePreset,
  getThemeContrastChecks,
  getThemePresets,
  getThemePaletteById,
  normalizeHexColor,
  normalizeThemeColors,
  parseThemeImport,
  presetToPalette,
  resolveThemePalette,
  serializeThemeExport,
} from "../../theme/presets";
import { runThemeReveal, type ThemeRevealTarget } from "../../theme/reveal";
import type {
  BrandMarkId,
  CustomTheme,
  IconStyleId,
  ResolvedThemePalette,
  ThemeBase,
  ThemeColors,
  ThemePreset,
} from "../../theme/types";
import type {
  CodeFontFamilyId,
  FontFamilyId,
  ThemeMode,
} from "../../types";
import { cn, resolveTheme } from "../../lib/utils";
import { useAppStore } from "../../store/useAppStore";
import { AppIcon } from "../ui/Icon";
import { ThemeEmblem } from "../ui/ThemeEmblem";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Sun,
  Trash,
  Upload,
} from "../ui/icons";
import { ConfirmDialog } from "../ui/Modal";

const MODE_OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: "light",
    label: "浅色",
    description: "始终使用浅色外观",
    icon: Sun,
  },
  {
    value: "dark",
    label: "深色",
    description: "始终使用深色外观",
    icon: Moon,
  },
  {
    value: "system",
    label: "跟随系统",
    description: "随系统明暗自动切换",
    icon: Monitor,
  },
];

const THEME_COLOR_GROUPS: Array<{
  title: string;
  description: string;
  items: Array<{ key: keyof ThemeColors; label: string; hint?: string }>;
}> = [
  {
    title: "品牌与强调色",
    description: "按钮、链接、选中态与品牌标识",
    items: [
      { key: "brand", label: "主色", hint: "按钮、链接、焦点与选中态" },
      { key: "brandContrast", label: "主色前景", hint: "主色按钮上的文字和图标" },
    ],
  },
  {
    title: "页面与背景",
    description: "决定整体明暗基调与层级",
    items: [
      { key: "bgMain", label: "主背景", hint: "文档、编辑区和窗口主背景" },
      { key: "bgSidebar", label: "侧栏背景", hint: "导航与知识库侧栏" },
      { key: "bgSubtle", label: "次级背景", hint: "聊天区、分组与轻量底色" },
      { key: "bgMuted", label: "弱化背景", hint: "标签、轨道与控件底色" },
      { key: "bgHover", label: "悬停背景", hint: "列表悬停与按压态" },
      { key: "bgElevated", label: "浮层背景", hint: "弹窗、菜单、卡片与输入浮层" },
      { key: "bgInput", label: "输入框背景", hint: "输入框与编辑器内控件" },
    ],
  },
  {
    title: "文字与边框",
    description: "正文层级、辅助信息与分割线",
    items: [
      { key: "textPrimary", label: "主文字", hint: "标题与正文主色" },
      { key: "textSecondary", label: "正文文字", hint: "说明、菜单与次级正文" },
      { key: "textTertiary", label: "辅助文字", hint: "占位、计数与弱提示" },
      { key: "border", label: "常规边框", hint: "卡片、输入框与分割线" },
      { key: "borderSubtle", label: "浅边框", hint: "轻量分隔与内描边" },
      { key: "borderStrong", label: "强边框", hint: "悬停与强调边界" },
    ],
  },
  {
    title: "状态色",
    description: "提示、警告、错误与成功反馈",
    items: [
      { key: "danger", label: "危险 / 错误" },
      { key: "warning", label: "警告" },
      { key: "success", label: "成功" },
      { key: "info", label: "信息" },
    ],
  },
  {
    title: "代码与语法高亮",
    description: "代码块背景、行内代码与常用语法色",
    items: [
      { key: "codeBg", label: "代码块背景" },
      { key: "codeInline", label: "行内代码文字" },
      { key: "syntaxComment", label: "注释" },
      { key: "syntaxKeyword", label: "关键字" },
      { key: "syntaxString", label: "字符串" },
      { key: "syntaxTitle", label: "标题 / 函数" },
      { key: "syntaxNumber", label: "数字 / 变量" },
      { key: "syntaxBuiltIn", label: "内置类型 / 标签" },
    ],
  },
  {
    title: "画板与脑图",
    description: "画布底色与点阵参考色",
    items: [
      { key: "boardBg", label: "画布背景" },
      { key: "boardDot", label: "画布点阵" },
    ],
  },
];

function previewStyleFromPalette(palette: ResolvedThemePalette): CSSProperties {
  return {
    "--theme-preview-bg": palette.tokens.bgMain,
    "--theme-preview-sidebar": palette.tokens.bgSidebar,
    "--theme-preview-subtle": palette.tokens.bgSubtle,
    "--theme-preview-elevated": palette.tokens.bgElevated,
    "--theme-preview-muted": palette.tokens.bgMuted,
    "--theme-preview-hover": palette.tokens.bgHover,
    "--theme-preview-brand": palette.tokens.brand,
    "--theme-preview-brand-soft": palette.tokens.brandSoft,
    "--theme-preview-brand-contrast": palette.tokens.brandContrast,
    "--theme-preview-text": palette.tokens.textPrimary,
    "--theme-preview-secondary": palette.tokens.textSecondary,
    "--theme-preview-tertiary": palette.tokens.textTertiary,
    "--theme-preview-border": palette.tokens.border,
    "--theme-preview-code": palette.tokens.codeBg,
    "--icon-accent": palette.tokens.brand,
  } as CSSProperties;
}

function PreviewStyleScope({
  palette,
  children,
  className,
}: {
  palette: ResolvedThemePalette;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={className}
      data-icon-style={palette.iconStyle}
      style={previewStyleFromPalette(palette)}
    >
      {children}
    </div>
  );
}

function ThemeSwatch({ palette }: { palette: ResolvedThemePalette }) {
  return (
    <PreviewStyleScope
      palette={palette}
      className="appearance-theme-swatch"
    >
      <span className="appearance-swatch-sidebar">
        <ThemeEmblem
          palette={palette}
          mark={palette.brandMark}
          iconStyle={palette.iconStyle}
          className="appearance-swatch-mark"
        />
        <i />
        <i />
      </span>
      <span className="appearance-swatch-content">
        <b />
        <span className="appearance-swatch-line" />
        <span className="appearance-swatch-line is-short" />
        <span className="appearance-swatch-accent" />
      </span>
    </PreviewStyleScope>
  );
}

function ThemePreviewWindow({ palette }: { palette: ResolvedThemePalette }) {
  return (
    <PreviewStyleScope
      palette={palette}
      className="appearance-preview-window"
    >
      <aside className="appearance-preview-sidebar">
        <div className="appearance-preview-brand">
          <ThemeEmblem
            palette={palette}
            mark={palette.brandMark}
            iconStyle={palette.iconStyle}
            className="appearance-preview-mark"
          />
          <strong>麻雀文档</strong>
        </div>
        <div className="appearance-preview-nav is-active">
          <span />
          <i />
        </div>
        <div className="appearance-preview-nav">
          <span />
          <i />
        </div>
        <div className="appearance-preview-nav">
          <span />
          <i />
        </div>
      </aside>
      <main className="appearance-preview-main">
        <header className="appearance-preview-topbar">
          <div>
            <span />
            <span />
          </div>
          <b />
        </header>
        <div className="appearance-preview-document">
          <div className="appearance-preview-kicker">外观实时预览</div>
          <h4>把注意力留给内容</h4>
          <p>
            清晰的文字层级、克制的强调色与柔和的层级关系，让长时间阅读和写作更安稳。
          </p>
          <div className="appearance-preview-actions">
            <span className="appearance-preview-primary">主要操作</span>
            <span className="appearance-preview-secondary">次要操作</span>
          </div>
          <div className="appearance-preview-code">
            <span>const theme = "maque";</span>
            <span>render(theme);</span>
          </div>
          <div className="appearance-preview-cards">
            <div>
              <span className="appearance-preview-icon">
                <AppIcon name="folder" size={12} />
              </span>
              <strong>侧栏与卡片</strong>
              <small>层级清楚，留白从容</small>
            </div>
            <div>
              <span className="appearance-preview-icon is-secondary">
                <AppIcon name="sparkles" size={12} />
              </span>
              <strong>状态与反馈</strong>
              <small>颜色统一，语义明确</small>
            </div>
          </div>
        </div>
      </main>
    </PreviewStyleScope>
  );
}

function ColorField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [text, setText] = useState(value);

  useEffect(() => {
    setText(value);
  }, [value]);

  const validDraft = normalizeHexColor(text) !== null;

  const commit = (raw: string) => {
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setText(normalized);
      onChange(normalized);
    } else {
      setText(value);
    }
  };

  return (
    <div className="appearance-color-field">
      <div className="appearance-color-copy">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <div className="appearance-color-control">
        <ColorPicker
          size="small"
          value={value}
          showText={false}
          trigger="click"
          disabledAlpha
          onChange={(color) => onChange(color.toHexString().toUpperCase())}
        />
        <Input
          size="small"
          value={text}
          spellCheck={false}
          status={validDraft ? undefined : "error"}
          aria-label={`${label}颜色值`}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => commit(text)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              commit(text);
            }
          }}
        />
      </div>
    </div>
  );
}

function FontAreaControl({
  title,
  description,
  family,
  familyOptions,
  onFamilyChange,
  size,
  sizeMin,
  sizeMax,
  onSizeChange,
  previewText,
}: {
  title: string;
  description: string;
  family: string;
  familyOptions: Array<{ id: string; label: string; stack: string }>;
  onFamilyChange: (value: string) => void;
  size: number;
  sizeMin: number;
  sizeMax: number;
  onSizeChange: (value: number) => void;
  previewText: string;
}) {
  const selectedOption =
    familyOptions.find((option) => option.id === family) ?? familyOptions[0];
  return (
    <div className="appearance-font-card">
      <div className="appearance-font-head">
        <div>
          <strong>{title}</strong>
          <small>{description}</small>
        </div>
        <span className="appearance-font-size-badge">{size} px</span>
      </div>
      <div className="appearance-font-controls">
        <Select
          value={family}
          options={familyOptions.map((option) => ({
            value: option.id,
            label: option.label,
          }))}
          onChange={onFamilyChange}
          style={{ width: "100%" }}
          aria-label={`${title}字体`}
        />
        <Slider
          className="settings-slider"
          min={sizeMin}
          max={sizeMax}
          step={1}
          value={size}
          tooltip={{ formatter: (value) => `${value} px` }}
          onChange={(value) => onSizeChange(Number(value))}
        />
      </div>
      <div
        className="appearance-font-preview"
        style={{
          fontFamily: selectedOption.stack,
          fontSize: `${size}px`,
        }}
      >
        {previewText}
      </div>
    </div>
  );
}

function ContrastChecks({ colors }: { colors: ThemeColors }) {
  const checks = useMemo(() => getThemeContrastChecks(colors), [colors]);
  return (
    <div className="appearance-contrast-list">
      {checks.map((item) => (
        <div
          key={item.label}
          className={cn(
            "appearance-contrast-item",
            item.level === "good" && "is-good",
            item.level === "ok" && "is-ok",
            item.level === "low" && "is-low",
          )}
        >
          <span className="appearance-contrast-dot" />
          <span>
            {item.label}
            <strong>{item.ratio.toFixed(1)}:1</strong>
          </span>
          <small>
            {item.level === "good"
              ? "清晰"
              : item.level === "ok"
                ? "可用"
                : "对比度偏低"}
          </small>
        </div>
      ))}
    </div>
  );
}

function ThemeEditor({
  initialDraft,
  isNew,
  onCancel,
  onSave,
}: {
  initialDraft: CustomTheme;
  isNew: boolean;
  onCancel: () => void;
  onSave: (draft: CustomTheme) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<CustomTheme>(() => ({
    ...initialDraft,
    colors: { ...initialDraft.colors },
  }));
  const [saving, setSaving] = useState(false);
  const palette = useMemo(() => customThemeToPalette(draft), [draft]);

  const updateColor = (key: keyof ThemeColors, value: string) => {
    setDraft((previous) => ({
      ...previous,
      colors: {
        ...previous.colors,
        [key]: value,
      },
      updatedAt: Date.now(),
    }));
  };

  const updateIconStyle = (iconStyle: IconStyleId) => {
    setDraft((previous) => ({
      ...previous,
      iconStyle,
      updatedAt: Date.now(),
    }));
  };

  const updateBrandMark = (brandMark: BrandMarkId) => {
    setDraft((previous) => ({
      ...previous,
      brandMark,
      updatedAt: Date.now(),
    }));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        ...draft,
        name: draft.name.trim(),
        updatedAt: Date.now(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="appearance-editor">
      <div className="appearance-editor-header">
        <button
          type="button"
          className="button ghost"
          onClick={onCancel}
        >
          <ArrowLeft size={14} />
          返回外观
        </button>
        <div className="appearance-editor-title">
          <h3>{isNew ? "新建自定义主题" : "编辑自定义主题"}</h3>
          <span>
            {draft.base === "dark" ? "深色外观" : "浅色外观"} · 修改会实时显示在预览中
          </span>
        </div>
        <div className="appearance-editor-actions">
          <button type="button" className="button ghost" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="button primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? "保存中…" : "保存主题"}
          </button>
        </div>
      </div>

      <div className="appearance-editor-layout">
        <div className="appearance-editor-form">
          <div className="appearance-editor-name">
            <label htmlFor="maque-custom-theme-name">主题名称</label>
            <Input
              id="maque-custom-theme-name"
              value={draft.name}
              maxLength={40}
              placeholder="给主题起一个容易辨认的名字"
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  name: event.target.value,
                }))
              }
            />
          </div>

          <section className="appearance-color-group">
            <div className="appearance-group-head">
              <strong>图标风格</strong>
              <small>
                调整界面图标的笔触轻重、圆润程度与主题色融合方式，让图标气质和配色一致。
              </small>
            </div>
            <PreviewStyleScope
              palette={palette}
              className="appearance-icon-style-grid"
            >
              {ICON_STYLE_OPTIONS.map((option) => {
                const active = draft.iconStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={cn(
                      "appearance-choice-card appearance-icon-style-card",
                      active && "is-active",
                    )}
                    aria-pressed={active}
                    onClick={() => updateIconStyle(option.id)}
                  >
                    <span
                      className="appearance-icon-samples"
                      data-icon-style={option.id}
                      aria-hidden="true"
                    >
                      <AppIcon name="file-text" size={18} />
                      <AppIcon name="quote" size={18} />
                      <AppIcon name="sparkles" size={18} />
                    </span>
                    <span className="appearance-choice-copy">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>
                    {active && (
                      <span className="appearance-choice-check" aria-hidden="true">
                        <Check size={11} />
                      </span>
                    )}
                  </button>
                );
              })}
            </PreviewStyleScope>
          </section>

          <section className="appearance-color-group">
            <div className="appearance-group-head">
              <strong>品牌标识</strong>
              <small>
                每个主题都可以更换侧栏、关于页与预览中的麻雀徽记，让标识与整体气质统一。
              </small>
            </div>
            <PreviewStyleScope
              palette={palette}
              className="appearance-brand-mark-grid"
            >
              {BRAND_MARK_OPTIONS.map((option) => {
                const active = draft.brandMark === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={cn(
                      "appearance-choice-card appearance-brand-mark-card",
                      active && "is-active",
                    )}
                    aria-pressed={active}
                    onClick={() => updateBrandMark(option.id)}
                  >
                    <ThemeEmblem
                      palette={palette}
                      mark={option.id}
                      iconStyle={draft.iconStyle}
                      className="appearance-brand-mark-emblem"
                    />
                    <span className="appearance-choice-copy">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>
                    {active && (
                      <span className="appearance-choice-check" aria-hidden="true">
                        <Check size={11} />
                      </span>
                    )}
                  </button>
                );
              })}
            </PreviewStyleScope>
          </section>

          {THEME_COLOR_GROUPS.map((group) => (
            <section key={group.title} className="appearance-color-group">
              <div className="appearance-group-head">
                <strong>{group.title}</strong>
                <small>{group.description}</small>
              </div>
              <div className="appearance-color-grid">
                {group.items.map((item) => (
                  <ColorField
                    key={item.key}
                    label={item.label}
                    hint={item.hint}
                    value={draft.colors[item.key]}
                    onChange={(value) => updateColor(item.key, value)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>

        <aside className="appearance-editor-aside">
          <div className="appearance-sticky-preview">
            <ThemePreviewWindow palette={palette} />
            <div className="appearance-preview-meta">
              <div>
                <strong>{draft.name.trim() || "未命名主题"}</strong>
                <small>{draft.base === "dark" ? "深色主题" : "浅色主题"}</small>
              </div>
              <ThemeSwatch palette={palette} />
            </div>
            <div className="appearance-contrast-block">
              <div className="appearance-group-head">
                <strong>可读性检查</strong>
                <small>建议正文达到 4.5:1 以上</small>
              </div>
              <ContrastChecks colors={draft.colors} />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function uniqueThemeName(
  name: string,
  themes: CustomTheme[],
  excludeId?: string,
) {
  const existing = new Set(
    themes
      .filter((theme) => theme.id !== excludeId)
      .map((theme) => theme.name.trim()),
  );
  if (!existing.has(name)) return name;
  let index = 2;
  while (existing.has(`${name} ${index}`)) index += 1;
  return `${name} ${index}`;
}

function downloadThemeFile(theme: CustomTheme) {
  const blob = new Blob([serializeThemeExport(theme)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeName = theme.name.replace(/[\\/:*?"<>|]/g, "-").trim() || "maque-theme";
  anchor.href = url;
  anchor.download = `maque-theme-${theme.base}-${safeName}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function revealTargetFor(palette: ResolvedThemePalette): ThemeRevealTarget {
  return {
    bgMain: palette.tokens.bgMain,
    brand: palette.tokens.brand,
  };
}

export function AppearancePanel() {
  const settings = useAppStore((state) => state.settings);
  const updateSetting = useAppStore((state) => state.updateSetting);
  const showToast = useAppStore((state) => state.showToast);
  const [editorState, setEditorState] = useState<{
    mode: "create" | "edit";
    draft: CustomTheme;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomTheme | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const scroller = document.querySelector(".settings-modal .modal-body");
    if (scroller) scroller.scrollTop = 0;
  }, [editorState]);

  const lightPalette = useMemo(
    () =>
      resolveThemePalette(
        "light",
        settings.lightThemeId,
        settings.darkThemeId,
        settings.customThemes,
      ),
    [settings.customThemes, settings.darkThemeId, settings.lightThemeId],
  );
  const darkPalette = useMemo(
    () =>
      resolveThemePalette(
        "dark",
        settings.lightThemeId,
        settings.darkThemeId,
        settings.customThemes,
      ),
    [settings.customThemes, settings.darkThemeId, settings.lightThemeId],
  );
  const selectTheme = async (base: ThemeBase, themeId: string) => {
    const currentId =
      base === "dark" ? settings.darkThemeId : settings.lightThemeId;
    if (currentId === themeId) return;
    const slotKey = base === "dark" ? "darkThemeId" : "lightThemeId";
    const nextPalette = getThemePaletteById(themeId, settings.customThemes);
    const activeBase = resolveTheme(settings.theme);
    if (base === activeBase && nextPalette) {
      await runThemeReveal(
        () => updateSetting(slotKey, themeId),
        revealTargetFor(nextPalette),
      );
    } else {
      await updateSetting(slotKey, themeId);
    }
  };

  const selectMode = async (mode: ThemeMode) => {
    if (settings.theme === mode) return;
    const currentBase = resolveTheme(settings.theme);
    const nextBase: ThemeBase =
      mode === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : mode;
    const nextPalette = nextBase === "dark" ? darkPalette : lightPalette;
    if (nextBase === currentBase) {
      await updateSetting("theme", mode);
    } else {
      await runThemeReveal(
        () => updateSetting("theme", mode),
        revealTargetFor(nextPalette),
      );
    }
  };

  const startCreate = (base: ThemeBase, source?: ResolvedThemePalette) => {
    const fallback = base === "dark" ? darkPalette : lightPalette;
    const target = source ?? fallback;
    const colors = { ...target.colors };
    const draft = createCustomTheme(
      `${target.name} 副本`,
      base,
      colors,
      {
        iconStyle: target.iconStyle,
        brandMark: target.brandMark,
      },
    );
    setEditorState({ mode: "create", draft });
  };

  const startEdit = (theme: CustomTheme) => {
    setEditorState({
      mode: "edit",
      draft: { ...theme, colors: { ...theme.colors } },
    });
  };

  const saveCustomTheme = async (draft: CustomTheme) => {
    const now = Date.now();
    const normalizedName =
      draft.name.trim() ||
      (draft.base === "dark" ? "我的深色主题" : "我的浅色主题");
    const existing = settings.customThemes.find(
      (theme) => theme.id === draft.id,
    );
    const saved: CustomTheme = {
      ...draft,
      colors: normalizeThemeColors(draft.colors, draft.base),
      name: existing
        ? uniqueThemeName(
            normalizedName,
            settings.customThemes,
            draft.id,
          )
        : uniqueThemeName(normalizedName, settings.customThemes),
      createdAt: existing?.createdAt ?? draft.createdAt ?? now,
      updatedAt: now,
    };
    const nextThemes = existing
      ? settings.customThemes.map((theme) =>
          theme.id === saved.id ? saved : theme,
        )
      : [...settings.customThemes, saved];
    const slotKey = saved.base === "dark" ? "darkThemeId" : "lightThemeId";
    const selectedId =
      saved.base === "dark"
        ? settings.darkThemeId
        : settings.lightThemeId;
    const shouldSelect = !existing || selectedId === saved.id;
    const applySave = async () => {
      await updateSetting("customThemes", nextThemes);
      if (shouldSelect) {
        await updateSetting(slotKey, saved.id);
      }
      setEditorState(null);
    };
    if (
      shouldSelect &&
      saved.base === resolveTheme(settings.theme)
    ) {
      await runThemeReveal(
        applySave,
        revealTargetFor(customThemeToPalette(saved)),
      );
    } else {
      await applySave();
    }
    showToast(
      existing
        ? `已保存主题「${saved.name}」`
        : `已创建主题「${saved.name}」`,
      "success",
    );
  };

  const duplicateCustomTheme = async (theme: CustomTheme) => {
    const duplicate = createCustomTheme(
      uniqueThemeName(`${theme.name} 副本`, settings.customThemes),
      theme.base,
      { ...theme.colors },
      {
        iconStyle: theme.iconStyle,
        brandMark: theme.brandMark,
      },
    );
    const nextThemes = [...settings.customThemes, duplicate];
    const slotKey = duplicate.base === "dark" ? "darkThemeId" : "lightThemeId";
    const applyDuplicate = async () => {
      await updateSetting("customThemes", nextThemes);
      await updateSetting(slotKey, duplicate.id);
    };
    if (duplicate.base === resolveTheme(settings.theme)) {
      await runThemeReveal(
        applyDuplicate,
        revealTargetFor(customThemeToPalette(duplicate)),
      );
    } else {
      await applyDuplicate();
    }
    showToast(`已复制主题「${duplicate.name}」`, "success");
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const nextThemes = settings.customThemes.filter(
      (theme) => theme.id !== deleteTarget.id,
    );
    const isLightActive = settings.lightThemeId === deleteTarget.id;
    const isDarkActive = settings.darkThemeId === deleteTarget.id;
    const affectsActive =
      deleteTarget.base === resolveTheme(settings.theme) &&
      (isLightActive || isDarkActive);
    const applyDelete = async () => {
      await updateSetting("customThemes", nextThemes);
      if (isLightActive) {
        await updateSetting("lightThemeId", DEFAULT_LIGHT_THEME_ID);
      }
      if (isDarkActive) {
        await updateSetting("darkThemeId", DEFAULT_DARK_THEME_ID);
      }
      setDeleteTarget(null);
    };
    if (affectsActive) {
      const fallbackPalette = presetToPalette(
        getDefaultThemePreset(deleteTarget.base),
      );
      await runThemeReveal(applyDelete, revealTargetFor(fallbackPalette));
    } else {
      await applyDelete();
    }
    showToast(`已删除主题「${deleteTarget.name}」`, "success");
  };

  const restoreDefaultThemes = async () => {
    if (
      settings.lightThemeId === DEFAULT_LIGHT_THEME_ID &&
      settings.darkThemeId === DEFAULT_DARK_THEME_ID
    ) {
      showToast("当前已是默认主题配色");
      return;
    }
    const activeBase = resolveTheme(settings.theme);
    const activeId =
      activeBase === "dark" ? settings.darkThemeId : settings.lightThemeId;
    const defaultId =
      activeBase === "dark" ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID;
    const applyReset = async () => {
      await updateSetting("lightThemeId", DEFAULT_LIGHT_THEME_ID);
      await updateSetting("darkThemeId", DEFAULT_DARK_THEME_ID);
    };
    if (activeId !== defaultId) {
      await runThemeReveal(
        applyReset,
        revealTargetFor(
          presetToPalette(getDefaultThemePreset(activeBase)),
        ),
      );
    } else {
      await applyReset();
    }
    showToast("已恢复默认主题配色", "success");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseThemeImport(await file.text());
      if (!parsed) {
        showToast("主题文件格式不正确，请选择麻雀导出的主题 JSON", "error");
        return;
      }
      const theme = createCustomTheme(
        uniqueThemeName(parsed.name, settings.customThemes),
        parsed.base,
        parsed.colors,
        {
          iconStyle: parsed.iconStyle,
          brandMark: parsed.brandMark,
        },
      );
      await updateSetting("customThemes", [...settings.customThemes, theme]);
      showToast(`已导入主题「${theme.name}」`, "success");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "导入主题失败",
        "error",
      );
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  if (editorState) {
    return (
      <>
        <ThemeEditor
          key={`${editorState.mode}-${editorState.draft.id}`}
          initialDraft={editorState.draft}
          isNew={editorState.mode === "create"}
          onCancel={() => setEditorState(null)}
          onSave={saveCustomTheme}
        />
        {deleteTarget && (
          <ConfirmDialog
            title="删除自定义主题"
            message={`确定删除「${deleteTarget.name}」吗？使用该主题的明暗槽位会恢复为默认主题。`}
            confirmLabel="删除"
            tone="danger"
            onConfirm={() => void confirmDelete()}
            onCancel={() => setDeleteTarget(null)}
          />
        )}
      </>
    );
  }

  const renderCustomThemes = (base: ThemeBase) => {
    const themes = settings.customThemes.filter((theme) => theme.base === base);
    const selectedId =
      base === "dark" ? settings.darkThemeId : settings.lightThemeId;
    const title = base === "dark" ? "我的深色主题" : "我的浅色主题";
    const emptyCopy =
      base === "dark"
        ? "还没有自定义深色主题，可从上方预设复制或新建。"
        : "还没有自定义浅色主题，可从上方预设复制或新建。";
    return (
      <div className="appearance-custom-block">
        <div className="appearance-subhead">
          <div>
            <strong>{title}</strong>
            <small>
              {themes.length
                ? `共 ${themes.length} 个，点击“使用”切换`
                : "可自定义颜色并导出分享"}
            </small>
          </div>
          <button
            type="button"
            className="button ghost"
            onClick={() => startCreate(base)}
          >
            <Plus size={13} />
            {base === "dark" ? "新建深色主题" : "新建浅色主题"}
          </button>
        </div>
        {themes.length ? (
          <div className="appearance-custom-list">
            {themes.map((theme) => {
              const palette = customThemeToPalette(theme);
              const active = selectedId === theme.id;
              return (
                <div
                  key={theme.id}
                  className={cn(
                    "appearance-custom-row",
                    active && "is-active",
                  )}
                >
                  <ThemeSwatch palette={palette} />
                  <div className="appearance-custom-copy">
                    <strong>
                      {theme.name}
                      {active && <span>使用中</span>}
                    </strong>
                    <small>
                      {theme.base === "dark" ? "深色主题" : "浅色主题"} ·{" "}
                      {theme.colors.brand}
                    </small>
                  </div>
                  <div className="appearance-custom-actions">
                    {!active && (
                      <button
                        type="button"
                        className="button ghost"
                        onClick={() => void selectTheme(theme.base, theme.id)}
                      >
                        使用
                      </button>
                    )}
                    <button
                      type="button"
                      className="appearance-icon-button"
                      title="编辑主题"
                      aria-label={`编辑主题 ${theme.name}`}
                      onClick={() => startEdit(theme)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="appearance-icon-button"
                      title="复制主题"
                      aria-label={`复制主题 ${theme.name}`}
                      onClick={() => void duplicateCustomTheme(theme)}
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      className="appearance-icon-button"
                      title="导出主题 JSON"
                      aria-label={`导出主题 ${theme.name}`}
                      onClick={() => downloadThemeFile(theme)}
                    >
                      <Download size={13} />
                    </button>
                    <button
                      type="button"
                      className="appearance-icon-button is-danger"
                      title="删除主题"
                      aria-label={`删除主题 ${theme.name}`}
                      onClick={() => setDeleteTarget(theme)}
                    >
                      <Trash size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="appearance-empty">{emptyCopy}</div>
        )}
      </div>
    );
  };

  const renderPresetGrid = (base: ThemeBase) => {
    const selectedId =
      base === "dark" ? settings.darkThemeId : settings.lightThemeId;
    return (
      <div className="appearance-theme-grid">
        {getThemePresets(base).map((preset: ThemePreset) => {
          const palette = presetToPalette(preset);
          const active = selectedId === preset.id;
          return (
            <div
              key={preset.id}
              className={cn(
                "appearance-theme-card-wrap",
                active && "is-active",
              )}
            >
              <button
                type="button"
                className="appearance-theme-card"
                aria-pressed={active}
                onClick={() => void selectTheme(base, preset.id)}
              >
                <ThemeSwatch palette={palette} />
                <span className="appearance-theme-copy">
                  <strong>{preset.name}</strong>
                  <small>{preset.description}</small>
                </span>
                {active && (
                  <span className="appearance-theme-check" aria-hidden="true">
                    <Check size={11} />
                  </span>
                )}
              </button>
              <button
                type="button"
                className="appearance-card-copy"
                title={`复制「${preset.name}」为自定义主题`}
                aria-label={`复制预设主题 ${preset.name}`}
                onClick={() => startCreate(base, palette)}
              >
                <Copy size={12} />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="appearance-panel">
      <div className="appearance-intro">
        <div className="appearance-intro-mark">
          <Palette size={18} />
        </div>
        <div>
          <h3>外观</h3>
          <p>
            分别设置界面、编辑、代码和 Agent 字体，并为浅色与深色状态选择独立主题。
            所有主题和字体设置均只保存在本机。
          </p>
        </div>
      </div>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>明暗模式</h3>
            <p>选择应用始终使用浅色、深色，或跟随系统自动切换。</p>
          </div>
        </div>
        <div className="appearance-mode-grid">
          {MODE_OPTIONS.map((item) => {
            const Icon = item.icon;
            const previewPalette =
              item.value === "dark"
                ? darkPalette
                : lightPalette;
            return (
              <button
                key={item.value}
                type="button"
                className={cn(
                  "appearance-mode-card",
                  settings.theme === item.value && "active",
                )}
                aria-pressed={settings.theme === item.value}
                onClick={() => void selectMode(item.value)}
              >
                {item.value === "system" ? (
                  <span className="appearance-mode-swatch is-split">
                    <PreviewStyleScope
                      palette={lightPalette}
                      className="appearance-mode-half"
                    >
                      <span />
                      <span />
                    </PreviewStyleScope>
                    <PreviewStyleScope
                      palette={darkPalette}
                      className="appearance-mode-half"
                    >
                      <span />
                      <span />
                    </PreviewStyleScope>
                  </span>
                ) : (
                  <PreviewStyleScope
                    palette={previewPalette}
                    className="appearance-mode-swatch"
                  >
                    <span />
                    <span />
                    <span />
                  </PreviewStyleScope>
                )}
                <span className="appearance-mode-copy">
                  <strong>
                    <Icon size={14} />
                    {item.label}
                  </strong>
                  <small>{item.description}</small>
                </span>
                {settings.theme === item.value && (
                  <span className="appearance-theme-check" aria-hidden="true">
                    <Check size={11} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>浅色主题</h3>
            <p>用于浅色模式，以及“跟随系统”时的浅色状态。</p>
          </div>
          <span className="appearance-active-pill">
            当前：{lightPalette.name}
          </span>
        </div>
        {renderPresetGrid("light")}
        {renderCustomThemes("light")}
      </section>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>深色主题</h3>
            <p>用于深色模式，以及“跟随系统”时的深色状态。</p>
          </div>
          <span className="appearance-active-pill">
            当前：{darkPalette.name}
          </span>
        </div>
        {renderPresetGrid("dark")}
        {renderCustomThemes("dark")}
      </section>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>自定义主题工具</h3>
            <p>导入或导出带有版本号的主题 JSON，不执行任意 CSS 或脚本。</p>
          </div>
          <div className="appearance-section-actions">
            <button
              type="button"
              className="button ghost"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={13} />
              导入主题
            </button>
            <button
              type="button"
              className="button ghost"
              onClick={() => void restoreDefaultThemes()}
            >
              <RotateCcw size={13} />
              恢复默认主题
            </button>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="appearance-file-input"
            aria-label="导入主题文件"
            onChange={(event) =>
              void handleImportFile(event.target.files?.[0])
            }
          />
        </div>
        <div className="appearance-tools-note">
          <strong>主题包含：</strong>
          品牌色、页面背景、浮层、文字、边框、状态色、代码高亮、Callout、画板背景与点阵。
          自定义主题不会修改已经绘制的图形颜色，只影响画布背景、选中态和后续新建内容的默认配色。
        </div>
      </section>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>字体与字号</h3>
            <p>四类区域分别独立设置，修改后即时生效。</p>
          </div>
        </div>
        <div className="appearance-font-list">
          <FontAreaControl
            title="软件界面"
            description="侧栏、顶栏、设置、菜单与通用控件"
            family={settings.uiFontFamily}
            familyOptions={FONT_FAMILIES}
            onFamilyChange={(value) =>
              void updateSetting("uiFontFamily", value as FontFamilyId)
            }
            size={settings.uiFontSize}
            sizeMin={APPEARANCE_FONT_LIMITS.ui.min}
            sizeMax={APPEARANCE_FONT_LIMITS.ui.max}
            onSizeChange={(value) =>
              void updateSetting("uiFontSize", value)
            }
            previewText="麻雀文档 · 清晰舒适的桌面界面"
          />
          <FontAreaControl
            title="编辑界面"
            description="文档正文、标题、引用与列表"
            family={settings.editorFontFamily}
            familyOptions={FONT_FAMILIES}
            onFamilyChange={(value) =>
              void updateSetting("editorFontFamily", value as FontFamilyId)
            }
            size={settings.editorFontSize}
            sizeMin={APPEARANCE_FONT_LIMITS.editor.min}
            sizeMax={APPEARANCE_FONT_LIMITS.editor.max}
            onSizeChange={(value) =>
              void updateSetting("editorFontSize", value)
            }
            previewText="在安静的字里行间，整理清晰的想法。"
          />
          <FontAreaControl
            title="代码块"
            description="编辑器代码块、行内代码与 Agent 代码片段"
            family={settings.codeFontFamily}
            familyOptions={CODE_FONT_FAMILIES}
            onFamilyChange={(value) =>
              void updateSetting(
                "codeFontFamily",
                value as CodeFontFamilyId,
              )
            }
            size={settings.codeFontSize}
            sizeMin={APPEARANCE_FONT_LIMITS.code.min}
            sizeMax={APPEARANCE_FONT_LIMITS.code.max}
            onSizeChange={(value) =>
              void updateSetting("codeFontSize", value)
            }
            previewText='const knowledge = "local-first";'
          />
          <FontAreaControl
            title="Agent 聊天页面"
            description="消息正文、输入框与聊天内容排版"
            family={settings.agentFontFamily}
            familyOptions={FONT_FAMILIES}
            onFamilyChange={(value) =>
              void updateSetting("agentFontFamily", value as FontFamilyId)
            }
            size={settings.agentFontSize}
            sizeMin={APPEARANCE_FONT_LIMITS.agent.min}
            sizeMax={APPEARANCE_FONT_LIMITS.agent.max}
            onSizeChange={(value) =>
              void updateSetting("agentFontSize", value)
            }
            previewText="你好，我可以帮你整理文档、绘制脑图与调用工具。"
          />
        </div>
        <div className="appearance-font-tip">
          <strong>编辑排版补充：</strong>
          行高、纸张宽度与默认大纲仍可在“编辑器”菜单中调整；“软件界面”字号主要影响通用界面控件。
        </div>
      </section>

      <section className="appearance-section">
        <div className="appearance-section-head">
          <div>
            <h3>写作界面</h3>
            <p>控制打开文档时的默认阅读布局。</p>
          </div>
        </div>
        <label className="appearance-switch-row">
          <div>
            <strong>默认显示大纲</strong>
            <small>打开文档时在右侧展示目录面板</small>
          </div>
          <Switch
            checked={settings.showOutline}
            onChange={(checked) =>
              void updateSetting("showOutline", checked)
            }
            aria-label="默认显示大纲"
          />
        </label>
      </section>

      {deleteTarget && (
        <ConfirmDialog
          title="删除自定义主题"
          message={`确定删除「${deleteTarget.name}」吗？使用该主题的明暗槽位会恢复为默认主题。`}
          confirmLabel="删除"
          tone="danger"
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
