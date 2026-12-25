export type ID = string;

export interface Box { x: number; y: number; w: number; h: number; }

export interface Theme {
  colors: { bg: string; text: string; accent: string; muted: string };
  fonts: { latin: string; cjk: string };
  scale: [number, number, number, number, number]; // 48/32/24/18/14
}

export interface TextRun {
  t: string;           // 文本内容
  b?: boolean;         // 粗体
  i?: boolean;         // 斜体
  color?: string;      // 颜色，可为主题引用 "@text"
  /** v3.19.0：渐变填充（起止两色），覆盖 color。 */
  gradient?: [string, string];
  /** v3.19.0：文字描边颜色与宽度。 */
  stroke?: string;
  strokeWidth?: number;
  /** v3.26.6：拼音指南 —— 逐字符拼音（与 t 的字符一一对应；空串 = 该字不注音）。 */
  pinyin?: string[];
}

export interface BaseNode {
  id: ID;
  type: string;
  box: Box;
  rotate?: number;
  parentId?: ID | null;  // 组合用扁平结构
  locked?: boolean;
  hidden?: boolean;         // v3.6：图层隐藏（不渲染、不参与命中）
  name?: string;            // v3.6：自定义名称（选择窗格重命名）
  /** v3.13.1：复用块实例所属块 id（一处改处处同步）。 */
  blockId?: string;
  opacity?: number;
  /** v3.17.0：对象阴影预设（sm/md/lg）。 */
  shadow?: 'sm' | 'md' | 'lg';
  /** v3.18.0：替代文本（无障碍 aria-label）。 */
  alt?: string;
  /**
   * 进场 / 强调 / 退出动画（可选，默认无）。
   * 原有 3 种（fadeIn/slideUp/zoomIn）保持兼容；v3.5 按演示需求扩展为三类共 16 种。
   */
  anim?: 'fadeIn' | 'slideUp' | 'zoomIn'
    | 'flyIn' | 'wipeIn' | 'bounceIn' | 'spinIn' | 'dropIn'
    | 'pulse' | 'shake' | 'grow' | 'bounce'
    | 'fadeOut' | 'flyOut' | 'shrinkOut' | 'wipeOut'
    | 'pathLine' | 'pathArc';
  /** v3.6：动画时间参数（全部可选，旧节点无这些字段时走默认） */
  animDuration?: number;  // 毫秒，默认 420
  animDelay?: number;     // 毫秒，默认 0
  animTrigger?: 'click' | 'with' | 'after';  // 点击/与上一动画同时/上一动画之后
  animOrder?: number;     // 动画顺序
  /** v3.26.2：动画触发器 —— 点击该 id 的节点时才播此动画。 */
  animTriggerNode?: ID;
  /** v3.26.2：同一对象附加动画（主动画之后依次播放）。 */
  animExtra?: Array<{ anim: string; duration?: number; delay?: number }>;
  link?: string;                            // GAP3C：超链接（http/https 或 #slide-N；可选，默认无）
  placeholder?: string;                     // v3.6：占位符角色（title/body/subtitle/footer）；可选，旧节点无
}

export interface TextNode extends BaseNode {
  type: 'text';
  runs: TextRun[];
  style: {
    size: number;              // 字号，像素
    lineHeight: number;        // 倍数，如 1.4
    color: string;             // 可为主题引用
    align: 'left' | 'center' | 'right';
    valign: 'top' | 'middle' | 'bottom';
    bold?: boolean;
    italic?: boolean;
    // v3.6：富文本 / 段落深度（全部可选，旧文档兼容）
    underline?: boolean;
    strike?: boolean;
    superscript?: boolean;
    subscript?: boolean;
    bullet?: boolean;
    numbered?: boolean;
    /** v3.14.0：SmartArt 文本层级 0–2（升级/降级用）。 */
    level?: number;
    indent?: number;        // 左缩进像素
    spaceBefore?: number;   // 段前像素
    spaceAfter?: number;    // 段后像素
    letterSpacing?: number; // 字距像素
    fontFamily?: string;    // 字体族（默认继承主题）
    /** v3.17.0：文本框自动适应（文字溢出时自动缩字号）。 */
    autofit?: boolean;
    /** v3.17.0：文本框内边距（像素）。 */
    padding?: number;
    /** v3.26.0：文字分栏（>=2 生效，CSS column-count）。 */
    columns?: number;
  };
}

