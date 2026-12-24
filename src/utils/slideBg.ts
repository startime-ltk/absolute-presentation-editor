/**
 * v3.26.0：幻灯片背景 CSS 统一解析（纯文本 → 可直接给 CSS background）。
 * 优先级：bgGradient（渐变）> bgImage（图片）> bg（纯色）> 主题 bg。
 */
import type { Slide, Theme } from '../model/types';

const resolve = (value: string, theme: Theme): string => {
  if (typeof value !== 'string' || value.length === 0) return theme.colors.text;
  if (value.charAt(0) !== '@') return value;
  const key = value.slice(1);
  const palette = theme.colors as unknown as Record<string, string | undefined>;
  const hit = palette[key];
  return typeof hit === 'string' && hit.length > 0 ? hit : theme.colors.text;
};

export const slideBgCss = (slide: Slide | undefined | null, theme: Theme): string => {
  if (slide && Array.isArray(slide.bgGradient) && slide.bgGradient.length === 2) {
    return `linear-gradient(135deg, ${resolve(slide.bgGradient[0], theme)}, ${resolve(slide.bgGradient[1], theme)})`;
  }
  if (slide && typeof slide.bgImage === 'string' && slide.bgImage.length > 0) {
    return `url(${JSON.stringify(slide.bgImage)}) center / cover no-repeat`;
  }
  if (slide && slide.bg) return resolve(slide.bg, theme);
  return theme.colors.bg;
};
