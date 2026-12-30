import { htmlToPlainText } from "../lib/markdown";
import { estimateWordCount } from "../lib/utils";
import type {
  DataCellValue,
  DataColumn,
  DataColumnOption,
  DataColumnType,
} from "../types";

export interface DocumentTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: "基础" | "工作" | "研发" | "个人";
  title: string;
  contentJson: string;
  contentHtml: string;
  contentMarkdown: string;
  contentText: string;
  wordCount: number;
}

function createTemplate(
  input: Omit<
    DocumentTemplate,
    "contentText" | "wordCount" | "contentMarkdown"
  > & { contentMarkdown?: string },
) {
  const contentText = htmlToPlainText(input.contentHtml);
  return {
    ...input,
    contentText,
    contentMarkdown:
      input.contentMarkdown ?? contentText,
    wordCount: estimateWordCount(contentText),
  };
}

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  createTemplate({
    id: "blank",
    name: "空白文档",
    description: "从一张白纸开始，自由书写",
    icon: "file-text",
    color: "#8a8f8d",
    category: "基础",
    title: "无标题文档",
    contentJson: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph" }],
    }),
    contentHtml: "<p></p>",
  }),
  createTemplate({
    id: "weekly",
    name: "周报",
    description: "记录本周完成事项、问题与下周计划",
    icon: "calendar-days",
    color: "#3370ff",
    category: "工作",
    title: "周报｜本周工作复盘",
    contentMarkdown:
      "# 本周工作复盘\n\n## 本周完成\n\n- [ ] 核心事项一\n- [ ] 核心事项二\n\n## 关键进展\n\n补充本周最重要的数据和结论。\n\n## 遇到的问题\n\n描述阻塞项、风险和需要的支持。\n\n## 下周计划\n\n1. 计划事项一\n2. 计划事项二\n",
    contentHtml:
      "<h1>本周工作复盘</h1><h2>本周完成</h2><ul data-type=\"taskList\"><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>核心事项一</p></div></li><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>核心事项二</p></div></li></ul><h2>关键进展</h2><p>补充本周最重要的数据和结论。</p><h2>遇到的问题</h2><p>描述阻塞项、风险和需要的支持。</p><h2>下周计划</h2><ol><li><p>计划事项一</p></li><li><p>计划事项二</p></li></ol>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "本周工作复盘" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "本周完成" }] },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "核心事项一" }] }],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph", content: [{ type: "text", text: "核心事项二" }] }],
            },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "关键进展" }] },
        { type: "paragraph", content: [{ type: "text", text: "补充本周最重要的数据和结论。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "遇到的问题" }] },
        { type: "paragraph", content: [{ type: "text", text: "描述阻塞项、风险和需要的支持。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "下周计划" }] },
        {
          type: "orderedList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "计划事项一" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "计划事项二" }] }] },
          ],
        },
      ],
    }),
  }),
  createTemplate({
    id: "prd",
    name: "产品需求文档",
    description: "目标、用户场景、功能范围与验收标准",
    icon: "layout-dashboard",
    color: "#00b96b",
    category: "工作",
    title: "产品需求文档",
    contentMarkdown:
      "# 产品需求文档\n\n## 背景与目标\n\n说明为什么要做、希望解决什么问题。\n\n## 目标用户\n\n- 用户角色一\n- 用户角色二\n\n## 功能范围\n\n| 模块 | 说明 | 优先级 |\n| --- | --- | --- |\n| 核心功能 | 描述核心能力 | P0 |\n| 增强功能 | 描述增强能力 | P1 |\n\n## 验收标准\n\n- [ ] 核心路径可完整走通\n- [ ] 异常状态有明确反馈\n",
    contentHtml:
      "<h1>产品需求文档</h1><h2>背景与目标</h2><p>说明为什么要做、希望解决什么问题。</p><h2>目标用户</h2><ul><li><p>用户角色一</p></li><li><p>用户角色二</p></li></ul><h2>功能范围</h2><table><tbody><tr><th><p>模块</p></th><th><p>说明</p></th><th><p>优先级</p></th></tr><tr><td><p>核心功能</p></td><td><p>描述核心能力</p></td><td><p>P0</p></td></tr><tr><td><p>增强功能</p></td><td><p>描述增强能力</p></td><td><p>P1</p></td></tr></tbody></table><h2>验收标准</h2><ul data-type=\"taskList\"><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>核心路径可完整走通</p></div></li><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>异常状态有明确反馈</p></div></li></ul>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "产品需求文档" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "背景与目标" }] },
        { type: "paragraph", content: [{ type: "text", text: "说明为什么要做、希望解决什么问题。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "目标用户" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "用户角色一" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "用户角色二" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "功能范围" }] },
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "模块" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "说明" }] }] },
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "优先级" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "核心功能" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "描述核心能力" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "P0" }] }] },
              ],
            },
            {
              type: "tableRow",
              content: [
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "增强功能" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "描述增强能力" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "P1" }] }] },
              ],
            },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "验收标准" }] },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "核心路径可完整走通" }],
                },
              ],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "异常状态有明确反馈" }],
                },
              ],
            },
          ],
        },
      ],
    }),
  }),
  createTemplate({
    id: "tech-design",
    name: "技术方案",
    description: "背景、架构、关键决策与风险",
    icon: "cpu",
    color: "#7e45e8",
    category: "研发",
    title: "技术方案设计",
    contentMarkdown:
      "# 技术方案设计\n\n## 背景\n\n描述现状、问题与约束。\n\n## 整体架构\n\n用流程图或文字说明模块关系。\n\n```mermaid\nflowchart LR\n  A[客户端] --> B[业务层]\n  B --> C[(SQLite)]\n```\n\n## 关键决策\n\n1. 决策一及原因\n2. 决策二及取舍\n\n## 风险与回滚\n\n- 风险项与应对策略\n",
    contentHtml:
      "<h1>技术方案设计</h1><h2>背景</h2><p>描述现状、问题与约束。</p><h2>整体架构</h2><p>用流程图或文字说明模块关系。</p><div data-type=\"diagram-block\" data-code=\"flowchart%20LR%0A%20%20A%5B%E5%AE%A2%E6%88%B7%E7%AB%AF%5D%20--%3E%20B%5B%E4%B8%9A%E5%8A%A1%E5%B1%82%5D%0A%20%20B%20--%3E%20C%5B(SQLite)%5D\"></div><h2>关键决策</h2><ol><li><p>决策一及原因</p></li><li><p>决策二及取舍</p></li></ol><h2>风险与回滚</h2><ul><li><p>风险项与应对策略</p></li></ul>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "技术方案设计" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "背景" }] },
        { type: "paragraph", content: [{ type: "text", text: "描述现状、问题与约束。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "整体架构" }] },
        { type: "paragraph", content: [{ type: "text", text: "用流程图或文字说明模块关系。" }] },
        {
          type: "diagramBlock",
          attrs: {
            code: "flowchart LR\n  A[客户端] --> B[业务层]\n  B --> C[(SQLite)]",
            svg: "",
          },
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "关键决策" }] },
        {
          type: "orderedList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "决策一及原因" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "决策二及取舍" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "风险与回滚" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "风险项与应对策略" }] }] },
          ],
        },
      ],
    }),
  }),
  createTemplate({
    id: "meeting",
    name: "会议纪要",
    description: "议题、结论、待办与负责人",
    icon: "users",
    color: "#ed740c",
    category: "工作",
    title: "会议纪要",
    contentMarkdown:
      "# 会议纪要\n\n- 时间：\n- 参会人：\n\n## 会议议题\n\n记录本次会议要解决的问题。\n\n## 讨论结论\n\n- 结论一\n- 结论二\n\n## 待办事项\n\n- [ ] 事项一（负责人 / 截止时间）\n- [ ] 事项二（负责人 / 截止时间）\n",
    contentHtml:
      "<h1>会议纪要</h1><ul><li><p>时间：</p></li><li><p>参会人：</p></li></ul><h2>会议议题</h2><p>记录本次会议要解决的问题。</p><h2>讨论结论</h2><ul><li><p>结论一</p></li><li><p>结论二</p></li></ul><h2>待办事项</h2><ul data-type=\"taskList\"><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>事项一（负责人 / 截止时间）</p></div></li><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>事项二（负责人 / 截止时间）</p></div></li></ul>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "会议纪要" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "时间：" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "参会人：" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "会议议题" }] },
        { type: "paragraph", content: [{ type: "text", text: "记录本次会议要解决的问题。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "讨论结论" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "结论一" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "结论二" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "待办事项" }] },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "事项一（负责人 / 截止时间）" },
                  ],
                },
              ],
            },
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "事项二（负责人 / 截止时间）" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }),
  }),
  createTemplate({
    id: "reading",
    name: "读书笔记",
    description: "摘录、观点与行动清单",
    icon: "book-marked",
    color: "#df2a3f",
    category: "个人",
    title: "读书笔记",
    contentMarkdown:
      "# 读书笔记\n\n- 书名：\n- 作者：\n\n## 核心观点\n\n记录最打动你的三个观点。\n\n## 精彩摘录\n\n> 摘录一句原文。\n\n## 我的思考\n\n结合自己的经历写下理解。\n\n## 行动清单\n\n- [ ] 一个可以立即实践的行动\n",
    contentHtml:
      "<h1>读书笔记</h1><ul><li><p>书名：</p></li><li><p>作者：</p></li></ul><h2>核心观点</h2><p>记录最打动你的三个观点。</p><h2>精彩摘录</h2><blockquote><p>摘录一句原文。</p></blockquote><h2>我的思考</h2><p>结合自己的经历写下理解。</p><h2>行动清单</h2><ul data-type=\"taskList\"><li data-type=\"taskItem\" data-checked=\"false\"><label><input type=\"checkbox\"><span></span></label><div><p>一个可以立即实践的行动</p></div></li></ul>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "读书笔记" }] },
        {
          type: "bulletList",
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "书名：" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "作者：" }] }] },
          ],
        },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "核心观点" }] },
        { type: "paragraph", content: [{ type: "text", text: "记录最打动你的三个观点。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "精彩摘录" }] },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "摘录一句原文。" }] }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "我的思考" }] },
        { type: "paragraph", content: [{ type: "text", text: "结合自己的经历写下理解。" }] },
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "行动清单" }] },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "一个可以立即实践的行动" }],
                },
              ],
            },
          ],
        },
      ],
    }),
  }),
  createTemplate({
    id: "drawing",
    name: "空白画板",
    description: "自由绘制草图、形状、便签、文字与连线",
    icon: "pen-tool",
    color: "#00b96b",
    category: "基础",
    title: "未命名画板",
    contentMarkdown: "> 🖊 画板：未命名画板\n",
    contentHtml:
      "<div data-type=\"drawing-block\" data-kind=\"board\" data-scene=\"\" data-svg=\"\" data-title=\"未命名画板\"></div><p></p>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        {
          type: "drawingBlock",
          attrs: { scene: "", svg: "", title: "未命名画板", kind: "board" },
        },
        { type: "paragraph" },
      ],
    }),
  }),
  createTemplate({
    id: "mindmap",
    name: "空白脑图",
    description: "用中心主题和分支快速梳理思路与结构",
    icon: "git-branch",
    color: "#3370ff",
    category: "基础",
    title: "未命名脑图",
    contentMarkdown: "> 🧠 脑图：未命名脑图\n",
    contentHtml:
      "<div data-type=\"drawing-block\" data-kind=\"mindmap\" data-scene=\"\" data-svg=\"\" data-title=\"未命名脑图\"></div><p></p>",
    contentJson: JSON.stringify({
      type: "doc",
      content: [
        {
          type: "drawingBlock",
          attrs: { scene: "", svg: "", title: "未命名脑图", kind: "mindmap" },
        },
        { type: "paragraph" },
      ],
    }),
  }),
];