export type ImageFilter = 'grayscale' | 'sepia' | 'invert' | 'brighten' | 'contrast';

export interface ImageNode extends BaseNode {
  type: 'image';
  src: string;                       // data URL 或 http URL
  fit: 'cover' | 'contain';
  radius?: number;
  /** v3.16.0：滤镜预设（CSS filter）。 */
  filter?: ImageFilter;
  /** v3.16.0：边框（px 宽 + 颜色）。 */
  borderWidth?: number;
  borderColor?: string;
}

export interface ShapeNode extends BaseNode {
  type: 'shape';
  shape: 'rect' | 'ellipse' | 'triangle' | 'diamond' | 'hexagon' | 'star5' | 'arrowRight' | 'arrowLeft' | 'arrowUp' | 'arrowDown' | 'chevron' | 'callout' | 'cross' | 'trapezoid' | 'parallelogram' | 'cylinder' | 'cloud'
    // v3.5：按演示需求扩展（原 17 种保持兼容）
    | 'pentagon' | 'heptagon' | 'octagon' | 'star4' | 'star6' | 'star8'
    | 'arrowLeftRight' | 'arrowUpDown' | 'chevronRight' | 'chevronLeft'
    | 'roundRect' | 'roundTriangle' | 'donut' | 'lightning' | 'heart';
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  /** v3.17.0：渐变填充（覆盖 fill 的纯色）。 */
  gradient?: { from: string; to: string };
}

export interface LineNode extends BaseNode {
  type: 'line';
  x1: number; y1: number; x2: number; y2: number;  // 相对 box 的坐标
  stroke: string;
  strokeWidth: number;
  arrow: boolean;
}

export interface GroupNode extends BaseNode {
  type: 'group';
  children: ID[];
  /** v3.7.2：SmartArt 近似模板标记（process/cycle/hierarchy/list）；普通组合无此字段。 */
  smartArt?: 'process' | 'cycle' | 'hierarchy' | 'list' | 'pyramid' | 'matrix';
}

export interface TableCell {
  t: string;            // 纯文本（有 formula 时为计算显示值）
  /** v3.14.0：单元格公式（以 = 开头，t 保存计算结果）。 */
  formula?: string;
  rowspan?: number;
  colspan?: number;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  bold?: boolean;
  fill?: string;        // v3.6.5：单元格底纹（hex 或主题引用 @accent 等）
}

export type CondOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq';

/** v3.14.3：动态条件格式规则（数值变化后底纹自动重算）。 */
export interface CondFormatRule {
  id: string;
  op: CondOp;
  value: number;
  fill: string;
  target?: number[];
}

export interface TableNode extends BaseNode {
  type: 'table';
  rows: number;
  cols: number;
  colWidths: number[];   // 像素，长度 = cols
  rowHeights: number[];  // 像素，长度 = rows
  cells: TableCell[];    // 长度 = rows * cols，按行优先
  borderColor: string;
  borderWidth: number;
  fontSize: number;
  /** v3.14.3：动态条件格式规则；可选，旧文档兼容。 */
  condRules?: CondFormatRule[];
}

