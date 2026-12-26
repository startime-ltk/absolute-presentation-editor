/**
 * 导出器：Doc → 单文件 HTML 字符串（纯函数，不碰 DOM、不读 store）。
 *
 * ── 唯一原则（TASK-S6 第 2 节）────────────────────────────────────────────────
 * 导出的 HTML 必须与编辑器像素级一致。做法不是「再写一套渲染」，而是
 * **直接复用 NodeView.tsx 导出的排版函数**：
 *
 *   resolveColor(value, theme)        → 颜色（含 @text 这类主题引用）
 *   textBoxStyle(node, theme)         → 文本盒的字号 / 行高 / 字重 / 对齐 / 换行策略
 *   valignToFlex(valign)              → 上下对齐 → flex 主轴
 *   alignToFlex(align)                → 左右对齐 → flex 交叉轴（表格单元格）
 *
 * 也就是说：本文件只负责「把 CSSProperties 序列化成 inline style」和「拼 HTML 结构」，
 * 一个字号、一个行高、一个对齐都不自己算。结构上逐层复刻 NodeView 的 DOM 嵌套
 * （root → 100% 定位层 → flex 对齐层 → 文本盒），因为排版结果的相等依赖于盒子链条相同。
 *
 * ── 导出时故意不同的三处（都是编辑辅助，不是内容）─────────────────────────────
 * 1. 组合：NodeView 画虚线框 + 角标，导出**不画**。子节点本来就是画布绝对坐标，
 *    slide.nodes 是扁平数组，所以照常逐个按 box 绝对定位即可。
 * 2. 选中环 / 8 个手柄 / 旋转点 / 框选矩形 / 单元格 hover：全部不渲染（那是 Canvas 的叠加层）。
 * 3. 根元素的 user-select：编辑器是 none（拖拽不要选中文字），导出是 text
 *    （A4：文字必须可选中、可搜索）。
 *
 * ── v1.1：字体嵌入（TASK-V11 第 4 节）────────────────────────────────────────
 * 产物里内嵌 Noto Sans SC 的两个子集（Regular 400 / Bold 700），CSS family 用自定义名
 * "APE Embed"（不复用 "Noto Sans SC"，避免和用户机器上的同名旧版本混排）。
 *
 * 关键约束：字体 base64 **不许**写进 TS 常量。`import … ?url` 只把资源地址编进 bundle，
 * 真正的字节要等用户点「导出」时由 loadFontFaceCss() fetch 才读进内存，再转 data URL。
 * 这样 app bundle 不会因为 2.7MB 字体而变胖，编辑器首屏也不用下载字体。
 */
import type { CSSProperties } from 'react';
import type {
  ChartNode,
  Doc,
  ImageNode,
  LineNode,
  MediaNode,
  Node,
  ShapeNode,
  Slide,
  TableCell,
  TableNode,
  TextNode,
  Theme,
} from '../model/types';
import {
  MEDIA_EMPTY_TEXT,
  alignToFlex,
  chartLayout,
  mediaAttrs,
  mediaAudioStyle,
  mediaEmptyStyle,
  mediaVideoStyle,
  resolveColor,
  runStyle,
  shapeClipPath,
  textBoxStyle,
  valignToFlex,
} from '../components/NodeView';
import { resolveCellFill } from '../model/conditionalFormat';
import { tableCellGrid } from '../model/ops';
import {
  DEFAULT_PRINT_OPTIONS,
  EMBED_FONT_FAMILY,
  MASTER_WATERMARK_BOX_STYLE,
  buildStyleSheet,
  masterFooterStyle,
  masterPageNumberStyle,
  masterWatermarkTextStyle,
} from './styleSheet';
import type { PrintOptions } from './styleSheet';
import { slideBgCss } from '../utils/slideBg';

/**
 * 打印选项（S13-P2）。类型定义在 styleSheet（那里也要用），这里再导出一次，
 * 让调用方（TopBar / print.ts）只 import 一个文件就够。
 */
export type { PrintOptions };
import { buildRuntimeScript } from './runtime';
// `?url` 只把「资源地址」编进 bundle（vite 把 woff2 复制进 dist/assets 并返回带 hash 的路径），
// 字体本体不进 JS。
// 双字体（v3.1.1）：默认 GB2312 子集（~1.4MB×2，导出 ~3.6MB）；
// 需要生僻字（U+4E00–9FFF 全块）时由用户勾选切到 full 版（~3.5MB×2，导出 ~9.1MB）。
import regularFontUrl from '../assets/fonts/noto-sans-sc-subset-regular.woff2?url';
import boldFontUrl from '../assets/fonts/noto-sans-sc-subset-bold.woff2?url';
import regularFullFontUrl from '../assets/fonts/noto-sans-sc-full-regular.woff2?url';
import boldFullFontUrl from '../assets/fonts/noto-sans-sc-full-bold.woff2?url';

// ─────────────────────────────────────────────────────────────────────────────
// CSSProperties → inline style 字符串
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 不带单位的 CSS 属性（React 里同理：这些写数字，不加 px）。
 *
 * 关键一条：`lineHeight` 是**数字倍数**（1.4），补成 1.4px 会让行高塌成 1px —— 这是整个导出最容易翻车的地方。
 */
const UNITLESS = new Set<string>([
  'lineHeight',
  'zIndex',
  'opacity',
  'fontWeight',
  'flex',
  'flexGrow',
  'flexShrink',
  'order',
  'zoom',
  'columnCount',
  'tabSize',
  'fontSizeAdjust',
  'gridRow',
  'gridColumn',
]);

/** camelCase → kebab-case；`--x` 自定义属性原样保留；`WebkitX` → `-webkit-x`；`msX` → `-ms-x`。 */
const hyphenate = (key: string): string => {
  if (key.slice(0, 2) === '--') return key;
  if (key === 'cssFloat') return 'float';
  const dashed = key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  return dashed.slice(0, 3) === 'ms-' ? `-${dashed}` : dashed;
};

/** 颜色 / 字体名这类值里可能出现引号与分号，落进 style 属性前先中和掉。 */
const escapeAttr = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * 把一个 CSSProperties 对象序列化成 `k:v;k:v`。
 * 规则：undefined / null 跳过；数字按 UNITLESS 决定是否补 px；0 是**合法值**，不能被当成空值丢掉。
 */
