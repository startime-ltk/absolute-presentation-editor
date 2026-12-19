/**
 * APE · 生图图标集（2026-12-19）。
 *
 * 由 workbuddy 生图（hunyuan-image-alpha）生成的两套暖纸风线性图标集裁切而来：
 *   - sheet1（6×4，24 个）：text / image / shapes / line / table / chart / smartart / media /
 *     notes / undo / redo / format-painter / grid / ruler / find / doc / export / present /
 *     save / open / print / import / template / help
 *   - sheet4（3×2，6 个）：layout / json / pptx / plus / menu / sliders
 * 统一 64×64 透明 PNG，接口仍为 <IconX size={16} />（默认 18）。
 * 暗色主题下由 CSS 滤镜（html[data-ui-theme='dark'] .ape-icon-img）反相适配。
 * 不引第三方图标库（核心承诺：零新增运行时依赖）。
 */
import type { CSSProperties } from 'react';
import iconText from '../assets/icons/text.png';
import iconImage from '../assets/icons/image.png';
import iconShapes from '../assets/icons/shapes.png';
import iconLine from '../assets/icons/line.png';
import iconTable from '../assets/icons/table.png';
import iconChart from '../assets/icons/chart.png';
import iconSmartArt from '../assets/icons/smartart.png';
import iconMedia from '../assets/icons/media.png';
import iconNotes from '../assets/icons/notes.png';
import iconUndo from '../assets/icons/undo.png';
import iconRedo from '../assets/icons/redo.png';
import iconFormatPainter from '../assets/icons/format-painter.png';
import iconGrid from '../assets/icons/grid.png';
import iconRuler from '../assets/icons/ruler.png';
import iconFind from '../assets/icons/find.png';
import iconDoc from '../assets/icons/doc.png';
import iconExport from '../assets/icons/export.png';
import iconPresent from '../assets/icons/present.png';
import iconSave from '../assets/icons/save.png';
import iconOpen from '../assets/icons/open.png';
import iconPrint from '../assets/icons/print.png';
import iconImport from '../assets/icons/import.png';
import iconTemplate from '../assets/icons/template.png';
import iconHelp from '../assets/icons/help.png';
import iconLayout from '../assets/icons/layout.png';
import iconJson from '../assets/icons/json.png';
import iconPptx from '../assets/icons/pptx.png';
import iconPlus from '../assets/icons/plus.png';
import iconMenu from '../assets/icons/menu.png';
import iconSliders from '../assets/icons/sliders.png';

export interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Img({ src, size = 18, className, style }: IconProps & { src: string }) {
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={className === undefined ? 'ape-icon-img' : `ape-icon-img ${className}`}
      style={style}
    />
  );
}

/** 插入文本 */
export function IconText(props: IconProps) {
  return <Img src={iconText} {...props} />;
}

/** 插入图形（单形状） */
export function IconShape(props: IconProps) {
  return <Img src={iconShapes} {...props} />;
}

/** 插入线条 */
export function IconLine(props: IconProps) {
  return <Img src={iconLine} {...props} />;
}

/** 插入图片 */
export function IconImage(props: IconProps) {
  return <Img src={iconImage} {...props} />;
}

/** 插入表格 */
export function IconTable(props: IconProps) {
  return <Img src={iconTable} {...props} />;
}

/** 形状库 */
export function IconShapes(props: IconProps) {
  return <Img src={iconShapes} {...props} />;
}

/** 图表 */
export function IconChart(props: IconProps) {
  return <Img src={iconChart} {...props} />;
}

/** 关系图（SmartArt 近似） */
export function IconSmartArt(props: IconProps) {
  return <Img src={iconSmartArt} {...props} />;
}

/** 媒体（音视频） */
export function IconMedia(props: IconProps) {
  return <Img src={iconMedia} {...props} />;
}

/** 版式 */
export function IconLayout(props: IconProps) {
  return <Img src={iconLayout} {...props} />;
}

/** 撤销 */
export function IconUndo(props: IconProps) {
  return <Img src={iconUndo} {...props} />;
}

/** 重做 */
export function IconRedo(props: IconProps) {
  return <Img src={iconRedo} {...props} />;
}

/** 格式刷 */
export function IconFormatPainter(props: IconProps) {
  return <Img src={iconFormatPainter} {...props} />;
}

/** 网格 */
export function IconGrid(props: IconProps) {
  return <Img src={iconGrid} {...props} />;
}

/** 标尺 */
export function IconRuler(props: IconProps) {
  return <Img src={iconRuler} {...props} />;
}

/** 查找 */
export function IconFind(props: IconProps) {
  return <Img src={iconFind} {...props} />;
}

/** 备注 */
export function IconNotes(props: IconProps) {
  return <Img src={iconNotes} {...props} />;
}

/** 导出 */
export function IconExport(props: IconProps) {
  return <Img src={iconExport} {...props} />;
}

/** 放映 */
export function IconPresent(props: IconProps) {
  return <Img src={iconPresent} {...props} />;
}

/** JSON 面板 */
export function IconJson(props: IconProps) {
  return <Img src={iconJson} {...props} />;
}

/** 保存 */
export function IconSave(props: IconProps) {
  return <Img src={iconSave} {...props} />;
}

/** 打开 */
export function IconOpen(props: IconProps) {
  return <Img src={iconOpen} {...props} />;
}

/** 打印 */
export function IconPrint(props: IconProps) {
  return <Img src={iconPrint} {...props} />;
}

/** 导入 PPTX */
export function IconImport(props: IconProps) {
  return <Img src={iconImport} {...props} />;
}

/** 版式模板 */
export function IconTemplate(props: IconProps) {
  return <Img src={iconTemplate} {...props} />;
}

/** 导出 PPTX */
export function IconPptx(props: IconProps) {
  return <Img src={iconPptx} {...props} />;
}

/** 文档 */
export function IconDoc(props: IconProps) {
  return <Img src={iconDoc} {...props} />;
}

/** 新建（加号） */
export function IconPlus(props: IconProps) {
  return <Img src={iconPlus} {...props} />;
}

/** 菜单 */
export function IconMenu(props: IconProps) {
  return <Img src={iconMenu} {...props} />;
}

/** 属性面板（滑杆） */
export function IconSliders(props: IconProps) {
  return <Img src={iconSliders} {...props} />;
}

/** 帮助 */
export function IconHelp(props: IconProps) {
  return <Img src={iconHelp} {...props} />;
}