export interface ChartNode extends BaseNode {
  type: 'chart';
  chart: 'bar' | 'line' | 'pie' | 'column' | 'barH' | 'area' | 'donut';   // 柱状/折线/饼 + v3.5 扩展
  data: Array<{ label: string; value: number }>;
  color?: string;                       // 主色，可主题引用（默认 '@accent'）
  showValues?: boolean;                 // 柱顶显示数值
  fontSize?: number;                    // 标签字号，默认 12
  /** v3.14.2：线性趋势线（最小二乘，主系列）。 */
  trendline?: boolean;
  /** v3.14.2：次坐标轴系列（组合图）。 */
  secondaryData?: Array<{ label: string; value: number }>;
}

export interface MediaNode extends BaseNode {
  type: 'media';
  media: 'video' | 'audio';
  src: string;              // data URL 或 http(s) URL
  poster?: string;          // video 封面（data URL，可选）
  autoplay?: boolean;
  loop?: boolean;
  controls?: boolean;       // 默认 true
}

export type Node = TextNode | ImageNode | ShapeNode | LineNode | GroupNode | TableNode | ChartNode | MediaNode;

export interface Slide {
  id: ID;
  nodes: Node[];   // 扁平列表，子节点用 parentId 指向父节点
  bg?: string | null;
  /** v3.26.0：背景渐变（两色，linear-gradient 135deg）覆盖 bg 纯色。 */
  bgGradient?: [string, string];
  /** v3.26.0：背景图片（data URL 或 http URL，cover 铺满）。 */
  bgImage?: string;
  notes?: string;  // GAP3：演讲者备注（可选，旧文档没有该字段照常打开）
  transition?: 'fade' | 'slide'
    | 'wipe' | 'zoom' | 'flip' | 'cube' | 'rotate' | 'blur' | 'split' | 'dissolve' | 'morph';   // v3.5 扩展 + v3.15.0 morph
  section?: string;                // GAP2C：幻灯片段名（可选；相邻同 section 即一节）
  rehearsalMs?: number;            // GAP3B：排练计时（该页排练耗时，毫秒；可选，只有正数才落盘）
  /** v3.26.5：旁白音频（data URL；放映翻页到该页自动播放）。 */
  narration?: string;
  comments?: SlideComment[];       // GAP3D：批注 / 评论（可选；旧文档没有该字段照常打开）
  layout?: string;                 // v3.6：本页采用的版式（cover/title-content/...）；可选
  hidden?: boolean;                // v3.17.0：隐藏幻灯片（放映时跳过）
}

/** GAP3D：幻灯片批注（一条文本评论）。 */
export interface SlideCommentReply {
  id: string;
  text: string;
  created?: string;
}

export interface SlideComment {
  id: string;
  text: string;
  created?: string;
  /** v3.19.0：回复列表。 */
  replies?: SlideCommentReply[];
  /** v3.19.0：已解决标记。 */
  resolved?: boolean;
}

export interface Doc {
  schema: 1;
  meta: { title: string; created: string; modified: string };
  page: { w: number; h: number };
  theme: Theme;
  slides: Slide[];
  /** GAP1F：文档级母版（页脚 / 页码 / 水印），所有页自动显示；可选，旧文档照常打开。 */
  master?: DocMaster;
  /** v3.14.0：多母版列表（master 为当前生效母版）；可选，旧文档兼容。 */
  masters?: DocMaster[];
  /** v3.12.0：可复用块（选区另存，跨页插入）；可选，旧文档兼容。 */
  blocks?: ReusableBlock[];
  /** v3.24.0：自定义放映（从现有页挑出的命名放映组）；可选，旧文档兼容。 */
  customShows?: CustomShow[];
  /** v3.26.6：修订模式开关（开着时文本编辑自动记修订）。 */
  trackChanges?: boolean;
  /** v3.26.6：修订记录（可选，旧文档兼容）。 */
  revisions?: Revision[];
  /** v3.26.7：讲义母版（打印讲义页的 页眉 / 页脚 / 页码）。 */
  handoutMaster?: PrintMaster;
  /** v3.26.7：备注母版（备注页的 页眉 / 页脚 / 页码）。 */
  notesMaster?: PrintMaster;
}

