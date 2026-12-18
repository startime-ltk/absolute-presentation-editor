/**
 * 媒体属性（GAP1D）：src 输入 / 选择文件 / autoplay·loop·controls 开关 / 封面。
 *
 * 媒体字段不在 ops.NodePatch 的交集里（ops.ts 本轮不可改，assertNode 也不认 media），
 * 所以每次编辑都由 Inspector 用「整文档替换 + 恢复当前页」的回调写回 —— 同 GAP1B 的图表。
 * 文件选择用 FileReader 读成 data URL（写法参照 src/utils/image.ts 的 readAsDataUrl）。
 */

import { useRef, useState } from 'react';
import type { MediaNode } from '../../model/types';

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });

export interface MediaSectionProps {
  node: MediaNode;
  onPatch: (patch: Partial<MediaNode>) => void;
}

export default function MediaSection({ node, onPatch }: MediaSectionProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const src = await readAsDataUrl(file);
      onPatch({ src });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '媒体文件读取失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="insp-section" data-media-section="true">
      <div className="insp-title">媒体</div>
      <div className="field-row">
        <span className="field-label">类型</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.media === 'video' ? 'seg seg--on' : 'seg'}
            data-media-type="video"
            onClick={() => onPatch({ media: 'video' })}
          >
            视频
          </button>
          <button
            type="button"
            className={node.media === 'audio' ? 'seg seg--on' : 'seg'}
            data-media-type="audio"
            onClick={() => onPatch({ media: 'audio' })}
          >
            音频
          </button>
        </div>
      </div>
      <div className="field-row" style={{ alignItems: 'flex-start' }}>
        <span className="field-label" style={{ paddingTop: 4 }}>地址</span>
        <input
          className="media-src-input"
          data-media-src="true"
          aria-label="媒体地址（data URL 或 http(s) URL）"
          type="text"
          spellCheck={false}
          value={node.src}
          placeholder="data URL 或 http(s) URL"
          onChange={(e) => onPatch({ src: e.target.value })}
        />
      </div>
      <div className="field-row">
        <span className="field-label">文件</span>
        <button type="button" className="seg" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? '读取中…' : '选择文件'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="video/*,audio/*"
          data-media-file="true"
          style={{ display: 'none' }}
          onChange={pick}
        />
      </div>
      <div className="field-row">
        <span className="field-label">播放</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.autoplay ? 'seg seg--on' : 'seg'}
            data-media-autoplay={node.autoplay ? 'on' : 'off'}
            onClick={() => onPatch({ autoplay: !node.autoplay })}
          >
            自动播放
          </button>
          <button
            type="button"
            className={node.loop ? 'seg seg--on' : 'seg'}
            data-media-loop={node.loop ? 'on' : 'off'}
            onClick={() => onPatch({ loop: !node.loop })}
          >
            循环
          </button>
          <button
            type="button"
            className={node.controls !== false ? 'seg seg--on' : 'seg'}
            data-media-controls={node.controls !== false ? 'on' : 'off'}
            onClick={() => onPatch({ controls: node.controls === false })}
          >
            控件
          </button>
        </div>
      </div>
      {node.media === 'video' ? (
        <div className="field-row" style={{ alignItems: 'flex-start' }}>
          <span className="field-label" style={{ paddingTop: 4 }}>封面</span>
          <input
            className="media-src-input"
            data-media-poster="true"
            aria-label="视频封面（data URL，可选）"
            type="text"
            spellCheck={false}
            value={node.poster ?? ''}
            placeholder="视频封面 data URL（可选）"
            onChange={(e) => onPatch({ poster: e.target.value.length > 0 ? e.target.value : undefined })}
          />
        </div>
      ) : null}
      <div className="insp-note">原生 &lt;{node.media}&gt; · 空地址显示占位框 · 控件默认开</div>
    </div>
  );
}