export const styleToCss = (style: CSSProperties | undefined): string => {
  if (!style) return '';
  const parts: string[] = [];
  const record = style as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const raw = record[key];
    if (raw === undefined || raw === null) continue;
    const name = hyphenate(key);
    let value: string;
    if (typeof raw === 'number') {
      value = name.slice(0, 2) === '--' || UNITLESS.has(key) ? String(raw) : `${raw}px`;
    } else if (typeof raw === 'string') {
      value = raw;
    } else {
      continue;
    }
    if (value.length === 0) continue;
    parts.push(`${name}:${value}`);
  }
  return parts.join(';');
};

/** 直接产出 ` style="..."`（空则产出空字符串，不留空属性）。 */
const styleAttr = (style: CSSProperties | undefined): string => {
  const css = styleToCss(style);
  return css.length > 0 ? ` style="${escapeAttr(css)}"` : '';
};

// ─────────────────────────────────────────────────────────────────────────────
// v1.1 字体：懒加载 + data URL 内嵌
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 两个字重的子集字体。
 *
 * `weight` 同时决定 CSS 的 `font-weight` 与「嵌谁」：textBoxStyle / runStyle / 表格格子里
 * 只有 400 与 700 两种字重，所以两段 @font-face 就够，不需要 font-synthesis 合成粗体
 * （合成粗体各浏览器算法不同，会把「跨环境一致」这个卖点直接毁掉）。
 */
const FONT_FACES_GB: ReadonlyArray<{ url: string; weight: 400 | 700; file: string }> = [
  { url: regularFontUrl, weight: 400, file: 'noto-sans-sc-subset-regular.woff2' },
  { url: boldFontUrl, weight: 700, file: 'noto-sans-sc-subset-bold.woff2' },
];
/** 生僻字兼容档：U+4E00–9FFF 全块（体积约 2.5 倍）。 */
const FONT_FACES_FULL: ReadonlyArray<{ url: string; weight: 400 | 700; file: string }> = [
  { url: regularFullFontUrl, weight: 400, file: 'noto-sans-sc-full-regular.woff2' },
  { url: boldFullFontUrl, weight: 700, file: 'noto-sans-sc-full-bold.woff2' },
];

/**
 * Uint8Array → base64。
 *
 * 分块 + `String.fromCharCode(...)`：1.4MB 的数据一次性展开成参数会直接
 * `RangeError: Maximum call stack size exceeded`（参数个数上限约 65535）。
 */
const toBase64 = (bytes: Uint8Array): string => {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const chunk = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
};

/** 拼一段 @font-face（src 是 data URL，产物里零外部请求）。 */
const fontFaceBlock = (weight: 400 | 700, base64: string): string =>
  `@font-face {
  font-family: "${EMBED_FONT_FAMILY}";
  src: url(data:font/woff2;base64,${base64}) format("woff2");
  font-weight: ${weight};
  font-style: normal;
  font-display: block;
}`;

/** 已经算好的 @font-face 块（按模式分别缓存）；null = 该模式还没拉过。 */
const fontCssCache: Record<'gb' | 'full', string | null> = { gb: null, full: null };
/** 正在拉取中的 Promise（按模式隔离）；并发导出（连点两次）只触发一次文件读取。 */
const fontCssPending: Record<'gb' | 'full', Promise<string> | null> = { gb: null, full: null };
const fontMode = (fullCjk: boolean): 'gb' | 'full' => (fullCjk ? 'full' : 'gb');

/**
 * 当前已嵌入的 @font-face 块。冷启动时是空串 —— `renderDocHTML` 是同步纯函数，
 * 它在「还没拉过字体」的那一刻只能产出不含字体的 HTML（编辑器内放映层就是这样用的）。
 */
export const embeddedFontCss = (): string => fontCssCache.gb ?? '';

/**
 * 读取两个 woff2 → base64 → @font-face。**只在点「导出」时调用。**
 *
 * 失败会 reject（网络 / 404 / 空文件），调用方必须用 formatFontError() 把错误转成文案再显示：
 * 网络错误换成人话（Failed to fetch 用户既看不懂也无从下手），404 / 字节异常保留原文（修法不同）。
 * 导出的产物如果没有字体，用户拿到的是「在别人机器上会变形」的文件，静默降级比报错危险得多。
 */
export const loadFontFaceCss = (fullCjk = false): Promise<string> => {
  const mode = fontMode(fullCjk);
  if (fontCssCache[mode] !== null) return Promise.resolve(fontCssCache[mode] as string);
  if (fontCssPending[mode]) return fontCssPending[mode] as Promise<string>;
  const faces = fullCjk ? FONT_FACES_FULL : FONT_FACES_GB;

  const pending = (async (): Promise<string> => {
    const blocks: string[] = [];
    for (const face of faces) {
      const res = await fetch(face.url);
      if (!res.ok) {
        throw new Error(`字体读取失败：${face.file}（HTTP ${res.status} ${res.statusText}）`);
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length < 1024) {
        throw new Error(`字体文件异常：${face.file} 只有 ${bytes.length} 字节（可能没被复制进构建产物）`);
      }
      blocks.push(fontFaceBlock(face.weight, toBase64(bytes)));
    }
    fontCssCache[mode] = blocks.join('\n');
    return fontCssCache[mode] as string;
  })();

  fontCssPending[mode] = pending;
  // 失败后清掉 pending，让用户再点一次「导出」能重试（缓存只在成功时才落）。
  pending.catch(() => {
    if (fontCssPending[mode] === pending) fontCssPending[mode] = null;
  });
  return pending;
};

/**
 * 网络类字体加载失败的统一人话文案（BUGFIX-2026-12-17）。
 *
 * fetch 在「本地服务停了 / 断网」时抛 TypeError: Failed to fetch，直接给用户看这串英文
 * 既看不懂也无从下手。这里翻成可操作的中文，并明说「不会静默跳过」——中止是设计，不是 bug。
 * 三处入口（导出 / 静态版 / 打印）共用这一份，文案不会各写各的。
 */
