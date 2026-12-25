/**
 * 图片属性：填充方式（cover / contain）/ 换一张 / 裁剪 / 数据量。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）；S11 增加「裁剪」入口。
 *
 * 裁剪对话框挂在这里（条件渲染）：它是 `position: fixed` 的全屏层，放哪都能盖住全屏，
 * 所以不需要改 `App.tsx` / `Canvas.tsx`（任务书第 4 节的建议做法）。
 */

import { useRef, useState } from 'react';
import type { ImageNode, Theme } from '../../model/types';
import type { NodePatch } from '../../model/ops';
import { NumField, resolvePanelColor } from './NumField';
import { fileToDataUrl } from '../../utils/image';
import { forgetOriginalSrc } from '../../utils/crop';
import ImageCropDialog from '../ImageCropDialog';
import type { CropResult } from '../ImageCropDialog';

/**
 * 是不是矢量图。
 * `utils/image.ts` 对 SVG 是原样保留 data URL 的，所以这里既能认出内嵌的 SVG，
 * 也能认出用户直接贴进来的 `.svg` 外链。矢量图不能裁剪（裁剪会把它栅格化）。
 */
const isSvgSrc = (src: string): boolean => src.startsWith('data:image/svg') || /\.svg(\?|#|$)/i.test(src);

export interface ImageSectionProps {
  node: ImageNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

export default function ImageSection({ node, theme, onPatch }: ImageSectionProps) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  /** 正在裁剪哪张图（记 id 而不是布尔：换选中对象时对话框自动收起，不会「串图」）。 */
  const [croppingId, setCroppingId] = useState<string | null>(null);

  const svg = isSvgSrc(node.src);
  const cropping = croppingId === node.id;

  const replace = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const img = await fileToDataUrl(file);
      // 换了一张图：旧的「原图缓存」必须作废，否则下次裁剪会拿上一张图当原图（S12-A4）。
      forgetOriginalSrc(node.id);
      onPatch({ src: img.src });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '图片替换失败');
    } finally {
      setBusy(false);
    }
  };

  /**
   * 应用裁剪结果：**一次 `onPatch` 同时写 src 与 box**。
   * 分两次（先 src 再 setBox）会占两步撤销栈，验收第 10 条（一步回退）会挂。
   */
  const applyCrop = (result: CropResult) => {
    setCroppingId(null);
    onPatch({ src: result.src, box: result.box });
  };

  /** v3.26.0：压缩图片 —— canvas 重编码（最长边≤1600，JPEG 0.6）；只有变轻了才替换。 */
  const compress = async () => {
    if (svg) return;
    setBusy(true);
    try {
      const img = new Image();
      img.src = node.src;
      await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * k));
      const h = Math.max(1, Math.round(img.height * k));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL('image/jpeg', 0.6);
      if (out.length < node.src.length) {
        forgetOriginalSrc(node.id);
        onPatch({ src: out });
      }
    } catch {
      /* 压缩失败：保持原图 */
    } finally {
      setBusy(false);
    }
  };

  /** v3.26.8：抠图（去背景）—— 从四边泛洪，和四角颜色相近的像素变透明。 */
  const cutout = async () => {
    if (svg) return;
    setBusy(true);
    try {
      const img = new Image();
      img.src = node.src;
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext('2d');
      if (!g) return;
      g.drawImage(img, 0, 0);
      const id = g.getImageData(0, 0, cv.width, cv.height);
      const d = id.data;
      const w = cv.width;
      const h = cv.height;
      const px = (x: number, y: number): [number, number, number, number] => {
        const i = (y * w + x) * 4;
        return [d[i], d[i + 1], d[i + 2], d[i + 3]];
      };
      const seeds = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
      const tol = 40 * 40 * 3;
      const near = (i: number): boolean => {
        const r = d[i * 4];
        const gg = d[i * 4 + 1];
        const b = d[i * 4 + 2];
        for (const s of seeds) {
          const dr = r - s[0];
          const dg = gg - s[1];
          const db = b - s[2];
          if (dr * dr + dg * dg + db * db <= tol) return true;
        }
        return false;
      };
      const seen = new Uint8Array(w * h);
      const stack: number[] = [0, w - 1, (h - 1) * w, h * w - 1];
      while (stack.length > 0) {
        const p = stack.pop() as number;
        if (p < 0 || p >= w * h || seen[p]) continue;
        seen[p] = 1;
        if (!near(p)) continue;
        d[p * 4 + 3] = 0;
        const x = p % w;
        const y = Math.floor(p / w);
        if (x > 0) stack.push(p - 1);
        if (x < w - 1) stack.push(p + 1);
        if (y > 0) stack.push(p - w);
        if (y < h - 1) stack.push(p + w);
      }
      g.putImageData(id, 0, 0);
      const out = cv.toDataURL('image/png');
      forgetOriginalSrc(node.id);
      onPatch({ src: out });
    } catch {
      /* 抠图失败：保持原图 */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="insp-section">
      <div className="insp-title">图片</div>
      <div className="field-row">
        <span className="field-label">填充</span>
        <select
          className="sel-input"
          value={node.fit}
          onChange={(e) => onPatch({ fit: e.target.value as ImageNode['fit'] })}
        >
          <option value="cover">裁切填满</option>
          <option value="contain">完整放入</option>
        </select>
      </div>
      <div className="field-row">
        <span className="field-label">操作</span>
        <button type="button" className="seg" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? '处理中…' : '换一张'}
        </button>
        <button
          type="button"
          className="seg"
          data-image-crop="true"
          disabled={svg}
          title={svg ? '矢量图不支持裁剪' : '拖框裁出想要的那一块'}
          onClick={() => setCroppingId(node.id)}
        >
          裁剪
        </button>
        <button
          type="button"
          className="seg"
          data-image-compress="true"
          disabled={svg || busy}
          title="重编码压缩（最长边 1600 / JPEG 60%）"
          onClick={() => void compress()}
        >
          压缩
        </button>
        <button
          type="button"
          className="seg"
          data-image-cutout="true"
          disabled={svg || busy}
          title="抠图（去背景）：从四边泛洪删除与四角相近的颜色"
          onClick={() => void cutout()}
        >
          抠图
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          style={{ display: 'none' }}
          onChange={replace}
        />
      </div>
      <div className="kv">
        <span className="kv-k">数据</span>
        <span className="kv-v">{Math.round(node.src.length / 1024)} KB</span>
      </div>
      <div className="kv">
        <span className="kv-k">主题</span>
        <span className="kv-v" style={{ color: theme.colors.muted }}>
          {node.src.startsWith('data:') ? '内嵌' : '外链'}
        </span>
      </div>

      {/* v3.6.4：图片调整（透明度 / 圆角），折叠不挤面板 */}
      <details className="anim-ext-details" data-image-adjust="true">
        <summary className="insp-title">图片调整</summary>
        <div className="grid2">
          <NumField label="透明度%" value={node.opacity === undefined ? 100 : Math.round(node.opacity * 100)} min={0} onCommit={(v) => onPatch({ opacity: Math.max(0, Math.min(100, v)) / 100 })} />
          <NumField label="圆角px" value={node.radius ?? 0} min={0} onCommit={(v) => onPatch({ radius: v })} />
        </div>
      </details>

      {/* v3.16.0：图片滤镜 / 边框 / 圆角预设 */}
      <details className="anim-ext-details" data-image-effects="true">
        <summary className="insp-title">滤镜 / 边框 / 圆角预设</summary>
        <div className="field-row">
          <span className="field-label">滤镜</span>
          <div className="seg-row">
            {([
              ['', '原图'], ['grayscale', '黑白'], ['sepia', '复古'],
              ['invert', '反相'], ['brighten', '提亮'], ['contrast', '对比'],
            ] as const).map(([key, label]) => (
              <button
                key={key || 'none'}
                type="button"
                className={(node.filter ?? '') === key ? 'seg seg--on' : 'seg'}
                data-image-filter={key || 'none'}
                onClick={() => onPatch({ filter: key === '' ? undefined : (key as ImageNode['filter']) })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <span className="field-label">边框</span>
          <div className="seg-row">
            {([0, 1, 3, 6] as const).map((w) => (
              <button
                key={w}
                type="button"
                className={(node.borderWidth ?? 0) === w ? 'seg seg--on' : 'seg'}
                data-image-border={w}
                onClick={() => onPatch({ borderWidth: w > 0 ? w : undefined })}
              >
                {w === 0 ? '无' : `${w}px`}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <span className="field-label">边框色</span>
          <input
            type="color"
            className="color-input"
            data-image-border-color="true"
            aria-label="图片边框颜色"
            value={resolvePanelColor(node.borderColor ?? '@accent', theme)}
            onChange={(e) => onPatch({ borderColor: e.target.value })}
          />
        </div>
        <div className="field-row">
          <span className="field-label">圆角</span>
          <div className="seg-row">
            {([0, 8, 16, 999] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={(node.radius ?? 0) === r ? 'seg seg--on' : 'seg'}
                data-image-radius={r}
                onClick={() => onPatch({ radius: r })}
              >
                {r === 0 ? '方角' : r === 999 ? '全圆' : `${r}px`}
              </button>
            ))}
          </div>
        </div>
      </details>

      {cropping ? (
        <ImageCropDialog node={node} onCancel={() => setCroppingId(null)} onConfirm={applyCrop} />
      ) : null}
    </div>
  );
}
