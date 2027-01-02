<p align="center">
  <img src="public/maque.svg" width="112" height="112" alt="麻雀文档图标" />
</p>

<h1 align="center">麻雀文档 · Maque</h1>

<p align="center">
  <strong>本地优先、离线可用的知识库与写作桌面应用</strong><br />
  把文档、小记、多维表格、画板与知识图谱，装进一个安静、顺手、专注的桌面工作台。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white" alt="React 18" />
  <img src="https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/SQLite-Local-003B57?logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Bun-1.4-14151A?logo=bun&logoColor=white" alt="Bun" />
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-Desktop-00B96B" alt="Windows · macOS · Linux" />
</p>

---

## 为什么是麻雀

- **完全离线，本地优先**：所有内容保存在本机 SQLite 数据库中，不依赖云端账号，也不需要联网才能写作。
- **一个编辑器，两种习惯**：富文本格式工具栏与 Markdown 语法输入、粘贴自动转换共存于同一个所见即所得编辑器，不用来回切换模式。
- **为中文写作打磨**：圆润清晰的中文字体层级、中文输入法组合输入保护、丝滑的过渡动效，以及跟随光标的快捷功能浮层。
- **不止于文档**：文档、小记、多维表格、画板、脑图、内容嵌入、双向引用与知识图谱彼此打通。
- **桌面级体验**：Tauri 2 + Rust 内核，安装包轻量，启动迅速，资源占用克制。

## 界面一览

<p align="center">
  <img src="docs/screenshots/home.png" alt="麻雀文档首页" width="100%" />
</p>

| 富文本与 Markdown 一体化编辑 | 双向引用与知识图谱 |
| :---: | :---: |
| ![编辑器](docs/screenshots/editor.png) | ![知识图谱](docs/screenshots/graph.png) |

## 功能亮点

### 文档与编辑器

- **多知识库与文档树**：最近、收藏、回收站、版本历史；`Ctrl + K` 全局搜索文档、小记与多维表格，`Ctrl + S` 手动保存。
- **富文本与 Markdown 融合**：标题、列表、任务、表格、引用块、提示块、链接、图片、颜色与高亮；支持 Markdown 快捷输入、粘贴自动转换、Markdown 文件导入与导出，复杂块在 Markdown 中可逆或降级表示。
- **本地文档只读预览与批量导入**：`Ctrl + O` 或侧栏文件夹入口可直接打开本地 Markdown、HTML、TXT、JSON、CSV/TSV、XML、YAML、TOML、日志、reStructuredText、Org、TeX 与 DOCX（Word 文档）进行只读渲染，不写入数据库；确认后再一键导入知识库，导入时自动转换为 HTML/Markdown 并保留公式、表格与代码块。
- **完整 Markdown 扩展与块编辑**：支持行内/行间公式、脚注、高亮、上下标、提示块、折叠块、`[[双链]]` 与 `![[嵌入]]`；图片可选中缩放与对齐，任意块可添加表情行，并可通过左侧手柄拖动排序；详见 [`docs/markdown-guide.md`](./docs/markdown-guide.md)。
- **自适应顶部工具栏**：空间足够时完整展示加粗、斜体、下划线、文字颜色、高亮、对齐、列表等按钮，空间不足时自动收进“更多”菜单。
- **光标锚定的功能浮层**：`/` 与 `Ctrl + /` 在编辑光标附近打开紧凑菜单，不使用全屏遮罩，空间不足时自动向上翻转。
- **快捷命令别名**：支持 `/hb` 画板、`/zyb` 自由画板、`/swdt` 思维导图、`/lct` 流程图、`/sjb` 数据表、`/hc` 画册、`/kb` 看板、`/dmk` 代码块、`/uml` UML 图、`/wbt` 文本绘图、`/glk` 高亮块、`/zdk` 折叠块、`/flkp` 分栏卡片、`/yy` 引用、`/fgx` 分割线、`/bq` 表情、`/tc` 图册、`@` 提及、`/yq` 知识库内容、`/rl` 日历、`/rq` 日期、`/toup` 投票、`/dk` 打卡、`/jm` 加密文本、`/bdwj` 本地文件等，完整列表可在 `/` 面板查看。
- **高性能与中文输入法友好**：TipTap 3 / ProseMirror 内核、防抖保存与局部更新；输入法组合期间不触发快捷键、不重建编辑器、不打断光标与撤销栈。
- **多标签代码块**：多语言高亮、行号、自动换行与行折叠，满足长代码片段整理。
- **贴随表格的上下文工具栏**：表格操作栏固定在当前表格正上方，随滚动与选区保持对齐。
- **图表与公式**：Mermaid 图表、KaTeX 数学公式、提示块等富内容随手插入。

