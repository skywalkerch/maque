import type {
  ComponentType,
  CSSProperties,
  HTMLAttributes,
  SVGProps,
} from "react";
import AntdIcon, {
  AimOutlined,
  AlignCenterOutlined,
  AlignLeftOutlined,
  AlignRightOutlined,
  ApartmentOutlined,
  ApiOutlined,
  AppstoreOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AudioOutlined,
  BellOutlined,
  BgColorsOutlined,
  BoldOutlined,
  BookOutlined,
  BranchesOutlined,
  BulbOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  CodeOutlined,
  CompressOutlined,
  CopyOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DeleteColumnOutlined,
  DeleteOutlined,
  DeleteRowOutlined,
  DeploymentUnitOutlined,
  DesktopOutlined,
  DisconnectOutlined,
  DownloadOutlined,
  DownOutlined,
  DragOutlined,
  EditOutlined,
  EllipsisOutlined,
  EnterOutlined,
  ExclamationCircleOutlined,
  ExportOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  FileAddOutlined,
  FileTextOutlined,
  FilterOutlined,
  FolderAddOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  FontSizeOutlined,
  FormOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  FunctionOutlined,
  GlobalOutlined,
  HighlightOutlined,
  HistoryOutlined,
  HolderOutlined,
  HomeOutlined,
  InfoCircleOutlined,
  InsertRowAboveOutlined,
  InsertRowBelowOutlined,
  InsertRowLeftOutlined,
  InsertRowRightOutlined,
  ItalicOutlined,
  LaptopOutlined,
  LayoutOutlined,
  LeftOutlined,
  LinkOutlined,
  LoadingOutlined,
  LockOutlined,
  MacCommandOutlined,
  MergeCellsOutlined,
  MessageOutlined,
  MinusOutlined,
  MoonOutlined,
  NumberOutlined,
  OrderedListOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ProjectOutlined,
  PushpinFilled,
  PushpinOutlined,
  QuestionCircleOutlined,
  ReadOutlined,
  ReloadOutlined,
  RetweetOutlined,
  RightOutlined,
  RiseOutlined,
  RocketOutlined,
  RollbackOutlined,
  RotateLeftOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined,
  ShareAltOutlined,
  SmileOutlined,
  SnippetsOutlined,
  SplitCellsOutlined,
  StarFilled,
  StarOutlined,
  StrikethroughOutlined,
  SunOutlined,
  SwapOutlined,
  TableOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  ToolOutlined,
  UnderlineOutlined,
  UnorderedListOutlined,
  UploadOutlined,
  UpOutlined,
  VideoCameraOutlined,
  YuqueOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from "@ant-design/icons";

export type IconProps = Omit<HTMLAttributes<HTMLSpanElement>, "color"> & {
  size?: number | string;
  strokeWidth?: number;
  fill?: string;
  color?: string;
  spin?: boolean;
  rotate?: number;
};

export type IconComponent = (props: IconProps) => JSX.Element;

function toAntdProps({
  size = 16,
  strokeWidth: _strokeWidth,
  fill: _fill,
  style,
  ...rest
}: IconProps): { style: CSSProperties } & Omit<IconProps, "size" | "strokeWidth" | "fill" | "style"> {
  void _strokeWidth;
  void _fill;
  return {
    ...rest,
    style: { fontSize: size, ...style },
  };
}

function createAntdIcon(Component: ComponentType<any>): IconComponent {
  return function AntdAppIcon(props: IconProps) {
    const className = ["maque-icon maque-antd-icon", props.className]
      .filter(Boolean)
      .join(" ");
    return <Component {...toAntdProps(props)} className={className} />;
  };
}

type SvgIconComponent = ComponentType<SVGProps<SVGSVGElement>>;

function createStrokeIcon(Svg: SvgIconComponent): IconComponent {
  return function StrokeAppIcon(props: IconProps) {
    const { style, ...rest } = toAntdProps(props);
    const className = ["maque-icon maque-stroke-icon", props.className]
      .filter(Boolean)
      .join(" ");
    return (
      <AntdIcon
        component={Svg}
        viewBox="0 0 24 24"
        {...rest}
        className={className}
        style={style}
      />
    );
  };
}

function Pin(props: IconProps) {
  const Component = props.fill && props.fill !== "none" ? PushpinFilled : PushpinOutlined;
  const className = ["maque-icon maque-antd-icon", props.className]
    .filter(Boolean)
    .join(" ");
  return <Component {...toAntdProps(props)} className={className} />;
}

function Star(props: IconProps) {
  const Component = props.fill && props.fill !== "none" ? StarFilled : StarOutlined;
  const className = ["maque-icon maque-antd-icon", props.className]
    .filter(Boolean)
    .join(" ");
  return <Component {...toAntdProps(props)} className={className} />;
}

const AlignJustifySvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />
  </svg>
);

const AtSignSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="4" />
    <path d="M16 8v5a2.5 2.5 0 0 0 5 0v-1a9 9 0 1 0-3.3 6.9" />
  </svg>
);

const CircleSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="7" />
  </svg>
);

const EraserSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m4.5 15 8.2-8.2a2 2 0 0 1 2.8 0l3.7 3.7a2 2 0 0 1 0 2.8L13.7 19H8.2l-3.7-1.5a1.8 1.8 0 0 1 0-2.5Z" />
    <path d="m9 10.5 4.5 4.5M13.5 19H20" />
  </svg>
);

const IndentDecreaseSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 6h10M11 12h10M11 18h10M7 8l-4 4 4 4" />
  </svg>
);

const IndentIncreaseSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 6h10M11 12h10M11 18h10M3 8l4 4-4 4" />
  </svg>
);

const KeyboardSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10" />
  </svg>
);

const MousePointer2Svg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m5 3 6.5 17 2.2-6.1L20 11.6 5 3Z" />
  </svg>
);

const PanelLeftCloseSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16M16 9l-3 3 3 3" />
  </svg>
);

const PanelLeftOpenSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16M13 9l3 3-3 3" />
  </svg>
);

const PanelRightSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </svg>
);

const PanelRightCloseSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16M8 9l3 3-3 3" />
  </svg>
);

const PanelRightOpenSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16M11 9l-3 3 3 3" />
  </svg>
);

const PenToolSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m12 3 4.5 5-2 5.5L12 20l-2.5-6.5L7.5 8 12 3Z" />
    <circle cx="12" cy="10" r="1.4" />
  </svg>
);

const QuoteSvg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 11H5V7h5v4c0 3-1.8 5-4 6" />
    <path d="M19 11h-4V7h5v4c0 3-1.8 5-4 6" />
  </svg>
);

const Redo2Svg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </svg>
);

const Undo2Svg: SvgIconComponent = (props) => (
  <svg
    {...props}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.9}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="m9 14-5-5 5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