export const FONT_NETWORK_ERROR_MESSAGE =
  '字体文件加载失败，可能是本地服务已停止或网络中断。\n' +
  '请确认浏览器还能正常访问当前地址，然后重试导出。\n' +
  '（字体必须内嵌，否则导出的文件在别人机器上会变形，所以这里不会跳过。）';

/** 网络类错误的特征词：fetch 的 TypeError 消息各内核略有差异，统一按消息判定。 */
const NETWORK_ERROR_RE =
  /failed to fetch|networkerror|network error|fetch failed|load failed|network is unreachable|offline|网络|离线/i;

/** 是不是「网络类」错误。HTTP 404 / 字节异常不含这些词，走原文分支。 */
export const isFontNetworkError = (err: unknown): boolean => {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return typeof message === 'string' && NETWORK_ERROR_RE.test(message);
};

/**
 * loadFontFaceCss 抛出的错误 → 给用户看的文案。
 * 只包装网络类错误；HTTP 404 / 文件字节数异常这类有独立修法的错误原文照搬。
 */
export const formatFontError = (err: unknown): string =>
  isFontNetworkError(err)
    ? FONT_NETWORK_ERROR_MESSAGE
    : err instanceof Error
      ? err.message
      : String(err);

// ─────────────────────────────────────────────────────────────────────────────
// 六种节点
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 文本节点的 run 样式。
 * NodeView 里的 `runStyle` 没有导出（导出面只有 textBoxStyle / resolveColor / valignToFlex /
 * alignToFlex / runsToText），这里按它的定义逐条复刻：只有 b / i / color 三个键，且 color 走
 * resolveColor。它不涉及任何排版数值，不存在漂移空间。
 */
/** 文本：三层盒子，与 NodeView.TextContent 一模一样（100% 定位层 → flex 对齐层 → 文本盒）。 */
const renderText = (node: TextNode, theme: Theme): string => {
  const clipLayer: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  };
  const alignLayer: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: valignToFlex(node.style.valign),
    width: '100%',
    height: '100%',
  };
  const runs = node.runs
    .map((run) => {
      // v3.26.6：拼音指南 → <ruby>字<rt>拼音</rt></ruby>（与 NodeView 同一套结构）
      const inner = run.pinyin && run.pinyin.some((p) => p.length > 0)
        ? Array.from(run.t)
            .map((ch, ci) =>
              run.pinyin![ci]
                ? `<ruby data-pinyin="true">${escapeHtml(ch)}<rt style="font-size:0.45em;font-weight:400">${escapeHtml(run.pinyin![ci])}</rt></ruby>`
                : escapeHtml(ch),
            )
            .join('')
        : escapeHtml(run.t);
      return `<span${styleAttr(runStyle(run, theme))}>${inner}</span>`;
    })
    .join('');
  return `<div${styleAttr(clipLayer)}><div${styleAttr(alignLayer)}><div${styleAttr(
    textBoxStyle(node, theme),
  )}>${runs}</div></div></div>`;
};

/** 形状：填充 + 圆角（ellipse → 50%）+ clip-path（形状库全部字面量）+ 可选描边。 */
/** v3.17.0：对象阴影预设 → CSS box-shadow。 */
const SHADOW_CSS: Record<string, string> = {
  sm: '0 1px 3px rgba(0,0,0,0.18)',
  md: '0 4px 12px rgba(0,0,0,0.22)',
  lg: '0 10px 28px rgba(0,0,0,0.28)',
};

const renderShape = (node: ShapeNode, theme: Theme): string => {
  const stroke = node.stroke;
  const strokeWidth = node.strokeWidth === undefined ? 1 : node.strokeWidth;
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    background: node.gradient
      ? `linear-gradient(135deg, ${resolveColor(node.gradient.from, theme)}, ${resolveColor(node.gradient.to, theme)})`
      : resolveColor(node.fill, theme),
    borderRadius: node.shape === 'ellipse' ? '50%' : node.radius === undefined ? 0 : node.radius,
  };
  const clip = shapeClipPath(node.shape);
  if (clip !== undefined) {
    style.clipPath = clip;
  }
  if (stroke !== undefined && stroke.length > 0 && strokeWidth > 0) {
    style.border = `${strokeWidth}px solid ${resolveColor(stroke, theme)}`;
  }
  return `<div${styleAttr(style)}></div>`;
};

/** 图片：data URL 已经在文档里，直接内联；object-fit、圆角、滤镜、边框跟节点走。 */
const IMAGE_FILTER_CSS: Record<string, string> = {
  grayscale: 'grayscale(1)',
  sepia: 'sepia(0.8)',
  invert: 'invert(1)',
  brighten: 'brightness(1.25)',
  contrast: 'contrast(1.4)',
};

const renderImage = (node: ImageNode, theme: Theme): string => {
  const style: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    objectFit: node.fit,
    borderRadius: node.radius === undefined ? 0 : node.radius,
    display: 'block',
  };
  if (node.filter !== undefined && IMAGE_FILTER_CSS[node.filter] !== undefined) {
    style.filter = IMAGE_FILTER_CSS[node.filter];
  }
  if (node.borderWidth !== undefined && node.borderWidth > 0) {
    style.boxSizing = 'border-box';
    style.border = `${node.borderWidth}px solid ${resolveColor(node.borderColor ?? '@accent', theme)}`;
  }
  return `<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.alt ?? '')}" draggable="false"${styleAttr(style)}>`;
};