### 画板与脑图

- **画板**：自由手绘、矩形、椭圆、菱形、便签、文本、箭头与连线；支持中心/边缘自动吸附与辅助线、图形连接点拖拽连线、选择移动、缩放、撤销重做与 SVG 导出。
- **选择优先的指针逻辑**：点击即可选中对象，拖拽空白处可平移画布，交互符合白板工具直觉。
- **脑图**：中心主题、子主题与同级主题、双击编辑、自动布局与多套配色。
- **自由画板插件**：基于 MIT 许可的 Excalidraw 0.18.1 离线适配，提供手绘风格无限画布、形状、箭头、文本、图片、自由绘制与本地导出；与自研画板和脑图并存，通过侧栏「自由画板」管理多个画板，或在文档中执行 `/zyb` 嵌入可再次编辑的画板块（场景与 SVG 预览随 HTML/JSON/Markdown 持久化）。

### 知识索引与 AI 原生知识库

- **Wiki 式知识索引**：内置「知识索引」插件把文档、小记与多维表格持续编译为「摘要 + 关键词 + 标题层级 + 标签 + 主题分类 + 关联」的紧凑目录；内容变化后先做本地增量索引，配置模型后按设定周期（默认 30 分钟）由当前模型分批整理摘要、关键词与分类，模型不可用时自动回退本地索引。
- **索引优先的上下文策略**：Agent 默认只读取索引目录并按需定位原文，不会把整库内容塞进上下文；`get_knowledge_index`、`search_knowledge_index`、`read_indexed_entry`、`list_knowledge_links`、`rebuild_knowledge_index` 等原子能力同时暴露给内置 Pi Agent 与对外 MCP 服务。
- **AI 可控的知识库与画板**：除文档、小记、数据表、待办、贴纸等能力外，Agent 可通过 `list_whiteboards`、`create_whiteboard`、`update_whiteboard`、`get_whiteboard`、`insert_whiteboard`、`delete_whiteboard` 自行创建与修改自由画板，并把画板嵌入任意文档。

### 小记、双向引用与知识图谱

- **小记**：独立列表与详情页，单一所见即所得编辑器同时兼容富文本工具栏与 Markdown 语法输入，可被文档引用并查看反向链接。
- **双向引用**：文档、小记、多维表格之间可互相引用，自动汇总反向链接。
- **知识图谱**：类型筛选、搜索定位、拖拽平移、滚轮缩放、孤立节点开关与节点详情，一屏看清知识连接。

### 多维表格与模板中心

- **多维表格**：文本、数字、单选、多选、日期、复选框、链接字段；表格视图、看板视图、筛选、分组与记录详情。
- **模板中心**：文档、小记、多维表格三类模板，创建后自动进入对应视图。

### 多类型内容嵌入

- 支持 PDF、Draw.io、Figma、YouTube、哔哩哔哩、网易云音乐、Spotify、音频/视频直链、普通网页与书签卡片。
- 嵌入块拥有独立节点视图，在富文本、HTML、JSON 与 Markdown 之间保持兼容或明确降级。

