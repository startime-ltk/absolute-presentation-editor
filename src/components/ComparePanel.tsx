/**
 * v3.15.0：审阅对比 —— 两页文本与结构差异（固定浮层，参照 SpellcheckPanel）。
 *
 * 只读：compareSlides 现算，不写文档、不进撤销栈。点差异行 → 切到对应页。
 * Esc / × 关闭；开合状态由 App 本地 state 持有。
 *
 * v3.16.0：两文档对比 —— 选一个 .ape 文件，compareDocs 逐页对当前文档比对。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { compareDocs, compareSlides } from '../model/compare';
import { normalizeDoc } from '../model/serialize';
import type { Doc } from '../model/types';
import { useDocStore } from '../store/docStore';
import { useFocusTrap } from '../utils/focusTrap';

export interface ComparePanelProps {
  onClose: () => void;
}

const KIND_LABEL: Record<string, string> = {
  changed: '变更',
  added: '新增',
  removed: '删除',
};

export default function ComparePanel({ onClose }: ComparePanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(panelRef, true, false);
  const doc = useDocStore((s) => s.doc);
  const setCurrentSlide = useDocStore((s) => s.setCurrentSlide);
  const slides = doc.slides;

  // v3.15.0：默认 A=第 1 页、B=第 2 页（不足两页则同页）。
  const [aIdx, setAIdx] = useState(0);
  const [bIdx, setBIdx] = useState(slides.length > 1 ? 1 : 0);

  // v3.16.0：外部 .ape 文档
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [otherDoc, setOtherDoc] = useState<Doc | null>(null);
  const [otherName, setOtherName] = useState('');
  const [otherErr, setOtherErr] = useState('');

  const pickOther = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed.format !== 'ape-project') throw new Error('不是 APE 项目文件（format 不匹配）');
      const d = normalizeDoc(parsed.doc);
      if (!d.slides.length) throw new Error('文档没有页');
      setOtherDoc(d);
      setOtherName(file.name);
      setOtherErr('');
    } catch (e) {
      setOtherErr(e instanceof Error ? e.message : '读取失败');
      setOtherDoc(null);
    }
  };

  const docRows = useMemo(() => (otherDoc ? compareDocs(doc, otherDoc) : []), [doc, otherDoc]);

  // Esc 关闭（捕获阶段，先于放映 / 其他快捷键处理）。
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const ai = Math.min(aIdx, Math.max(0, slides.length - 1));
  const bi = Math.min(bIdx, Math.max(0, slides.length - 1));
  const rows = useMemo(
    () => compareSlides(slides[ai], slides[bi], ai, bi),
    [slides, ai, bi],
  );

  /** 页选项文案：第 N 页 + 首个文本节点前 10 字。 */
  const titleOf = (i: number): string => {
    const s = slides[i];
    if (!s) return '（无页）';
    const t = s.nodes.find((n) => n.type === 'text');
    const ext = t && t.type === 'text' ? (t.runs ?? []).map((r) => r.t).join('').slice(0, 10) : '';
    return ext ? `第 ${i + 1} 页：${ext}…` : `第 ${i + 1} 页（空白页）`;
  };

  return (
    <div className="compare-panel" data-compare-panel="true" role="dialog" aria-modal="true" aria-label="页面对比" ref={panelRef}>
      <div className="compare-panel-head">
        <span className="compare-panel-title">页面对比</span>
        <button
          type="button"
          className="compare-close"
          data-compare-close="true"
          aria-label="关闭页面对比"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div className="compare-picker">
        <select
          className="num-input"
          data-compare-a="true"
          aria-label="对比页 A"
          value={ai}
          onChange={(e) => setAIdx(Number(e.target.value))}
        >
          {slides.map((_, i) => (
            <option key={i} value={i}>{titleOf(i)}</option>
          ))}
        </select>
        <span className="compare-vs">vs</span>
        <select
          className="num-input"
          data-compare-b="true"
          aria-label="对比页 B"
          value={bi}
          onChange={(e) => setBIdx(Number(e.target.value))}
        >
          {slides.map((_, i) => (
            <option key={i} value={i}>{titleOf(i)}</option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <div className="compare-empty" data-compare-empty="true">两页内容一致</div>
      ) : (
        <div className="compare-list" data-compare-list="true">
          {rows.map((row, i) => (
            <button
              key={i}
              type="button"
              className="compare-row"
              data-compare-row="true"
              onClick={() => setCurrentSlide(slides[row.slideIndex].id)}
            >
              <span className="compare-badge" data-kind={row.kind}>{KIND_LABEL[row.kind] ?? row.kind}</span>
              <span className="compare-type">{row.nodeType}</span>
              <span className="compare-text" title={row.text ?? ''}>{row.text ?? ''}</span>
            </button>
          ))}
        </div>
      )}

      {/* v3.16.0：两文档对比 —— 选 .ape 文件 */}
      <div className="compare-doc-row">
        <button
          type="button"
          className="compare-doc-btn"
          data-compare-file-btn="true"
          onClick={() => fileRef.current?.click()}
        >
          选择 .ape 文件对比…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".ape,application/json"
          data-compare-file-input="true"
          style={{ display: 'none' }}
          onChange={pickOther}
        />
      </div>
      {otherErr ? (
        <div className="compare-empty" data-compare-doc-error="true">{otherErr}</div>
      ) : null}
      {otherDoc ? (
        <>
          <div className="compare-doc-name" data-compare-doc-name="true">
            {otherName} · {otherDoc.slides.length} 页 vs 当前 {slides.length} 页
          </div>
          {docRows.length === 0 ? (
            <div className="compare-empty" data-compare-doc-empty="true">两文档一致</div>
          ) : (
            <div className="compare-list" data-compare-doc-list="true">
              {docRows.map((row, i) => (
                <button
                  key={i}
                  type="button"
                  className="compare-row"
                  data-compare-doc-row="true"
                  onClick={() => setCurrentSlide(slides[Math.min(row.slideIndex, slides.length - 1)].id)}
                >
                  <span className="compare-badge" data-kind={row.kind}>{KIND_LABEL[row.kind] ?? row.kind}</span>
                  <span className="compare-type">P{row.slideIndex + 1} {row.nodeType}</span>
                  <span className="compare-text" title={row.text ?? ''}>{row.text ?? ''}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