/** 线条：绝对定位的细长盒 + rotate；箭头由样式表里的 ::after 画，颜色与尺寸走 CSS 变量。 */
const renderLine = (node: LineNode, theme: Theme): string => {
  const dx = node.x2 - node.x1;
  const dy = node.y2 - node.y1;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const color = resolveColor(node.stroke, theme);
  const arrowSize = Math.max(node.strokeWidth * 4, 8);

  const style = {
    position: 'absolute',
    left: node.x1,
    top: node.y1,
    width: Math.max(length, 1),
    height: Math.max(node.strokeWidth, 1),
    background: color,
    transform: `rotate(${angle}deg)`,
    transformOrigin: '0 0',
    pointerEvents: 'none',
    '--ape-color': color,
    '--ape-arrow': `${arrowSize}px`,
  } as CSSProperties;

  const frame: CSSProperties = { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' };
  return `<div${styleAttr(frame)}><div class="${node.arrow ? 'ape-line ape-line-arrow' : 'ape-line'}"${styleAttr(
    style,
  )}></div></div>`;
};

/**
 * 表格：与 NodeView.TableContent 同构（S8-B 起是 CSS Grid）。
 *
 * 同步改 grid 的唯一理由：编辑器和导出必须像素级一致（任务书 3.6）。
 * 逐条对应：
 * - 外层：100% 绝对定位 + box-sizing:border-box + overflow:hidden + 自身边框；
 * - `grid-template-columns / rows` 用 colWidths / rowHeights 的原始像素；
 * - 主格 `gridColumn: span N` / `gridRow: span N`，被覆盖的格**不产出 DOM**；
 * - 单元格的 padding / 字号 / 行高 / 对齐 / 右边框 / 下边框规则与编辑器逐字相同。
 */
const renderTable = (node: TableNode, theme: Theme): string => {
  const borderColor = resolveColor(node.borderColor, theme);
  const borderWidth = Math.max(node.borderWidth, 0);
  const line = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
  const grid = tableCellGrid(node);
  const colWidths = node.colWidths.slice(0, node.cols);
  const rowHeights = node.rowHeights.slice(0, node.rows);

  // 与 NodeView.TableContent 同一套「有效列宽」：复刻改造前 flex 版的 shrink 行为
  // （外层边框吃掉 2*bw 时，格子按比例缩到刚好填满内容盒；放大时不缩、右侧留白）。
  const contentWidth = Math.max(node.box.w - borderWidth * 2, 1);
  const rawWidth = colWidths.reduce((sum, w) => sum + w, 0);
  const shrink = rawWidth > contentWidth && rawWidth > 0 ? contentWidth / rawWidth : 1;
  const effWidths = colWidths.map((w) => w * shrink);

  const outer: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    display: 'grid',
    gridTemplateColumns: effWidths.map((w) => `${w}px`).join(' '),
    gridTemplateRows: rowHeights.map((h) => `${h}px`).join(' '),
    overflow: 'hidden',
    border: borderWidth > 0 ? line : 'none',
  };

  const cells: string[] = [];
  for (const slot of grid.slots) {
    const cell: TableCell | undefined = node.cells[slot.index];
    const cellAlign = cell && cell.align ? cell.align : 'left';
    const cellValign = cell && cell.valign ? cell.valign : 'top';
    const cellStyle: CSSProperties = {
      gridColumn: `span ${slot.colspan}`,
      gridRow: `span ${slot.rowspan}`,
      boxSizing: 'border-box',
      display: 'flex',
      alignItems: alignToFlex(cellAlign),
      justifyContent: valignToFlex(cellValign),
      flexDirection: 'column',
      padding: 4,
      overflow: 'hidden',
      fontSize: node.fontSize,
      lineHeight: 1.3,
      color: theme.colors.text,
      fontWeight: cell && cell.bold ? 700 : 400,
      background: (() => {
        const effFill = resolveCellFill(node.cells, node.condRules, slot.index);
        return effFill ? resolveColor(effFill, theme) : undefined;
      })(),
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
      borderRight: borderWidth > 0 && slot.c + slot.colspan < node.cols ? line : 'none',
      borderBottom: borderWidth > 0 && slot.r + slot.rowspan < node.rows ? line : 'none',
    };
    const text = escapeHtml(cell ? cell.t : '');
    cells.push(`<div${styleAttr(cellStyle)}><span style="width:100%;text-align:${cellAlign}">${text}</span></div>`);
  }

  return `<div${styleAttr(outer)}>${cells.join('')}</div>`;
};

/**
 * 图表：唯一算法源是 NodeView.chartLayout。
 * 这里不自己算任何坐标 —— 把同一串 part 序列化成 inline style，
 * 于是「编辑器预览 / 放映版 / 静态版」三种产物对同一节点逐像素一致。
 */
const renderChart = (node: ChartNode, theme: Theme): string => {
  const frame: CSSProperties = {
    position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'hidden',
  };
  const parts = chartLayout(node, theme).parts
    .map((part) => `<div data-chart-role="${part.role}"${styleAttr(part.style)}>${escapeHtml(part.text ?? '')}</div>`)
    .join('');
  return `<div${styleAttr(frame)}>${parts}</div>`;
};

/**
 * GAP1D：媒体节点 → 原生 <video> / <audio>。
 * 属性映射与 NodeView.MediaContent 共用 mediaAttrs（controls 默认 true，autoplay/loop 默认 false）。
 * 空 src 输出与编辑器同款的虚线占位框；preload="none" 与编辑器侧一致（不预加载）。
 */
const renderMedia = (node: MediaNode, theme: Theme): string => {
  const a = mediaAttrs(node);
  if (a.src.length === 0) {
    return `<div data-media-empty="true" data-media-kind="${a.media}"${styleAttr(mediaEmptyStyle(theme))}>${escapeHtml(MEDIA_EMPTY_TEXT)}</div>`;
  }
  const attrs: string[] = [`src="${escapeAttr(a.src)}"`];
  if (a.controls) attrs.push('controls');
  if (a.autoplay) attrs.push('autoplay');
  if (a.loop) attrs.push('loop');
  if (a.poster !== undefined) attrs.push(`poster="${escapeAttr(a.poster)}"`);
  attrs.push('preload="none"');
  const style = a.media === 'audio' ? mediaAudioStyle : mediaVideoStyle;
  return `<${a.media} ${attrs.join(' ')}${styleAttr(style)}></${a.media}>`;
};

/**
 * 单个节点 → HTML。
 *
 * 根元素复刻 NodeView 的 rootStyle：绝对定位、尺寸 = box、box-sizing、rotate、opacity、zIndex = 数组下标。
 * 差异只有 user-select（导出要可选）与不留任何 data-node-id（产物里不该出现编辑器的内部 id）。
 *
 * 组合返回空字符串：虚线框与「组合 · N」角标是编辑辅助，导出不渲染；
 * 子节点仍是顶层条目，由 renderSlide 逐个按自己的 box 画，位置天然正确。
 */