### AI 助手与快捷操作

- **可浮动 AI 助手**：默认以右侧半露抽屉按钮停靠，点击或按 `Ctrl + Shift + A` 滑出 / 收起；支持拖动、历史对话、`/` 命令与多轮工具调用。
- **模型与思考强度**：底部单按钮打开双栏面板，左侧搜索并选择模型，右侧选择 `None / Low / High / Max / Persistent`；也可用 `Ctrl + 1` 至 `Ctrl + 5` 快速切换前五个模型。
- **多供应商配置**：内置多家模型供应商预设、自定义接口与本地模型，可管理多家供应商及多组 API Key，并自动获取模型列表。
- **可读的对话排版**：Markdown 与代码块语法高亮；思考过程与工具调用细节默认折叠，点击后再展开查看。
- **可自定义快捷键**：在「设置 → 快捷键」中录制、修改或恢复默认绑定，覆盖助手显隐、模型切换、全局搜索、保存、新建文档、侧栏、设置与光标功能面板。
- **写作与本地能力**：续写、润色、精简、扩写、大纲、总结、提取待办与语气改写；还可调用文档、画板、小记等内置工具，并可通过设置管理 Agent MCP 与对外 MCP 服务。

### 应用内更新与数据安全

- **自动检查更新**：默认在启动后检查 GitHub Release，发现新版本时弹出更新提示；也可以在「设置 → 更新」中手动检查或关闭自动检查。
- **应用内下载安装**：更新包下载完成后自动校验 SHA-256，随后退出并静默安装，完成后自动重启应用。
- **GitHub 镜像与自定义线路**：默认自动探测可用的 GitHub 镜像，全部不可用时回退 GitHub 官方直连；支持填写自定义镜像前缀与 `{url}` 模板。
- **数据库迁移能力**：数据库通过版本号与迁移记录管理；结构变化时先自动备份到应用数据目录下的 `backups/`，再在事务中执行迁移，并拒绝打开高于当前应用支持版本的数据库。

> 麻雀聚焦本地使用场景，不提供云同步、多人协作、分享发布与评论通知；所有内容保存在本机 SQLite 数据库。

## 下载与安装