function option(
  id: string,
  label: string,
  color: string,
): DataColumnOption {
  return { id, label, color };
}

function column(
  id: string,
  name: string,
  type: DataColumnType,
  width: number,
  options: DataColumnOption[] = [],
): DataColumn {
  return { id, name, type, width, options };
}

export interface MemoTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: "记录" | "工作" | "个人";
  title: string;
  content: string;
}

export const MEMO_TEMPLATES: MemoTemplate[] = [
  {
    id: "memo-daily-review",
    name: "每日复盘",
    description: "快速回顾今天的完成、问题和明天的重点",
    icon: "sticky-note",
    color: "#00b96b",
    category: "记录",
    title: "每日复盘",
    content:
      "## 今日完成\n\n\n\n## 遇到的问题\n\n\n\n## 明日重点\n\n- [ ] \n\n## 一点感受\n\n",
  },
  {
    id: "memo-idea",
    name: "灵感速记",
    description: "抓住稍纵即逝的想法，并记录下一步行动",
    icon: "lightbulb",
    color: "#ed740c",
    category: "记录",
    title: "灵感速记",
    content:
      "## 想法\n\n\n\n## 为什么值得做\n\n\n\n## 下一步\n\n- [ ] \n",
  },
  {
    id: "memo-meeting",
    name: "会议随手记",
    description: "在会议进行时快速记录议题、结论和待办",
    icon: "users",
    color: "#3370ff",
    category: "工作",
    title: "会议随手记",
    content:
      "## 议题\n\n\n\n## 结论\n\n\n\n## 待办\n\n- [ ] 事项（负责人 / 截止时间）\n",
  },
  {
    id: "memo-quote",
    name: "读书摘录",
    description: "摘录打动你的句子，并写下当下的理解",
    icon: "book-marked",
    color: "#df2a3f",
    category: "个人",
    title: "读书摘录",
    content:
      "> 摘录一句原文。\n\n## 我的理解\n\n\n\n## 可以怎么用\n\n",
  },
];