const renderNode = (node: Node, theme: Theme, index: number): string => {
  let content: string;
  switch (node.type) {
    case 'text':
      content = renderText(node, theme);
      break;
    case 'shape':
      content = renderShape(node, theme);
      break;
    case 'image':
      content = renderImage(node, theme);
      break;
    case 'line':
      content = renderLine(node, theme);
      break;
    case 'chart':
      content = renderChart(node, theme);
      break;
    case 'media':
      content = renderMedia(node, theme);
      break;
    case 'table':
      content = renderTable(node, theme);
      break;
    case 'group':
      return '';
    default:
      return '';
  }

  const box = node.box;
  const rootStyle: CSSProperties = {
    position: 'absolute',
    left: box.x,
    top: box.y,
    width: box.w,
    height: box.h,
    boxSizing: 'border-box',
    transform: node.rotate === undefined ? undefined : `rotate(${node.rotate}deg)`,
    opacity: node.opacity === undefined ? 1 : node.opacity,
    zIndex: index,
    userSelect: 'text',
    WebkitUserSelect: 'text',
    ...(node.shadow ? { boxShadow: SHADOW_CSS[node.shadow] } : {}),
    ...(node.anim ? {
      animationDuration: node.animDuration === undefined ? undefined : `${node.animDuration}ms`,
      animationDelay: node.animDelay === undefined ? undefined : `${node.animDelay}ms`,
    } : {}),
  };

  // GAP1C：进场动画。data-anim 选动画；class="ape-anim" 只是标记，动画由 runtime 的 paint() 在翻页时加 .ape-anim 重播。
  const anim = node.anim;
  const animExtraAttr = node.animExtra && node.animExtra.length > 0 ? ` data-anim-extra="${escapeAttr(JSON.stringify(node.animExtra))}"` : '';
  const animTrigAttr = node.animTriggerNode ? ` data-anim-trigger-node="${escapeAttr(node.animTriggerNode)}"` : '';
  const animAttr = anim
    ? ` data-anim="${anim}"${node.animTrigger ? ` data-anim-trigger="${node.animTrigger}"` : ''}${animTrigAttr}${animExtraAttr} class="ape-anim"`
    : '';
  // GAP3C：超链接。在节点内容上盖一个整块透明 <a>，点击即跳转（导出的放映版/静态版都可点）。
  const link = typeof node.link === 'string' ? node.link.trim() : '';
  const linkAttr = link.length > 0 ? ` data-link="${escapeAttr(link)}"` : '';
  // v3.18.0：替代文本（无障碍）
  const altAttr = typeof node.alt === 'string' && node.alt.length > 0 ? ` aria-label="${escapeAttr(node.alt)}"` : '';
  const linkHtml =
    link.length > 0
      ? `<a class="ape-link" href="${escapeAttr(link)}" target="_blank" rel="noopener noreferrer" style="position:absolute;left:0;top:0;width:100%;height:100%;display:block"></a>`
      : '';
  return `<div data-node-id="${escapeAttr(node.id)}" data-node-type="${node.type}"${animAttr}${linkAttr}${altAttr}${styleAttr(rootStyle)}>${content}${linkHtml}</div>`;
};