前往 [Releases](https://github.com/skywalkerch/maque/releases/latest) 下载对应平台的安装包：

| 平台 | 架构 | 安装包 |
| --- | --- | --- |
| Windows | x64 | `.msi` / NSIS `.exe` |
| Windows | ARM64 | `.msi` / NSIS `.exe`（公开仓库自动构建） |
| macOS | Universal（Intel + Apple Silicon） | `.dmg` |
| Linux | x64 | `.deb` / `.rpm` / `.AppImage` |
| Linux | ARM64 | `.deb` / `.rpm`（公开仓库自动构建） |

### 关于未签名安装包

当前自动构建产物未进行商业代码签名：

- macOS 首次打开如提示“无法验证开发者”，请前往「系统设置 → 隐私与安全性」点击“仍要打开”，或右键应用选择“打开”。
- Windows 如出现 SmartScreen 提示，请点击“更多信息 → 仍要运行”。
- 每个 Release 附带 `SHA256SUMS.txt`：Linux 可执行 `sha256sum -c SHA256SUMS.txt`，macOS 可使用 `shasum -a 256 -c SHA256SUMS.txt` 校验下载文件。

### 数据保存在哪里

所有数据只保存在本机，数据库文件为 Tauri `app_data_dir` 下的 `maque.db`：

| 平台 | 数据库路径 |
| --- | --- |
| Windows | `%APPDATA%\maque\maque.db` |
| macOS | `~/Library/Application Support/maque/maque.db` |
| Linux | `~/.local/share/maque/maque.db` |

数据库结构升级前会自动生成 `maque-pre-migration-*.db` 备份，位于应用数据目录下的 `backups/` 目录。

## 自动构建与发布

仓库内置 GitHub Actions 工作流 [`.github/workflows/release.yml`](.github/workflows/release.yml)。每次推送 `v*` 标签，都会自动构建并发布多平台安装包：

1. **Windows x64**：在 `windows-latest` 上生成 `.msi` 与 NSIS `.exe`。
2. **Linux x64**：在 `ubuntu-22.04` 上生成 `.deb`、`.rpm` 与 `.AppImage`。
3. **macOS Universal**：在 `macos-15` 上同时编译 Apple Silicon 与 Intel 架构并合并为通用二进制，生成 `.dmg`。
4. **ARM64（公开仓库）**：在 `windows-11-arm` 生成 Windows ARM64 安装包，在 `ubuntu-24.04-arm` 生成 Linux ARM64 `.deb` / `.rpm`；属于可选任务，失败不会阻塞主版本发布。
5. **发布 Release**：汇总全部平台产物与 `THIRD_PARTY_NOTICES.md`，生成 `SHA256SUMS.txt`，自动创建 GitHub Release。

### 如何发布新版本

```powershell
# 1. 同步三个文件的版本号：package.json、src-tauri/tauri.conf.json、src-tauri/Cargo.toml
# 2. 提交版本
git add -A
git commit -m "release: v0.5.0"
git push
# 3. 打标签并推送，触发自动构建与发布
git tag v0.5.0
git push origin v0.5.0
```

正式版本发布必须以版本标签为准：每次发布都必须打标签并推送，未打标签不会创建 GitHub Release。

Windows 安装器默认安装到 ASCII 目录：NSIS 为 `%LOCALAPPDATA%\maque`，MSI 为 `Program Files\maque`；从 0.3.0 及更早版本的默认中文目录升级时会自动迁移，用户自定义的安装目录保持不变。

也可以在 GitHub Actions 页面手动运行 `workflow_dispatch`，但它只构建并上传工作流产物（Artifacts），不会更新 Releases 页面。如果最新提交只在 `main` 分支上、没有推送新的 `v*` 标签，远程 Release 就不会出现对应版本的安装包。

> Linux 下为满足 Debian / RPM 包名规范，`src-tauri/tauri.linux.conf.json` 会把包名覆盖为 `maque`，并通过 `src-tauri/linux/maque.desktop` 保留中文桌面显示名。

## 本地开发

环境要求：Bun 1.4+、Rust stable，以及对应平台的 Tauri 系统依赖（Linux 需要 `libwebkit2gtk-4.1-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`、`patchelf` 与 `rpm`）。

```powershell
# 安装依赖（只使用 bun，不要混用 npm / pnpm / yarn）
bun install

# 浏览器快速预览（localStorage 适配层）
bun run dev

# 桌面端开发预览
bun run tauri dev

# 前端类型检查与构建
bun run build

# Rust 单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 构建当前平台的桌面可执行文件与安装包
bun run tauri build
```

> 本机已安装 Rust 但终端提示找不到 `cargo` 时，先刷新 PATH：`$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`。

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 桌面壳 | Tauri 2（Rust） |
| 前端 | React 18 + TypeScript + Vite 8 |
| 编辑器 | TipTap 3 / ProseMirror |
| 组件与动效 | Ant Design 6、Ant Design Icons、Motion、emoji-picker-react |
| 数据存储 | SQLite（Rust `rusqlite`，bundled） |
| 图表与公式 | Mermaid、KaTeX |
| 代码高亮 | lowlight |
| 字体 | Outfit + Noto Sans SC Variable（可切换苹方优先 / 系统字体） |
| 包管理 | bun（仅 bun） |

## 原创与许可

- 麻雀的界面、图标、文案与代码均为本项目原创实现，不包含第三方产品的品牌素材、私有资源或缓存提取文件。
- 第三方依赖及其许可证清单见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
- 详细的交互规范、工程约定与错误纠偏记录见 [`AGENTS.md`](./AGENTS.md)。