export interface DatasheetTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: "效率" | "工作" | "个人";
  title: string;
  descriptionText: string;
  columns: DataColumn[];
  rows: Array<Record<string, DataCellValue>>;
}

const CONTENT_CALENDAR_COLUMNS: DataColumn[] = [
  column("cal-topic", "选题", "text", 240),
  column("cal-status", "状态", "select", 132, [
    option("idea", "待选题", "#8a8f8d"),
    option("writing", "撰写中", "#3370ff"),
    option("review", "待审核", "#ed740c"),
    option("published", "已发布", "#00a870"),
  ]),
  column("cal-channel", "发布平台", "multiSelect", 180, [
    option("wechat", "公众号", "#00a870"),
    option("zhihu", "知乎", "#3370ff"),
    option("xiaohongshu", "小红书", "#df2a3f"),
    option("bilibili", "哔哩哔哩", "#e93d82"),
  ]),
  column("cal-owner", "负责人", "text", 120),
  column("cal-date", "发布日期", "date", 140),
  column("cal-done", "已完成", "checkbox", 96),
];

const TASK_TRACKER_COLUMNS: DataColumn[] = [
  column("task-title", "任务", "text", 250),
  column("task-status", "状态", "select", 132, [
    option("todo", "待处理", "#8a8f8d"),
    option("doing", "进行中", "#3370ff"),
    option("done", "已完成", "#00a870"),
    option("blocked", "已阻塞", "#df2a3f"),
  ]),
  column("task-priority", "优先级", "select", 112, [
    option("p0", "P0", "#df2a3f"),
    option("p1", "P1", "#ed740c"),
    option("p2", "P2", "#3370ff"),
  ]),
  column("task-owner", "负责人", "text", 120),
  column("task-due", "截止日期", "date", 140),
  column("task-note", "备注", "longText", 220),
];

