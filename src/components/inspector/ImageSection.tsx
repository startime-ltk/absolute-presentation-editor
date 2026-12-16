/**
 * 图片属性：填充方式（cover / contain）/ 换一张 / 数据量。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家）。
 */

import { useRef, useState } from 'react';
import type { ImageNode, Theme } from '../../model/types';
import type { NodePatch } from '../../model/ops';
import { fileToDataUrl } from '../../utils/image';

export interface ImageSectionProps {
  node: ImageNode;
  theme: Theme;
  onPatch: (patch: NodePatch) => void;
}

export default function ImageSection({ node, theme, onPatch }: ImageSectionProps) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const replace = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const img = await fileToDataUrl(file);
      onPatch({ src: img.src });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : '图片替换失败');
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
    </div>
  );
}
