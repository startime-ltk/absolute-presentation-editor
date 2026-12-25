/**
 * 文本属性：字号 / 行高 / 颜色 / 对齐 / 字重。
 * 从 Inspector.tsx 原样搬出（S8-A，纯搬家，DOM 结构与类名一字未改）。
 */

import type { TextNode, TextRun, Theme } from '../../model/types';
import { NumField, resolvePanelColor } from './NumField';
import { toSimplified, toTraditional } from '../../utils/zhConvert';
import { pinyinForText } from '../../utils/pinyin';

const ALIGN_OPTIONS: ReadonlyArray<{ value: TextNode['style']['align']; label: string }> = [
  { value: 'left', label: '左' },
  { value: 'center', label: '中' },
  { value: 'right', label: '右' },
];

export interface TextSectionProps {
  node: TextNode;
  theme: Theme;
  onStyle: (patch: Partial<TextNode['style']>) => void;
  onRuns?: (runs: TextRun[]) => void;
}

export default function TextSection({ node, theme, onStyle, onRuns }: TextSectionProps) {
  const mapRuns = (fn: (r: TextRun) => TextRun): void => {
    if (onRuns) onRuns(node.runs.map(fn));
  };
  const first = node.runs[0];
  return (
    <div className="insp-section">
      <div className="insp-title">文字</div>
      <div className="grid2">
        <NumField label="字号" value={node.style.size} min={1} onCommit={(v) => onStyle({ size: v })} />
        <NumField
          label="行高"
          value={node.style.lineHeight}
          min={0.5}
          decimals={2}
          onCommit={(v) => onStyle({ lineHeight: v })}
        />
      </div>

      <div className="field-row">
        <span className="field-label">颜色</span>
        <div className="color-field">
          <input
            type="color"
            className="color-input"
            aria-label="文字颜色"
            value={resolvePanelColor(node.style.color, theme)}
            onChange={(e) => onStyle({ color: e.target.value })}
          />
          <span className="mono" title={node.style.color}>
            {node.style.color}
          </span>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">对齐</span>
        <div className="seg-row">
          {ALIGN_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={node.style.align === opt.value ? 'seg seg--on' : 'seg'}
              onClick={() => onStyle({ align: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">字重</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.style.bold ? 'seg seg--on' : 'seg'}
            onClick={() => onStyle({ bold: !node.style.bold })}
          >
            粗体
          </button>
        </div>
      </div>

      {/* v3.6：富文本 / 段落深度（全部可选，旧文档兼容；新 data 名 data-text-ext） */}
      <div className="field-row" data-text-ext-section="true">
        <span className="field-label">字形</span>
        <div className="seg-row">
          <button type="button" className={node.style.bold ? 'seg seg--on' : 'seg'} data-text-ext="bold" onClick={() => onStyle({ bold: !node.style.bold })}>B</button>
          <button type="button" className={node.style.italic ? 'seg seg--on' : 'seg'} data-text-ext="italic" onClick={() => onStyle({ italic: !node.style.italic })}>I</button>
          <button type="button" className={node.style.underline ? 'seg seg--on' : 'seg'} data-text-ext="underline" onClick={() => onStyle({ underline: !node.style.underline })}>U</button>
          <button type="button" className={node.style.strike ? 'seg seg--on' : 'seg'} data-text-ext="strike" onClick={() => onStyle({ strike: !node.style.strike })}>S</button>
          <button type="button" className={node.style.superscript ? 'seg seg--on' : 'seg'} data-text-ext="superscript" onClick={() => onStyle({ superscript: !node.style.superscript, subscript: false })}>上标</button>
          <button type="button" className={node.style.subscript ? 'seg seg--on' : 'seg'} data-text-ext="subscript" onClick={() => onStyle({ subscript: !node.style.subscript, superscript: false })}>下标</button>
        </div>
      </div>

      <div className="field-row">
        <span className="field-label">段落</span>
        <div className="seg-row">
          <button type="button" className={node.style.bullet ? 'seg seg--on' : 'seg'} data-text-ext="bullet" onClick={() => onStyle({ bullet: !node.style.bullet, numbered: false })}>项目符号</button>
          <button type="button" className={node.style.numbered ? 'seg seg--on' : 'seg'} data-text-ext="numbered" onClick={() => onStyle({ numbered: !node.style.numbered, bullet: false })}>编号</button>
        </div>
      </div>

      <div className="grid2">
        <NumField label="缩进" value={node.style.indent ?? 0} min={0} onCommit={(v) => onStyle({ indent: v })} />
        <NumField label="字距" value={node.style.letterSpacing ?? 0} min={0} decimals={1} onCommit={(v) => onStyle({ letterSpacing: v })} />
        <NumField label="段前" value={node.style.spaceBefore ?? 0} min={0} onCommit={(v) => onStyle({ spaceBefore: v })} />
        <NumField label="段后" value={node.style.spaceAfter ?? 0} min={0} onCommit={(v) => onStyle({ spaceAfter: v })} />
      </div>

      <div className="field-row">
        <span className="field-label">字体</span>
        <input
          className="sel-input"
          data-text-ext="font-family"
          type="text"
          aria-label="字体族"
          placeholder="继承主题字体"
          value={node.style.fontFamily ?? ''}
          onChange={(e) => onStyle({ fontFamily: e.target.value || undefined })}
          onBlur={(e) => onStyle({ fontFamily: e.target.value.trim() || undefined })}
        />
      </div>
      <div className="field-row">
        <span className="field-label">简繁</span>
        <button type="button" className="seg" data-zh-convert="t" onClick={() => mapRuns((r) => ({ ...r, t: toTraditional(r.t) }))}>
          转繁体
        </button>
        <button type="button" className="seg" data-zh-convert="s" onClick={() => mapRuns((r) => ({ ...r, t: toSimplified(r.t) }))}>
          转简体
        </button>
      </div>
      <div className="field-row">
        <span className="field-label">拼音指南</span>
        <button type="button" className="seg" data-pinyin-apply="true" onClick={() => mapRuns((r) => ({ ...r, pinyin: pinyinForText(r.t) }))}>
          注音
        </button>
        <button type="button" className="seg" data-pinyin-clear="true" onClick={() => mapRuns((r) => ({ ...r, pinyin: undefined }))}>
          清除
        </button>
      </div>
      {node.runs.some((r) => r.pinyin && r.pinyin.some((p) => p.length > 0)) ? (
        <div className="field-row">
          <span className="field-label">修正</span>
          <input
            type="text"
            className="num-input"
            data-pinyin-edit="true"
            placeholder="逐字拼音，空格分隔（空位=不注音）"
            value={(node.runs[0]?.pinyin ?? []).join(' ')}
            onChange={(e) => {
              const parts = e.target.value.split(/\s+/);
              if (onRuns) onRuns(node.runs.map((r, ri) => (ri === 0 ? { ...r, pinyin: Array.from(r.t).map((_, ci) => parts[ci] ?? '') } : r)));
            }}
          />
        </div>
      ) : null}

      {/* v3.17.0：文本框自动适应 / 内边距 */}
      <div className="field-row" data-text-fit="true">
        <span className="field-label">自动适应</span>
        <div className="seg-row">
          <button
            type="button"
            className={node.style.autofit ? 'seg seg--on' : 'seg'}
            data-text-autofit="true"
            onClick={() => onStyle({ autofit: node.style.autofit ? undefined : true })}
          >
            {node.style.autofit ? '开' : '关'}
          </button>
        </div>
      </div>
      <div className="grid2">
        <NumField label="内边距" value={node.style.padding ?? 0} min={0} dataName="text-padding" onCommit={(v) => onStyle({ padding: v })} />
      </div>
      <div className="grid2">
        <NumField label="分栏" value={node.style.columns ?? 1} min={1} dataName="text-columns" onCommit={(v) => onStyle({ columns: v >= 2 ? Math.min(6, Math.round(v)) : undefined })} />
      </div>

      {/* v3.19.0：文字效果 —— 渐变 / 描边（折叠，不占面板高度） */}
      <details className="anim-ext-details" data-text-effects="true">
        <summary className="insp-title">文字效果</summary>
        <div className="field-row">
          <span className="field-label">艺术字</span>
          <button type="button" className="seg" data-wordart="gradient" onClick={() => mapRuns((r) => ({ ...r, gradient: ['@accent', '@muted'] }))}>
            渐变
          </button>
          <button type="button" className="seg" data-wordart="outline" onClick={() => mapRuns((r) => ({ ...r, stroke: '@text', strokeWidth: 1 }))}>
            描边
          </button>
        </div>
        <div className="field-row">
          <span className="field-label">渐变</span>
          <div className="seg-row">
            <button
              type="button"
              className={first?.gradient ? 'seg seg--on' : 'seg'}
              data-text-gradient-toggle="true"
              onClick={() => mapRuns((r) => (r.gradient ? { ...r, gradient: undefined } : { ...r, gradient: ['@accent', '@muted'] }))}
            >
              {first?.gradient ? '开' : '关'}
            </button>
          </div>
          {first?.gradient ? (
            <div className="color-field">
              <input
                type="color"
                className="color-input"
                data-text-gradient-from="true"
                aria-label="渐变起始色"
                value={resolvePanelColor(first.gradient[0], theme)}
                onChange={(e) => mapRuns((r) => ({ ...r, gradient: [e.target.value, r.gradient?.[1] ?? '@muted'] }))}
              />
              <input
                type="color"
                className="color-input"
                data-text-gradient-to="true"
                aria-label="渐变结束色"
                value={resolvePanelColor(first.gradient[1], theme)}
                onChange={(e) => mapRuns((r) => ({ ...r, gradient: [r.gradient?.[0] ?? '@accent', e.target.value] }))}
              />
            </div>
          ) : null}
        </div>
        <div className="field-row">
          <span className="field-label">描边</span>
          <div className="seg-row">
            <button
              type="button"
              className={first?.stroke ? 'seg seg--on' : 'seg'}
              data-text-stroke-toggle="true"
              onClick={() => mapRuns((r) => (r.stroke ? { ...r, stroke: undefined, strokeWidth: undefined } : { ...r, stroke: '@text', strokeWidth: 1 }))}
            >
              {first?.stroke ? '开' : '关'}
            </button>
          </div>
          {first?.stroke ? (
            <input
              type="color"
              className="color-input"
              data-text-stroke-color="true"
              aria-label="描边颜色"
              value={resolvePanelColor(first.stroke, theme)}
              onChange={(e) => mapRuns((r) => ({ ...r, stroke: e.target.value }))}
            />
          ) : null}
        </div>
      </details>
    </div>
  );
}