const FEATURE_BACKLOG_COLUMNS: DataColumn[] = [
  column("feature-name", "需求", "text", 250),
  column("feature-module", "模块", "select", 136, [
    option("editor", "编辑器", "#00a870"),
    option("drawing", "画板", "#7e45e8"),
    option("knowledge", "知识库", "#3370ff"),
    option("desktop", "桌面端", "#ed740c"),
  ]),
  column("feature-priority", "优先级", "select", 112, [
    option("p0", "P0", "#df2a3f"),
    option("p1", "P1", "#ed740c"),
    option("p2", "P2", "#3370ff"),
  ]),
  column("feature-status", "状态", "select", 132, [
    option("triage", "待评估", "#8a8f8d"),
    option("planned", "已排期", "#3370ff"),
    option("building", "开发中", "#ed740c"),
    option("shipped", "已上线", "#00a870"),
  ]),
  column("feature-tags", "标签", "multiSelect", 190, [
    option("frequent", "高频", "#3370ff"),
    option("ux", "体验", "#00a870"),
    option("perf", "性能", "#ed740c"),
    option("stable", "稳定性", "#df2a3f"),
  ]),
  column("feature-link", "参考链接", "url", 220),
];

const READING_TRACKER_COLUMNS: DataColumn[] = [
  column("read-title", "书名", "text", 240),
  column("read-author", "作者", "text", 150),
  column("read-status", "阅读状态", "select", 132, [
    option("wish", "想读", "#8a8f8d"),
    option("reading", "在读", "#3370ff"),
    option("finished", "已读", "#00a870"),
  ]),
  column("read-rating", "评分", "number", 100),
  column("read-date", "开始日期", "date", 140),
  column("read-recommend", "推荐", "checkbox", 96),
];