/** 一页：position: relative 的容器（.ape-slide），内部节点全部绝对定位。 */
const renderSlide = (slide: Slide, doc: Doc, index: number, options: PrintOptions, total: number, pageLabel?: string): string => {
  const background = slideBgCss(slide, doc.theme);
  const nodes = slide.nodes
    .map((node, nodeIndex) => renderNode(node, doc.theme, nodeIndex))
    .filter((html) => html.length > 0)
    .join('');
  const style: CSSProperties = { background };
  const className = index === 0 && slide.hidden !== true ? 'ape-slide is-active' : 'ape-slide';
  /**
   * 节点外面套一层 .ape-slide-stage（S13-P2）：
   * - 屏幕态：100% 铺满，节点仍是绝对定位，坐标不受影响（导出与编辑器仍然逐像素一致）；
   * - A4 横向打印态：这一层按 min(纸宽/画布宽, 纸高/画布高) 缩放并居中，
   *   于是 16:9 的内容在 A4 纸上上下留白、不被裁切。
   */
  const stage = `<div class="ape-slide-stage">${nodes}</div>`;
  // 页码：只在选项开启时产出；屏幕上 display:none，打印时才显形（任务书第 10 节）。
  // v3.25.2：pageLabel 供「下一页预览」这类摘页渲染覆盖页码文本（默认仍是 index+1 / total）。
  const pageLabelText = pageLabel ?? `${index + 1} / ${total}`;
  const pageNo = options.pageNumbers
    ? `<div class="ape-page-no">${pageLabelText}</div>`
    : '';
  /**
   * GAP1F：文档级母版（页脚 / 页码 / 水印），所有页都带。
   * 样式值来自 styleSheet 的共享常量（与 Canvas 编辑叠加层同一份），颜色走 resolveColor。
   * 水印放在 stage 之前（zIndex 0）→ 处在节点之下；页脚/页码放 stage 之后（zIndex 5）→ 永远可见。
   * 三种元素都带 data-master-el 标记，不带 data-node-id、pointer-events:none，不是 Node。
   */
  let watermarkHtml = '';
  let masterChromeHtml = '';
  const master = doc.master;
  if (master) {
    const muted = resolveColor(doc.theme.colors.muted, doc.theme);
    if (typeof master.watermark === 'string' && master.watermark.length > 0) {
      const textStyle = masterWatermarkTextStyle(resolveColor(doc.theme.colors.text, doc.theme));
      watermarkHtml =
        `<div data-master-el="watermark"${styleAttr(MASTER_WATERMARK_BOX_STYLE)}>` +
        `<span data-master-el="watermark-text"${styleAttr(textStyle)}>${escapeHtml(master.watermark)}</span>` +
        `</div>`;
    }
    if (typeof master.footer === 'string' && master.footer.length > 0) {
      masterChromeHtml += `<div data-master-el="footer"${styleAttr(masterFooterStyle(muted))}>${escapeHtml(master.footer)}</div>`;
    }
    // v3.24.0：页眉（每页顶部居中）与日期时间（右上）
    if (typeof master.header === 'string' && master.header.length > 0) {
      masterChromeHtml += `<div data-master-el="header" style="position:absolute;left:0;right:0;top:14px;text-align:center;font-size:12px;color:${muted};pointer-events:none;z-index:5">${escapeHtml(master.header)}</div>`;
    }
    if (master.dateAuto === true) {
      // v3.26.0：日期时间自动 —— 渲染当天日期（不写回文档，导出时按当日取）
      // v3.26.12：dateAuto 优先（覆盖 dateText，不再两个日期叠在一起）
      const autoDate = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
      masterChromeHtml += `<div data-master-el="date" data-date-auto="true" style="position:absolute;right:24px;top:14px;font-size:12px;color:${muted};pointer-events:none;z-index:5">${escapeHtml(autoDate)}</div>`;
    } else if (typeof master.dateText === 'string' && master.dateText.length > 0) {
      masterChromeHtml += `<div data-master-el="date" style="position:absolute;right:24px;top:14px;font-size:12px;color:${muted};pointer-events:none;z-index:5">${escapeHtml(master.dateText)}</div>`;
    }
    if (master.pageNumber === true) {
      // v3.26.0：起始编号 + 格式（number: 5 / numberTotal: 5 / 3 / pageOf: 第 5 页 / 共 3 页）
      const pn = (master.pageNumberStart ?? 1) + index;
      const pnFmt = master.pageNumberFormat ?? 'numberTotal';
      const pnText = pageLabel ?? (pnFmt === 'number' ? `${pn}` : pnFmt === 'pageOf' ? `第 ${pn} 页 / 共 ${total} 页` : `${pn} / ${total}`);
      masterChromeHtml += `<div data-master-el="page-number"${styleAttr(masterPageNumberStyle(muted))}>${pnText}</div>`;
    }
  }
  // GAP1C：页切换效果（可选，默认没有 data-transition → 走 .ape-slide.is-active 的默认淡入）。
  const transition = slide.transition === 'fade' || slide.transition === 'slide' ? slide.transition : null;
  const transAttr = transition === null ? '' : ` data-transition="${transition}"`;
  const hiddenAttr = slide.hidden === true ? ' data-hidden="true"' : '';
  // v3.23.0：按排练计时自动播放用（runtime 读 data-rehearsal-ms）
  const rehearsalAttr = slide.rehearsalMs !== undefined && slide.rehearsalMs > 0 ? ` data-rehearsal-ms="${slide.rehearsalMs}"` : '';
  // v3.26.5：旁白音频（隐藏 audio，runtime 翻页时自动播放/暂停）
  const narrationHtml = typeof slide.narration === 'string' && slide.narration.length > 0
    ? `<audio class="ape-narration" data-narration-for="${index}" src="${escapeAttr(slide.narration)}" preload="auto"></audio>`
    : '';
  return `<section class="${className}" data-index="${index}"${transAttr}${hiddenAttr}${rehearsalAttr}${styleAttr(style)}>${watermarkHtml}${stage}${masterChromeHtml}${pageNo}${narrationHtml}</section>`;
};

// ─────────────────────────────────────────────────────────────────────────────
// 文档 → 整份 HTML
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 文档里「实际用到」的字体：只有出现文本 / 表格时字体才影响排版，
 * 否则纯形状的册子不该嵌字体（会白白多出 3.6MB），也不该弹出缺字提示。
 */
export const fontsUsedBy = (doc: Doc): string[] => {
  const hasText = doc.slides.some((slide) =>
    slide.nodes.some((node) => node.type === 'text' || node.type === 'table'),
  );
  if (!hasText) return [];
  const out: string[] = [];
  for (const name of [doc.theme.fonts.latin, doc.theme.fonts.cjk]) {
    if (typeof name === 'string' && name.length > 0 && !out.includes(name)) out.push(name);
  }
  return out;
};

/** 标题 → 可安全用于文件名的一段（去掉路径分隔符与控制字符）。 */
const safeTitle = (doc: Doc): string => {
  const raw = doc.meta.title.trim();
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned.length > 0 ? cleaned : '未命名';
};

/** A6：`ape-<标题或未命名>-<YYYYMMDD-HHmm>.html`。 */
export const exportFileName = (doc: Doc): string => {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
  return `ape-${safeTitle(doc)}-${stamp}.html`;
};

/** 缺字提示条骨架（默认隐藏，由放映脚本按内嵌字体是否就绪决定是否露出）。 */
const WARN_MARKUP =
  '<div class="ape-warn" id="ape-warn" hidden><span class="ape-warn-text"></span>' +
  '<button class="ape-warn-close" type="button" aria-label="关闭">×</button></div>';

/**
 * 打印按钮（TASK-S10 第 2.3 节）。
 *
 * 它是**辅助功能**，不是主功能：半透明、hover 才变实，打印时由 `@media print` 隐藏。
 * 点击脚本不在 HTML 里写 `onclick`（产物要过得了"零内联事件"的自检），
 * 由放映脚本统一绑定 —— 见 runtime.ts 的 printBtn。
 */
const PRINT_BUTTON_MARKUP =
  '<button class="ape-print-btn" type="button" ' +
  'title="打印 / 存为 PDF（在弹出的对话框里选择「另存为 PDF」）">打印 / 存为 PDF</button>';

/**
 * 唯一入口：Doc → 单文件 HTML。
 *
 * 产物是自洽的：一个 `<style>`、一个内联 `<script>`、图片全是 data URL、字体也内嵌。
 * 零 `<link>`、零 `<script src>`、零 `url(http…)` —— `file://` 双击即可放映。
 *
 * 同步函数：字体 CSS 取的是「当前已拉到的」（embeddedFontCss()）。
 * 需要「保证带字体」的调用方（顶栏的导出）先 `await loadFontFaceCss()` 再调本函数。
 */