export const AlertCircle = createAntdIcon(ExclamationCircleOutlined);
export const AlignCenter = createAntdIcon(AlignCenterOutlined);
export const AlignJustify = createStrokeIcon(AlignJustifySvg);
export const AlignLeft = createAntdIcon(AlignLeftOutlined);
export const AlignRight = createAntdIcon(AlignRightOutlined);
export const ArchiveRestore = createAntdIcon(RollbackOutlined);
export const ArrowDownToLine = createAntdIcon(InsertRowBelowOutlined);
export const ArrowLeft = createAntdIcon(ArrowLeftOutlined);
export const ArrowRight = createAntdIcon(ArrowRightOutlined);
export const ArrowUpRight = createAntdIcon(ExportOutlined);
export const ArrowUpToLine = createAntdIcon(InsertRowAboveOutlined);
export const AtSign = createStrokeIcon(AtSignSvg);
export const Bell = createAntdIcon(BellOutlined);
export const BetweenVerticalEnd = createAntdIcon(InsertRowRightOutlined);
export const BetweenVerticalStart = createAntdIcon(InsertRowLeftOutlined);
export const Bird = createAntdIcon(YuqueOutlined);
export const Bold = createAntdIcon(BoldOutlined);
export const BookMarked = createAntdIcon(ReadOutlined);
export const BookOpen = createAntdIcon(ReadOutlined);
export const BookPlus = createAntdIcon(BookOutlined);
export const Braces = createAntdIcon(CodeOutlined);
export const Calendar = createAntdIcon(CalendarOutlined);
export const CalendarDays = createAntdIcon(CalendarOutlined);
export const Check = createAntdIcon(CheckOutlined);
export const CheckCheck = createAntdIcon(CheckOutlined);
export const CheckCircle2 = createAntdIcon(CheckCircleOutlined);
export const CheckSquare2 = createAntdIcon(CheckSquareOutlined);
export const ChevronDown = createAntdIcon(DownOutlined);
export const ChevronLeft = createAntdIcon(LeftOutlined);
export const ChevronRight = createAntdIcon(RightOutlined);
export const ChevronsDown = createAntdIcon(DownOutlined);
export const ChevronsDownUp = createAntdIcon(CompressOutlined);
export const ChevronsUp = createAntdIcon(UpOutlined);
export const Circle = createStrokeIcon(CircleSvg);
export const CircleHelp = createAntdIcon(QuestionCircleOutlined);
export const Clock3 = createAntdIcon(ClockCircleOutlined);
export const CloudOff = createAntdIcon(DisconnectOutlined);
export const Code = createAntdIcon(CodeOutlined);
export const Code2 = createAntdIcon(CodeOutlined);
export const Columns2 = createAntdIcon(LayoutOutlined);
export const Columns3 = createAntdIcon(DeleteColumnOutlined);
export const Combine = createAntdIcon(MergeCellsOutlined);
export const Command = createAntdIcon(MacCommandOutlined);
export const Copy = createAntdIcon(CopyOutlined);
export const CornerDownLeft = createAntdIcon(EnterOutlined);
export const Cpu = createAntdIcon(ApiOutlined);
export const Database = createAntdIcon(DatabaseOutlined);
export const Download = createAntdIcon(DownloadOutlined);
export const Eraser = createStrokeIcon(EraserSvg);
export const ExternalLink = createAntdIcon(ExportOutlined);
export const Eye = createAntdIcon(EyeOutlined);
export const EyeOff = createAntdIcon(EyeInvisibleOutlined);
export const FileClock = createAntdIcon(HistoryOutlined);
export const FileCode = createAntdIcon(FileTextOutlined);
export const FileCode2 = createAntdIcon(FileTextOutlined);
export const FileDown = createAntdIcon(DownloadOutlined);
export const FilePlus2 = createAntdIcon(FileAddOutlined);
export const FileText = createAntdIcon(FileTextOutlined);
export const FileUp = createAntdIcon(UploadOutlined);
export const Film = createAntdIcon(VideoCameraOutlined);
export const Filter = createAntdIcon(FilterOutlined);
export const Folder = createAntdIcon(FolderOutlined);
export const FolderOpen = createAntdIcon(FolderOpenOutlined);
export const FolderPlus = createAntdIcon(FolderAddOutlined);
export const GitBranch = createAntdIcon(BranchesOutlined);
export const Globe = createAntdIcon(GlobalOutlined);
export const Globe2 = createAntdIcon(GlobalOutlined);
export const GripVertical = createAntdIcon(HolderOutlined);
export const Hand = createAntdIcon(DragOutlined);
export const Hash = createAntdIcon(NumberOutlined);
export const Heading1 = createAntdIcon(FontSizeOutlined);
export const Heading2 = createAntdIcon(FontSizeOutlined);
export const Heading3 = createAntdIcon(FontSizeOutlined);
export const Highlighter = createAntdIcon(HighlightOutlined);
export const History = createAntdIcon(HistoryOutlined);
export const Home = createAntdIcon(HomeOutlined);
export const Image = createAntdIcon(PictureOutlined);
export const ImagePlus = createAntdIcon(PictureOutlined);
export const ImageUp = createAntdIcon(PictureOutlined);
export const Images = createAntdIcon(PictureOutlined);
export const IndentDecrease = createStrokeIcon(IndentDecreaseSvg);
export const IndentIncrease = createStrokeIcon(IndentIncreaseSvg);
export const Info = createAntdIcon(InfoCircleOutlined);
export const Italic = createAntdIcon(ItalicOutlined);
export const Kanban = createAntdIcon(ProjectOutlined);
export const Keyboard = createStrokeIcon(KeyboardSvg);
export const Laptop = createAntdIcon(LaptopOutlined);
export const LayoutDashboard = createAntdIcon(DashboardOutlined);
export const LayoutGrid = createAntdIcon(AppstoreOutlined);
export const LibraryBig = createAntdIcon(ReadOutlined);
export const Lightbulb = createAntdIcon(BulbOutlined);
export const Link = createAntdIcon(LinkOutlined);
export const Link2 = createAntdIcon(LinkOutlined);
export const List = createAntdIcon(UnorderedListOutlined);
export const ListChecks = createAntdIcon(CheckSquareOutlined);
export const ListOrdered = createAntdIcon(OrderedListOutlined);
export const ListTodo = createAntdIcon(CheckSquareOutlined);
export const ListTree = createAntdIcon(ApartmentOutlined);
export const LoaderCircle = createAntdIcon(LoadingOutlined);
export const LocateFixed = createAntdIcon(AimOutlined);
export const LockKeyhole = createAntdIcon(LockOutlined);
export const Maximize2 = createAntdIcon(FullscreenOutlined);
export const MessageSquare = createAntdIcon(MessageOutlined);
export const MessageSquareText = createAntdIcon(MessageOutlined);
export const Minimize2 = createAntdIcon(FullscreenExitOutlined);
export const Minus = createAntdIcon(MinusOutlined);
export const Monitor = createAntdIcon(DesktopOutlined);
export const Moon = createAntdIcon(MoonOutlined);
export const MoreHorizontal = createAntdIcon(EllipsisOutlined);
export const MousePointer2 = createStrokeIcon(MousePointer2Svg);
export const Move = createAntdIcon(DragOutlined);
export const Music2 = createAntdIcon(AudioOutlined);
export const Network = createAntdIcon(DeploymentUnitOutlined);
export const NotebookPen = createAntdIcon(FormOutlined);
export const Palette = createAntdIcon(BgColorsOutlined);
export const PanelLeftClose = createStrokeIcon(PanelLeftCloseSvg);
export const PanelLeftOpen = createStrokeIcon(PanelLeftOpenSvg);
export const PanelRight = createStrokeIcon(PanelRightSvg);
export const PanelRightClose = createStrokeIcon(PanelRightCloseSvg);
export const PanelRightOpen = createStrokeIcon(PanelRightOpenSvg);
export const PenLine = createAntdIcon(FormOutlined);
export const PenTool = createStrokeIcon(PenToolSvg);
export const Pencil = createAntdIcon(EditOutlined);
export const PencilRuler = createAntdIcon(ToolOutlined);
export { Pin, Star };
export const Play = createAntdIcon(PlayCircleOutlined);
export const Plus = createAntdIcon(PlusOutlined);
export const Quote = createStrokeIcon(QuoteSvg);
export const Redo2 = createStrokeIcon(Redo2Svg);
export const RefreshCw = createAntdIcon(ReloadOutlined);
export const Replace = createAntdIcon(SwapOutlined);
export const Rocket = createAntdIcon(RocketOutlined);
export const RotateCcw = createAntdIcon(RotateLeftOutlined);
export const Rows3 = createAntdIcon(DeleteRowOutlined);
export const Save = createAntdIcon(SaveOutlined);
export const Search = createAntdIcon(SearchOutlined);
export const Settings = createAntdIcon(SettingOutlined);
export const Shapes = createAntdIcon(AppstoreOutlined);
export const Share2 = createAntdIcon(ShareAltOutlined);
export const ShieldCheck = createAntdIcon(SafetyCertificateOutlined);
export const Sigma = createAntdIcon(FunctionOutlined);
export const Smile = createAntdIcon(SmileOutlined);
export const Sparkles = createAntdIcon(ThunderboltOutlined);
export const Split = createAntdIcon(SplitCellsOutlined);
export const Sprout = createAntdIcon(RiseOutlined);
export const SquareCode = createAntdIcon(CodeOutlined);
export const StickyNote = createAntdIcon(SnippetsOutlined);
export const Strikethrough = createAntdIcon(StrikethroughOutlined);
export const Sun = createAntdIcon(SunOutlined);
export const Table2 = createAntdIcon(TableOutlined);
export const TableProperties = createAntdIcon(TableOutlined);
export const Target = createAntdIcon(AimOutlined);
export const TextWrap = createAntdIcon(RetweetOutlined);
export const Trash = createAntdIcon(DeleteOutlined);
export const Trash2 = createAntdIcon(DeleteOutlined);
export const Type = createAntdIcon(FontSizeOutlined);
export const Underline = createAntdIcon(UnderlineOutlined);
export const Undo2 = createStrokeIcon(Undo2Svg);
export const Unlink = createAntdIcon(DisconnectOutlined);
export const Upload = createAntdIcon(UploadOutlined);
export const Users = createAntdIcon(TeamOutlined);
export const Video = createAntdIcon(VideoCameraOutlined);
export const Vote = createAntdIcon(CheckSquareOutlined);
export const Workflow = createAntdIcon(DeploymentUnitOutlined);
export const X = createAntdIcon(CloseOutlined);
export const ZoomIn = createAntdIcon(ZoomInOutlined);
export const ZoomOut = createAntdIcon(ZoomOutOutlined);