/** v3.26.7：讲义 / 备注母版设置（都是可选字符串，空 = 用默认）。 */
export interface PrintMaster {
  header?: string;
  footer?: string;
  pageNumber?: boolean;
}

/** v3.26.6：修订记录（文本替换粒度；接受 = 保留新文本，拒绝 = 回滚旧文本）。 */
export interface Revision {
  id: string;
  slideId: ID;
  nodeId: ID;
  runIndex: number;
  before: string;
  after: string;
  created?: string;
}

/** v3.24.0：自定义放映 —— 名称 + 按顺序引用的 Slide.id 列表。 */
export interface CustomShow {
  id: string;
  name: string;
  slides: string[];
}

/** v3.12.0：复用块 = 若干节点的快照（id 在插入时重新生成）。 */
export interface ReusableBlock {
  id: string;
  name: string;
  nodes: Node[];
}

/** GAP1F：文档级母版元素（不是 Node，不进 slides.nodes，不参与选中/拖拽）。 */
export interface DocMaster {
  /** v3.14.0：母版 id / 名称（多母版切换用；旧文档无此字段）。 */
  id?: string;
  name?: string;
  /** v3.14.0：母版携带的主题（切换母版时同步继承）。 */
  theme?: Theme;
  footer?: string;      // 页脚文字（每页底部居中）
  /** v3.24.0：页眉文字（每页顶部居中） */
  header?: string;
  /** v3.24.0：日期时间文本（每页右上） */
  dateText?: string;
  pageNumber?: boolean; // 显示页码（右下 "n / N"）
  /** v3.26.0：页码起始编号（默认 1）与格式。 */
  pageNumberStart?: number;
  pageNumberFormat?: 'number' | 'numberTotal' | 'pageOf';
  /** v3.26.0：日期时间自动（当天日期，覆盖 dateText）。 */
  dateAuto?: boolean;
  watermark?: string;   // 水印文字（居中斜向、半透明）
  /** v3.7.1：占位符样式覆盖（按角色 title/subtitle/body），套用版式时应用。 */
  placeholders?: Record<string, {
    size?: number;
    color?: string;
    align?: 'left' | 'center' | 'right';
    bold?: boolean;
    /** v3.10.1：占位符框位置/大小覆盖（套用版式时替换生成节点的 box）。 */
    box?: { x: number; y: number; w: number; h: number };
  }>;
}

// ─────────────────────────────────────────────────────────────────────────────
// 以下只是备注，不是代码，也不属于契约。上面的定义一个字都没有改。
//
// 1. 上面 `LineNode` 的 `x1: number; y1: number; x2: number; y2: number;` 写在一行、
//    `Box` 与 `Doc.meta` / `Doc.page` 用内联对象类型，与 6.2 节原文一致，故保留。
// 2. 若要更细的语义，可以在将来引入 `type TextAlign = 'left' | 'center' | 'right'`
//    之类的别名供 `style.align` / `TableCell.align` 共用。但那会改变本文件的导出面，
//    属于契约变更，必须由契约负责人统一改并通知所有会话重读，不能由实现方自行加。
// 3. `TableCell.cells` 长度恒为 rows * cols、`colWidths` 长度恒为 cols，这类约束
//    是运行时不变量，不适合塞进类型层；应在 factory.ts / ops.ts 里用断言守住。
// 4. `BaseNode.type: string` 与各子接口的字面量 `type` 是冗余的，但这是"宽基类 + 窄子类"
//    的常见写法：基类 `type: string` 让 `BaseNode` 可独立使用，子接口再收窄成字面量。
//    不要为"消除冗余"把 `BaseNode.type` 改成联合类型。
// 5. `Doc.schema: 1` 是字面量版本号，不是 `number`。迁移代码里判断版本时必须先窄化类型。
// ─────────────────────────────────────────────────────────────────────────────
