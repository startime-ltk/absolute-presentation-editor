/**
 * APE · 自绘线性图标集（v3.9）。
 *
 * 全部为本项目的原创 SVG 几何路径，统一 24×24 viewBox、1.6px 描边、currentColor。
 * 不引用任何外部图标库或图片素材，零版权风险、零运行时依赖。
 * 颜色继承文字角色（currentColor），暗色主题自动适配，无需 CSS 反相滤镜。
 * 接口保持 <IconX size={16} />（默认 18），调用方零改动；
 * v3.13.3：统一放大 25%（16→20、18→23、15→19），保持 1.6px 描边比例。
 */
import type { CSSProperties, ReactNode } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Svg({ children, size = 18, className, style }: IconProps & { children: ReactNode }) {
  const px = Math.round(size * 1.25);
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className === undefined ? 'ape-icon-img' : `ape-icon-img ${className}`}
      style={style}
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** 插入文本 */
export function IconText(p: IconProps) {
  return <Svg {...p}><path d="M5 5h14M12 5v14M9 19h6" /></Svg>;
}
/** 插入图形（单形状） */
export function IconShape(p: IconProps) {
  return <Svg {...p}><rect x="4" y="4" width="16" height="16" rx="2" /></Svg>;
}
/** 插入线条 */
export function IconLine(p: IconProps) {
  return <Svg {...p}><path d="M4 19L19 5" /><circle cx="4" cy="19" r="1.4" /><circle cx="19" cy="5" r="1.4" /></Svg>;
}
/** 插入图片 */
export function IconImage(p: IconProps) {
  return <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="M21 16l-5-5-8 9" /></Svg>;
}
/** 插入表格 */
export function IconTable(p: IconProps) {
  return <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M3 9h18M3 14h18M9 4v16M15 4v16" /></Svg>;
}
/** 形状库 */
export function IconShapes(p: IconProps) {
  return <Svg {...p}><rect x="3" y="12" width="9" height="9" rx="1.5" /><circle cx="16.5" cy="16.5" r="4.5" /><path d="M7.5 3L12 10H3z" /></Svg>;
}
/** 图表 */
export function IconChart(p: IconProps) {
  return <Svg {...p}><path d="M4 20V4M4 20h16" /><rect x="7" y="11" width="3" height="6" rx="0.5" /><rect x="12" y="7" width="3" height="10" rx="0.5" /><rect x="17" y="13" width="3" height="4" rx="0.5" /></Svg>;
}
/** 关系图 */
export function IconSmartArt(p: IconProps) {
  return <Svg {...p}><rect x="9" y="3" width="6" height="4" rx="1" /><rect x="2" y="17" width="6" height="4" rx="1" /><rect x="16" y="17" width="6" height="4" rx="1" /><path d="M12 7v5M5 17v-3a2 2 0 012-2h10a2 2 0 012 2v3" /></Svg>;
}
/** 媒体 */
export function IconMedia(p: IconProps) {
  return <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9l5 3-5 3z" /></Svg>;
}
/** 版式 */
export function IconLayout(p: IconProps) {
  return <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11" /></Svg>;
}
/** 撤销 */
export function IconUndo(p: IconProps) {
  return <Svg {...p}><path d="M4 11h10a5 5 0 010 10" /><path d="M8 7l-4 4 4 4" /></Svg>;
}
/** 重做 */
export function IconRedo(p: IconProps) {
  return <Svg {...p}><path d="M20 11H10a5 5 0 000 10" /><path d="M16 7l4 4-4 4" /></Svg>;
}
/** 格式刷 */
export function IconFormatPainter(p: IconProps) {
  return <Svg {...p}><path d="M6 4h9v5H6z" /><path d="M9 9v6a3 3 0 006 0" /><path d="M12 18v3" /></Svg>;
}
/** 网格 */
export function IconGrid(p: IconProps) {
  return <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="1.5" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></Svg>;
}
/** 标尺 */
export function IconRuler(p: IconProps) {
  return <Svg {...p}><rect x="2" y="8" width="20" height="8" rx="1.5" /><path d="M7 8v3M12 8v4M17 8v3" /></Svg>;
}
/** 查找 */
export function IconFind(p: IconProps) {
  return <Svg {...p}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></Svg>;
}
/** 备注 */
export function IconNotes(p: IconProps) {
  return <Svg {...p}><path d="M5 4h14v16l-7-4-7 4z" /></Svg>;
}
/** 导出 */
export function IconExport(p: IconProps) {
  return <Svg {...p}><path d="M12 15V3M8 7l4-4 4 4" /><path d="M4 14v5a2 2 0 002 2h12a2 2 0 002-2v-5" /></Svg>;
}
/** 放映 */
export function IconPresent(p: IconProps) {
  return <Svg {...p}><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M10 9l5 2-5 2z" /><path d="M9 20h6" /></Svg>;
}
/** JSON 面板 */
export function IconJson(p: IconProps) {
  return <Svg {...p}><path d="M9 4H7a2 2 0 00-2 2v4a2 2 0 01-2 2 2 2 0 012 2v4a2 2 0 002 2h2" /><path d="M15 4h2a2 2 0 012 2v4a2 2 0 002 2 2 2 0 00-2 2v4a2 2 0 01-2 2h-2" /></Svg>;
}
/** 保存 */
export function IconSave(p: IconProps) {
  return <Svg {...p}><path d="M5 3h12l3 3v15H5z" /><path d="M8 3v6h8V3M8 21v-7h8v7" /></Svg>;
}
/** 打开 */
export function IconOpen(p: IconProps) {
  return <Svg {...p}><path d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></Svg>;
}
/** 打印 */
export function IconPrint(p: IconProps) {
  return <Svg {...p}><path d="M7 8V3h10v5" /><rect x="4" y="8" width="16" height="8" rx="1.5" /><path d="M7 14h10v7H7z" /></Svg>;
}
/** 导入 PPTX */
export function IconImport(p: IconProps) {
  return <Svg {...p}><path d="M12 3v12M8 11l4 4 4-4" /><path d="M4 17v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></Svg>;
}
/** 版式模板 */
export function IconTemplate(p: IconProps) {
  return <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 10v10" /></Svg>;
}
/** 导出 PPTX */
export function IconPptx(p: IconProps) {
  return <Svg {...p}><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" /><path d="M14 3v6h6M8 16h8M8 13h5" /></Svg>;
}
/** 文档 */
export function IconDoc(p: IconProps) {
  return <Svg {...p}><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h7" /></Svg>;
}
/** 新建 */
export function IconPlus(p: IconProps) {
  return <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
}
/** 菜单 */
export function IconMenu(p: IconProps) {
  return <Svg {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Svg>;
}
/** 属性面板 */
export function IconSliders(p: IconProps) {
  return <Svg {...p}><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none" /><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none" /><circle cx="8" cy="18" r="2" fill="currentColor" stroke="none" /></Svg>;
}
/** 帮助 */
export function IconHelp(p: IconProps) {
  return <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4" /><circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" /></Svg>;
}
