/**
 * APE · 内联 SVG 图标（WPS 风 Ribbon 用）。
 *
 * 统一 24×24 viewBox、stroke 1.5、currentColor、无填充，默认 18px。
 * 不引第三方图标库（核心承诺：零新增运行时依赖）。
 */
import type { ReactNode, SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number;
}

function Base({ size = 18, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** 插入文本 */
export function IconText(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M6 6h12" />
      <path d="M12 6v12" />
      <path d="M9.5 18h5" />
    </Base>
  );
}

/** 插入图形（矩形） */
export function IconShape(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4.5" y="5" width="15" height="14" rx="1.5" />
    </Base>
  );
}

/** 插入线条 */
export function IconLine(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M5 19 19 5" />
      <circle cx="5" cy="19" r="1.2" />
      <circle cx="19" cy="5" r="1.2" />
    </Base>
  );
}

/** 插入图片 */
export function IconImage(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m4 17 5-5 4 4 2.5-2.5L20 18" />
    </Base>
  );
}

/** 插入表格 */
export function IconTable(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15" />
    </Base>
  );
}

/** 形状库 */
export function IconShapes(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="10" width="9" height="9" rx="1.5" />
      <circle cx="16" cy="8.5" r="4.5" />
    </Base>
  );
}

/** 图表 */
export function IconChart(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 19.5h16" />
      <rect x="6" y="12" width="3" height="6" />
      <rect x="10.5" y="8" width="3" height="10" />
      <rect x="15" y="10.5" width="3" height="7.5" />
    </Base>
  );
}

/** 关系图（SmartArt） */
export function IconSmartArt(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="6" height="5" rx="1" />
      <rect x="14.5" y="4.5" width="6" height="5" rx="1" />
      <rect x="9" y="15" width="6" height="5" rx="1" />
      <path d="M6.5 9.5v3h11v-3M12 12.5V15" />
    </Base>
  );
}

/** 媒体（视频/音频） */
export function IconMedia(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="5" width="17" height="14" rx="1.5" />
      <path d="m10 9 5 3-5 3z" />
    </Base>
  );
}

/** 版式 */
export function IconLayout(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17M9.5 9.5v10" />
    </Base>
  );
}

/** 撤销 */
export function IconUndo(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 6 6v1" />
    </Base>
  );
}

/** 重做 */
export function IconRedo(props: IconProps) {
  return (
    <Base {...props}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0-6 6v1" />
    </Base>
  );
}

/** 格式刷 */
export function IconFormatPainter(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4" y="4.5" width="16" height="5" rx="1" />
      <path d="M12 9.5v3" />
      <rect x="9" y="12.5" width="6" height="4" rx="1" />
      <path d="M12 16.5v3" />
    </Base>
  );
}

/** 网格 */
export function IconGrid(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M4 9.33h16M4 14.66h16M9.33 4v16M14.66 4v16" />
    </Base>
  );
}

/** 标尺 */
export function IconRuler(props: IconProps) {
  return (
    <Base {...props}>
      <path d="m3.5 16 12.5-12.5 4.5 4.5L8 20.5z" />
      <path d="m8 11.5 2 2M11 8.5l2 2M14 5.5l2 2" />
    </Base>
  );
}

/** 查找 */
export function IconFind(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </Base>
  );
}

/** 备注 */
export function IconNotes(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M8 9h8M8 12.5h8M8 16h5" />
    </Base>
  );
}

/** 导出 */
export function IconExport(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 15V4" />
      <path d="m8 8 4-4 4 4" />
      <path d="M5 15v4h14v-4" />
    </Base>
  );
}

/** 放映 */
export function IconPresent(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3" y="4" width="18" height="12" rx="1.5" />
      <path d="m10 8 4.5 2.5L10 13z" />
      <path d="M8 20h8M12 16v4" />
    </Base>
  );
}

/** JSON */
export function IconJson(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M9 4c-2 0-2 2-2 4s0 3-2 4c2 1 2 2 2 4s0 4 2 4" />
      <path d="M15 4c2 0 2 2 2 4s0 3 2 4c-2 1-2 2-2 4s0 4-2 4" />
    </Base>
  );
}

/** 保存 */
export function IconSave(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 4v5h7V4" />
      <rect x="8" y="13" width="8" height="7" />
    </Base>
  );
}

/** 打开 */
export function IconOpen(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M3.5 7.5V19h15l2-8.5H8.5L6.5 7.5z" />
      <path d="M3.5 7.5V5.5h6l2 2h7v3" />
    </Base>
  );
}

/** 打印 */
export function IconPrint(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M7 8V4h10v4" />
      <rect x="4" y="8" width="16" height="8" rx="1" />
      <rect x="7" y="13" width="10" height="7" />
    </Base>
  );
}

/** 导入 */
export function IconImport(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 4v11" />
      <path d="m8 11 4 4 4-4" />
      <path d="M5 15v4h14v-4" />
    </Base>
  );
}

/** 模板 */
export function IconTemplate(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17" />
      <rect x="6.5" y="12" width="5" height="4.5" />
      <rect x="13.5" y="12" width="4" height="4.5" />
    </Base>
  );
}

/** PPTX（带 P 的文档） */
export function IconPptx(props: IconProps) {
  return (
    <Base {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
      <path d="M9 16V8h2.6a2.4 2.4 0 0 1 0 4.8H9" />
    </Base>
  );
}

/** 文档标签图标 */
export function IconDoc(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M6 3.5h8l4 4V20.5H6z" />
      <path d="M14 3.5v4h4" />
      <path d="M9 12h6M9 15.5h6" />
    </Base>
  );
}

/** 加号（新建标签） */
export function IconPlus(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M12 5v14M5 12h14" />
    </Base>
  );
}

/** 汉堡菜单（文件） */
export function IconMenu(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Base>
  );
}

/** WPS3-P1：滑块（右侧竖排栏「属性」） */
export function IconSliders(props: IconProps) {
  return (
    <Base {...props}>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="9" cy="6" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="7" cy="18" r="2" />
    </Base>
  );
}

/** WPS3-P1：问号圆圈（右侧竖排栏「帮助」） */
export function IconHelp(props: IconProps) {
  return (
    <Base {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.3 9.3a2.7 2.7 0 1 1 3.8 2.5c-.8.4-1.1.9-1.1 1.8" />
      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
    </Base>
  );
}
