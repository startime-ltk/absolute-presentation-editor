/**
 * 图片导入：把用户选中的文件变成可直接放进 `<img src>` 的 data URL。
 *
 * 为什么要压：文档存进 localStorage（约 5MB 上限）。一张手机直出照片是 3—6MB，
 * 转 base64 再膨胀 33%，两三次就写不进去了，而且 `saveDoc` 失败是静默的。
 * 所以统一缩到长边 1600 以内，再用 WebP 质量 0.82 重编码。
 *
 * SVG 例外：它是矢量，缩了反而糊，直接原样读成 data URL。
 */

/** 长边上限（像素）。1600 够 1280 画布在高分屏上用了。 */
export const MAX_IMAGE_EDGE = 1600;
/** 重编码质量。0.82 在肉眼无感与体积之间。 */
export const IMAGE_QUALITY = 0.82;

export interface ImportedImage {
  /** 可直接用作 `<img src>` 的地址。 */
  src: string;
  /** 原始（或缩放后）宽高，用于按原比例算落位尺寸。 */
  w: number;
  h: number;
  /** 是否被压缩过，UI 可以据此提示。 */
  compressed: boolean;
}

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('这不是一张能解码的图片'));
    img.src = src;
  });

/** 按长边上限等比缩放，返回目标尺寸。放大的情况不处理（不把小图拉大）。 */
export const fitWithin = (w: number, h: number, maxEdge: number = MAX_IMAGE_EDGE) => {
  const longest = Math.max(w, h);
  if (longest <= maxEdge) return { w, h, scaled: false };
  const ratio = maxEdge / longest;
  return { w: Math.max(1, Math.round(w * ratio)), h: Math.max(1, Math.round(h * ratio)), scaled: true };
};

/**
 * 把 File 变成可用的 data URL。
 * 失败时抛错，由调用方提示用户——不要静默吞掉，否则用户不知道图为什么没进来。
 */
export async function fileToDataUrl(file: File): Promise<ImportedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('只支持图片文件（PNG / JPG / WebP / GIF / SVG）');
  }

  const raw = await readAsDataUrl(file);

  // SVG：矢量，原样用
  if (file.type === 'image/svg+xml') {
    const img = await loadImage(raw);
    return { src: raw, w: img.naturalWidth || 400, h: img.naturalHeight || 300, compressed: false };
  }

  const img = await loadImage(raw);
  const natural = { w: img.naturalWidth, h: img.naturalHeight };
  if (natural.w === 0 || natural.h === 0) {
    throw new Error('图片尺寸为 0，无法使用');
  }

  const target = fitWithin(natural.w, natural.h);

  const canvas = document.createElement('canvas');
  canvas.width = target.w;
  canvas.height = target.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 canvas，无法处理图片');
  ctx.drawImage(img, 0, 0, target.w, target.h);

  // 优先 WebP；个别浏览器会静默退回 PNG，那就用 JPEG 再试一次。
  let out = canvas.toDataURL('image/webp', IMAGE_QUALITY);
  if (out.startsWith('data:image/png') && file.type !== 'image/png') {
    out = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
  }

  // 压完反而更大（小图重编码会这样），就用原图。
  if (out.length >= raw.length) {
    return { src: raw, w: natural.w, h: natural.h, compressed: false };
  }

  return { src: out, w: target.w, h: target.h, compressed: target.scaled };
}

/** 按原比例算一个「落进画布、不超过 maxW / maxH」的盒子，并居中。 */
export function centeredBox(
  imgW: number,
  imgH: number,
  pageW: number,
  pageH: number,
  maxW = Math.round(pageW * 0.5),
  maxH = Math.round(pageH * 0.6),
) {
  const ratio = Math.min(maxW / imgW, maxH / imgH, 1);
  const w = Math.max(1, Math.round(imgW * ratio));
  const h = Math.max(1, Math.round(imgH * ratio));
  return { x: Math.round((pageW - w) / 2), y: Math.round((pageH - h) / 2), w, h };
}