export const renderDocHTML = (doc: Doc, options: PrintOptions = DEFAULT_PRINT_OPTIONS, deck: { loop?: boolean; auto?: boolean; startIndex?: number; pageLabel?: string } = {}): string => {
  const title = doc.meta.title.trim().length > 0 ? doc.meta.title.trim() : '未命名';
  const total = doc.slides.length;
  const slides =
    doc.slides.length > 0
      ? doc.slides.map((slide, i) => renderSlide(slide, doc, i, options, total, deck.pageLabel))
      : [renderSlide({ id: 'empty', nodes: [], bg: null }, doc, 0, options, 1)];
  const pageStyle: CSSProperties = { width: doc.page.w, height: doc.page.h };
  // v3.23.0：打印附备注页（每页后跟一页备注文本）
  // v3.25.0：按文本量自动缩字号（长备注不再被 overflow:hidden 裁掉）
  const notesPageFontSize = (text: string, w: number, h: number): number => {
    const availW = Math.max(120, w - 128);
    const availH = Math.max(120, h - 96 - 30);
    for (let fs = 20; fs >= 9; fs -= 1) {
      const cpl = Math.max(1, Math.floor(availW / (fs * 0.95)));
      let lines = 0;
      for (const part of text.split('\n')) lines += Math.max(1, Math.ceil(part.length / cpl));
      if (lines * fs * 1.6 <= availH) return fs;
    }
    return 9;
  };
  // v3.25.2：备注页的纸面尺寸 — A4 横向时用 A4 的 1122.52×793.7（否则 1280 宽会横向溢出版心）
  const npW = options.pageSize === 'a4l' ? 1122.52 : doc.page.w;
  const npH = options.pageSize === 'a4l' ? 793.7 : doc.page.h;
  const notesPages =
    options.notesPage === true
      ? doc.slides
          .map((slide, i) => {
            const notesText = slide.notes ?? '';
            const fs = notesPageFontSize(notesText, npW, npH);
            // v3.26.7：备注母版 —— 页眉 / 页脚 / 页码（默认页眉沿用「第 N 页 · 演讲者备注」）
            const nm = doc.notesMaster ?? {};
            const nHeader = nm.header && nm.header.length > 0 ? nm.header : `第 ${i + 1} 页 · 演讲者备注`;
            const nFooter = nm.footer
              ? `<div data-notes-master-footer="true" style="position:absolute;left:64px;bottom:20px;font-size:12px;color:#666">${escapeHtml(nm.footer)}</div>`
              : '';
            const nPageNo = nm.pageNumber === true
              ? `<div data-notes-master-pagenumber="true" style="position:absolute;right:64px;bottom:20px;font-size:12px;color:#666">${i + 1} / ${doc.slides.length}</div>`
              : '';
            return `\n<section class="ape-notes-page" data-notes-page="${i}" style="page-break-before:always;break-before:page;box-sizing:border-box;width:${npW}px;height:${npH}px;padding:48px 64px;font-size:${fs}px;line-height:1.6;overflow:hidden"><div data-notes-master-header="true" style="font-size:16px;color:#666;margin-bottom:12px">${escapeHtml(nHeader)}</div><div style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(notesText) || '（无备注）'}</div>${nFooter}${nPageNo}</section>`;
          })
          .join('')
      : '';
  const needsFonts = fontsUsedBy(doc).length > 0;
  const fontCss = needsFonts ? embeddedFontCss() : '';
  const runtime = buildRuntimeScript({
    w: doc.page.w,
    h: doc.page.h,
    count: doc.slides.length,
    embedded: fontCss.length > 0,
    loop: deck.loop === true,
    auto: deck.auto === true,
    startIndex: deck.startIndex,
  });

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${buildStyleSheet(doc, fontCss, options)}</style>
</head>
<body>
<div id="ape-deck" data-w="${doc.page.w}" data-h="${doc.page.h}"${styleAttr(pageStyle)}>
${slides.join('\n')}${notesPages}
</div>
<div class="ape-hud">1 / ${slides.length}</div>
${PRINT_BUTTON_MARKUP}
${WARN_MARKUP}
<script>
${runtime}</script>
</body>
</html>
`;
};

// ─────────────────────────────────────────────────────────────────────────────
// B · 静态降级版（TASK-S14-BC）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 静态版的「壳」CSS。
 *
 * 放映版样式表（buildStyleSheet）已经把 @font-face / 字体栈 / 线段箭头 ::after /
 * 打印 @page 全部生成好了。静态版只在其后追加这一段覆盖规则，把放映壳的
 * 「只显示当前页 + transform 缩放 + flex 居中」掰回「所有页顺序铺开 + 固定画布尺寸
 * + 自然滚动」。节点的内联排版样式（字号 / 行高 / 字重 / 对齐 / 绝对定位）一个字
 * 都不碰 —— 所以同一页的几何与放映版逐像素一致，差别真的只在壳。
 *
 * 不写 <script>、不写任何内联事件、不引入任何外链。
 */
const STATIC_SHELL_CSS = (w: number, h: number): string => `
/* 静态降级版壳：所有页从上到下顺序铺开，无脚本、无翻页、无 HUD */
html, body { height: auto !important; min-height: 100%; }
body {
  display: block !important;
  align-items: initial !important;
  justify-content: initial !important;
  overflow: visible !important;
  margin: 0;
  padding: 16px 0;
  background: #14130f;
}
#ape-deck {
  transform: none !important;
  transform-origin: 0 0 !important;
  display: block !important;
  width: ${w}px !important;
  height: auto !important;
  margin: 0 auto;
}
.ape-slide, .ape-slide.is-active {
  position: relative !important;
  left: auto !important;
  top: auto !important;
  display: block !important;
  width: ${w}px !important;
  height: ${h}px !important;
  margin: 0 auto 24px;
  animation: none !important;
  opacity: 1 !important;
  break-inside: avoid;
  page-break-inside: avoid;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.ape-slide:last-child { margin-bottom: 0; }
.ape-slide-stage { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; height: 100% !important; }
.ape-page-no, .ape-hud, .ape-warn, .ape-print-btn { display: none !important; }
@media print {
  body { padding: 0 !important; }
  #ape-deck { margin: 0 !important; }
  .ape-slide, .ape-slide.is-active { margin: 0 !important; }
}
`;

/** 静态版文件名：复用放映版命名规则，只在扩展名前插 -static。 */
export const staticExportFileName = (doc: Doc): string => exportFileName(doc).replace(/\.html$/, '-static.html');

/**
 * 静态降级版入口：Doc → 无脚本、所有页顺序铺开的单文件 HTML。
 *
 * 与放映版共用 renderSlide / renderNode / 六种节点渲染 / textBoxStyle / resolveColor，
 * 唯一区别是壳：没有放映脚本、没有 HUD / 页码 / 打印按钮 / 缺字条，所有页 display:block。
 * 字体仍然内嵌（复用 embeddedFontCss()），图片仍是文档里的 data URL。
 *
 * 同步函数：要「保证带字体」的调用方先 await loadFontFaceCss()，与放映版同规。
 */
export function renderStaticHTML(doc: Doc): string {
  const title = doc.meta.title.trim().length > 0 ? doc.meta.title.trim() : '未命名';
  const total = doc.slides.length;
  // pageNumbers 关掉：静态版没有页码（放映版的页码是打印辅助，这里不该出现）。
  const staticOptions: PrintOptions = { pageSize: 'wide', pageNumbers: false };
  const slides =
    doc.slides.length > 0
      ? doc.slides.map((slide, i) => renderSlide(slide, doc, i, staticOptions, total))
      : [renderSlide({ id: 'empty', nodes: [], bg: null }, doc, 0, staticOptions, 1)];
  const needsFonts = fontsUsedBy(doc).length > 0;
  const fontCss = needsFonts ? embeddedFontCss() : '';
  const pageStyle: CSSProperties = { width: doc.page.w, height: doc.page.h };
  const css = `${buildStyleSheet(doc, fontCss, staticOptions)}\n${STATIC_SHELL_CSS(doc.page.w, doc.page.h)}`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}（静态版）</title>
<style>
${css}</style>
</head>
<body>
<div id="ape-deck" data-static="true" data-w="${doc.page.w}" data-h="${doc.page.h}"${styleAttr(pageStyle)}>
${slides.join('\n')}
</div>
</body>
</html>
`;
}