export const DATASHEET_TEMPLATES: DatasheetTemplate[] = [
  {
    id: "datasheet-content-calendar",
    name: "内容日历",
    description: "管理选题、状态、发布平台与排期",
    icon: "calendar-days",
    color: "#00b96b",
    category: "效率",
    title: "内容日历",
    descriptionText: "管理文章与视频选题的状态、发布平台和排期",
    columns: CONTENT_CALENDAR_COLUMNS,
    rows: [
      {
        "cal-topic": "麻雀桌面端离线知识库设计复盘",
        "cal-status": "writing",
        "cal-channel": ["wechat", "zhihu"],
        "cal-owner": "我",
        "cal-date": "2026-12-31",
        "cal-done": false,
      },
      {
        "cal-topic": "如何构建流畅的中文写作体验",
        "cal-status": "review",
        "cal-channel": ["wechat"],
        "cal-owner": "我",
        "cal-date": "2027-01-04",
        "cal-done": false,
      },
      {
        "cal-topic": "个人知识管理的本地化实践",
        "cal-status": "published",
        "cal-channel": ["zhihu", "xiaohongshu"],
        "cal-owner": "我",
        "cal-date": "2026-12-20",
        "cal-done": true,
      },
      {
        "cal-topic": "知识图谱与双向引用工作流",
        "cal-status": "idea",
        "cal-channel": [],
        "cal-owner": "",
        "cal-date": "",
        "cal-done": false,
      },
    ],
  },
  {
    id: "datasheet-task-tracker",
    name: "任务追踪",
    description: "按状态和优先级跟踪项目任务",
    icon: "list-checks",
    color: "#3370ff",
    category: "工作",
    title: "任务追踪",
    descriptionText: "记录任务负责人、优先级、截止日期和进展备注",
    columns: TASK_TRACKER_COLUMNS,
    rows: [
      {
        "task-title": "完善中文输入法组合输入保护",
        "task-status": "doing",
        "task-priority": "p0",
        "task-owner": "我",
        "task-due": "2026-12-30",
        "task-note": "覆盖文档与小记编辑器",
      },
      {
        "task-title": "知识图谱交互打磨",
        "task-status": "doing",
        "task-priority": "p1",
        "task-owner": "我",
        "task-due": "2027-01-02",
        "task-note": "拖拽、缩放、搜索定位",
      },
      {
        "task-title": "多类型嵌入回归测试",
        "task-status": "todo",
        "task-priority": "p1",
        "task-owner": "我",
        "task-due": "2027-01-05",
        "task-note": "音乐、视频、PDF、Draw.io",
      },
      {
        "task-title": "桌面端安装包构建验证",
        "task-status": "todo",
        "task-priority": "p2",
        "task-owner": "我",
        "task-due": "",
        "task-note": "bun run tauri build",
      },
    ],
  },
  {
    id: "datasheet-feature-backlog",
    name: "需求池",
    description: "收集、评估和排期产品需求",
    icon: "layout-grid",
    color: "#7e45e8",
    category: "工作",
    title: "需求池",
    descriptionText: "统一收集需求，按模块、优先级和状态管理",
    columns: FEATURE_BACKLOG_COLUMNS,
    rows: [
      {
        "feature-name": "文档内嵌入数据表并实时更新",
        "feature-module": "knowledge",
        "feature-priority": "p0",
        "feature-status": "building",
        "feature-tags": ["frequent", "ux"],
        "feature-link": "",
      },
      {
        "feature-name": "小记与文档双击引用",
        "feature-module": "editor",
        "feature-priority": "p1",
        "feature-status": "building",
        "feature-tags": ["ux"],
        "feature-link": "",
      },
      {
        "feature-name": "画板导出 PNG 与 SVG",
        "feature-module": "drawing",
        "feature-priority": "p1",
        "feature-status": "planned",
        "feature-tags": ["frequent"],
        "feature-link": "",
      },
      {
        "feature-name": "大文档性能压测与优化",
        "feature-module": "desktop",
        "feature-priority": "p0",
        "feature-status": "triage",
        "feature-tags": ["perf", "stable"],
        "feature-link": "",
      },
    ],
  },
  {
    id: "datasheet-reading",
    name: "读书清单",
    description: "管理想读、在读和已读书籍",
    icon: "book-marked",
    color: "#df2a3f",
    category: "个人",
    title: "读书清单",
    descriptionText: "记录阅读状态、评分和开始日期",
    columns: READING_TRACKER_COLUMNS,
    rows: [
      {
        "read-title": "卡片笔记写作法",
        "read-author": "申克·阿伦斯",
        "read-status": "finished",
        "read-rating": 9,
        "read-date": "2026-11-02",
        "read-recommend": true,
      },
      {
        "read-title": "深度工作",
        "read-author": "卡尔·纽波特",
        "read-status": "reading",
        "read-rating": 8,
        "read-date": "2026-12-12",
        "read-recommend": true,
      },
      {
        "read-title": "设计心理学",
        "read-author": "唐·诺曼",
        "read-status": "wish",
        "read-rating": 0,
        "read-date": "",
        "read-recommend": false,
      },
    ],
  },
];
