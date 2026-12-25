/**
 * v3.26.10：导出 GIF —— gifenc 封装（纯 JS，无原生依赖）。
 * 输入：每帧的 RGBA 像素（宽*高*4）。输出：GIF89a 字节。
 */
import * as gifencNS from 'gifenc';

export interface GifFrame {
  width: number;
  height: number;
  /** RGBA，length = width * height * 4。 */
  rgba: Uint8Array;
}

interface GifEncApi {
  GIFEncoder: (opts?: Record<string, unknown>) => {
    writeFrame: (index: Uint8Array, width: number, height: number, opts?: Record<string, unknown>) => void;
    finish: () => void;
    bytes: () => Uint8Array;
  };
  quantize: (rgba: Uint8Array | Uint8ClampedArray, maxColors: number, opts?: Record<string, unknown>) => number[][];
  applyPalette: (rgba: Uint8Array | Uint8ClampedArray, palette: number[][], format?: string) => Uint8Array;
}

/** Node（CJS 默认导出）与 Vite（ESM 命名导出）都能用。 */
const gifApi = ((gifencNS as unknown as { default?: GifEncApi }).default ?? (gifencNS as unknown as GifEncApi)) as GifEncApi;

export const encodeGif = (frames: GifFrame[], delayMs = 800): Uint8Array => {
  const gif = gifApi.GIFEncoder();
  for (const f of frames) {
    const palette = gifApi.quantize(f.rgba, 256);
    const index = gifApi.applyPalette(f.rgba, palette);
    gif.writeFrame(index, f.width, f.height, { palette, delay: delayMs });
  }
  gif.finish();
  return gif.bytes();
};