// ─────────────────────────────────────────────────────────────────────────────
// C · 打印讲义版式（v3.23.0）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * v3.23.0：讲义版式 —— 每页 A4 横向排 N 张（2 / 3 / 6）。
 * 把 renderSlide 的产物按比例缩小摆进 A4 页的格子里；由 .ape-handout-page 自身分页。
 * 只用于「打印」路径（printDocHTML → printHTML），不参与网页导出。
 */
export const renderHandoutHTML = (doc: Doc, perPage: 2 | 3 | 6): string => {
  const AW = 1122.52;
  const AH = 793.7;
  const PAD = 24;
  const GAP = 12;
  const cols = perPage === 6 ? 2 : 1;
  const rows = perPage === 6 ? 3 : perPage === 2 ? 2 : 3;
  const cellW = (AW - PAD * 2 - GAP * (cols - 1)) / cols;
  const cellH = (AH - PAD * 2 - GAP * (rows - 1)) / rows;
  const scale = Math.round(Math.min(cellW / doc.page.w, cellH / doc.page.h) * 1e6) / 1e6;
  const total = doc.slides.length;
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  // v3.26.7：讲义母版 —— 页眉 / 页脚 / 页码
  const hm = doc.handoutMaster ?? {};
  const hmHeader = hm.header
    ? `<div data-handout-master-header="true" style="position:absolute;left:0;right:0;top:2px;text-align:center;font-size:11px;color:#666">${escapeHtml(hm.header)}</div>`
    : '';
  const hmFooter = hm.footer
    ? `<div data-handout-master-footer="true" style="position:absolute;left:0;right:0;bottom:2px;text-align:center;font-size:11px;color:#666">${escapeHtml(hm.footer)}</div>`
    : '';
  const pages: string[] = [];
  for (let p = 0; p < pageCount; p += 1) {
    const chunk = doc.slides.slice(p * perPage, p * perPage + perPage);
    const cells = chunk.map((s, k) => {
      const idx = p * perPage + k;
      const slideHtml = renderSlide(s, doc, idx, DEFAULT_PRINT_OPTIONS, total);
      return `<div class="ape-handout-cell" style="width:${cellW}px;height:${cellH}px"><div class="ape-handout-scale" style="width:${doc.page.w}px;height:${doc.page.h}px;transform:scale(${scale})">${slideHtml}</div></div>`;
    }).join('');
    const hmPageNo = hm.pageNumber === true
      ? `<div data-handout-master-pagenumber="true" style="position:absolute;right:24px;bottom:2px;font-size:11px;color:#666">${p + 1} / ${pageCount}</div>`
      : '';
    pages.push(`<section class="ape-handout-page" data-handout-page="${p}" style="width:${AW}px;height:${AH}px;padding:${PAD}px;display:grid;grid-template-columns:repeat(${cols},${cellW}px);grid-auto-rows:${cellH}px;gap:${GAP}px;box-sizing:border-box;page-break-after:always;break-after:page;position:relative">${cells}${hmHeader}${hmFooter}${hmPageNo}</section>`);
  }
  const css = `
  html, body { margin:0; padding:0; background:#fff; }
  .ape-handout-page { overflow:hidden; background:#fff; }
  .ape-handout-page:last-child { page-break-after:auto; break-after:auto; }
  .ape-handout-cell { overflow:hidden; position:relative; }
  .ape-handout-scale { position:absolute; left:0; top:0; transform-origin: top left; }
  .ape-handout-scale .ape-slide { position:absolute; left:0; top:0; width:100%; height:100%; display:block; overflow:hidden; }
  .ape-handout-scale .ape-slide-stage { position:absolute; left:0; top:0; width:100%; height:100%; }
  .ape-handout-scale .ape-page-no { display:none; }
  `;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(doc.meta.title || '未命名')}（讲义 ${perPage} 张/页）</title>
<style>${css}
@page { size: A4 landscape; margin: 0; }
@media screen { .ape-handout-page { margin: 0 auto 12px; } }
</style>
</head>
<body>
${pages.join('\n')}
</body>
</html>`;
};
