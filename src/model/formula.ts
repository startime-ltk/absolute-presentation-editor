/**
 * v3.14.0：表格单元格公式求值（纯函数、零依赖、离线）。
 *
 * 支持：
 * - 四则运算与括号：=A1+B1*2、(A1+B1)/2
 * - 单元格引用：A1 .. Z999（列字母不区分大小写）
 * - 函数：SUM / AVERAGE / MAX / MIN / COUNT，参数支持区域 A1:B3 或逗号分隔
 * - 循环引用保护：访问栈超出深度或重复即返回 #CYCLE
 *
 * 结果只写进 cell.t（显示文本），cell.formula 保留原始公式供再编辑。
 * 非法公式返回 #ERROR，不抛异常、不破坏文档。
 */

import type { TableCell } from './types';

export interface FormulaResult {
  ok: boolean;
  value: number;
  display: string;
  error?: 'ERROR' | 'CYCLE';
}

const REF_RE = /^([A-Z]+)(\d+)$/i;
const RANGE_RE = /^([A-Z]+\d+):([A-Z]+\d+)/i;

const colIndex = (letters: string): number => {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

const parseRef = (ref: string, cols: number): number => {
  const m = REF_RE.exec(ref.trim());
  if (!m) return -1;
  const c = colIndex(m[1]);
  const r = Number(m[2]) - 1;
  if (c < 0 || c >= cols || r < 0) return -1;
  return r * cols + c;
};

/** 把数字格式化成简洁显示文本（最多 4 位小数，去尾零）。 */
export const formatFormulaValue = (v: number): string => {
  if (!Number.isFinite(v)) return '#ERROR';
  const s = String(Math.round(v * 10000) / 10000);
  return s === '-0' ? '0' : s;
};

const evalExpr = (
  src: string,
  cells: TableCell[],
  cols: number,
  seen: Set<number>,
): number => {
  let pos = 0;
  const skip = () => { while (pos < src.length && /\s/.test(src[pos])) pos += 1; };

  const primary = (): number => {
    skip();
    if (src[pos] === '-') { pos += 1; return -primary(); }
    if (src[pos] === '+') { pos += 1; return primary(); }
    if (src[pos] === '(') {
      pos += 1;
      const v = expr();
      skip();
      if (src[pos] !== ')') throw new Error('missing )');
      pos += 1;
      return v;
    }
    // 函数：SUM(...) / AVERAGE(...) / MAX(...) / MIN(...) / COUNT(...)
    const fn = /^([A-Z]+)\s*\(/i.exec(src.slice(pos));
    if (fn) {
      const name = fn[1].toUpperCase();
      if (!['SUM', 'AVERAGE', 'MAX', 'MIN', 'COUNT'].includes(name)) throw new Error('unknown fn');
      pos += fn[0].length;
      const args: number[] = [];
      for (;;) {
        skip();
        const range = RANGE_RE.exec(src.slice(pos));
        if (range) {
          pos += range[0].length;
          const a = parseRef(range[1], cols);
          const b = parseRef(range[2], cols);
          if (a < 0 || b < 0) throw new Error('bad range');
          const r0 = Math.min(Math.floor(a / cols), Math.floor(b / cols));
          const r1 = Math.max(Math.floor(a / cols), Math.floor(b / cols));
          const c0 = Math.min(a % cols, b % cols);
          const c1 = Math.max(a % cols, b % cols);
          for (let r = r0; r <= r1; r += 1) {
            for (let c = c0; c <= c1; c += 1) {
              const idx = r * cols + c;
              if (idx < cells.length) args.push(cellValue(idx, cells, cols, seen));
            }
          }
        } else {
          args.push(expr());
        }
        skip();
        if (src[pos] === ',') { pos += 1; continue; }
        if (src[pos] === ')') { pos += 1; break; }
        throw new Error('bad args');
      }
      if (name === 'COUNT') return args.length;
      if (args.length === 0) return 0;
      if (name === 'SUM') return args.reduce((a, b) => a + b, 0);
      if (name === 'AVERAGE') return args.reduce((a, b) => a + b, 0) / args.length;
      if (name === 'MAX') return Math.max(...args);
      return Math.min(...args);
    }
    // 数字
    const num = /^\d+(?:\.\d+)?/.exec(src.slice(pos));
    if (num) { pos += num[0].length; return Number(num[0]); }
    // 单元格引用
    const ref = /^[A-Z]+\d+/i.exec(src.slice(pos));
    if (ref) {
      pos += ref[0].length;
      const idx = parseRef(ref[0], cols);
      if (idx < 0) throw new Error('bad ref');
      return cellValue(idx, cells, cols, seen);
    }
    throw new Error('bad token');
  };

  const term = (): number => {
    let v = primary();
    for (;;) {
      skip();
      if (src[pos] === '*') { pos += 1; v *= primary(); }
      else if (src[pos] === '/') { pos += 1; const d = primary(); if (d === 0) throw new Error('div0'); v /= d; }
      else break;
    }
    return v;
  };

  const expr = (): number => {
    let v = term();
    for (;;) {
      skip();
      if (src[pos] === '+') { pos += 1; v += term(); }
      else if (src[pos] === '-') { pos += 1; v -= term(); }
      else break;
    }
    return v;
  };

  const out = expr();
  skip();
  if (pos !== src.length) throw new Error('trailing');
  return out;
};

const cellValue = (idx: number, cells: TableCell[], cols: number, seen: Set<number>): number => {
  if (seen.has(idx) || seen.size > 64) throw new Error('cycle');
  const cell = cells[idx];
  if (!cell) return 0;
  const raw = cell.t.trim().replace(/,/g, '');
  if (cell.formula && cell.formula.trim().startsWith('=')) {
    const next = new Set(seen);
    next.add(idx);
    return evalExpr(cell.formula.trim().slice(1), cells, cols, next);
  }
  if (raw === '' || raw.startsWith('#')) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};

export const evalCellFormula = (formula: string, cells: TableCell[], cols: number): FormulaResult => {
  const src = formula.trim();
  if (!src.startsWith('=')) return { ok: false, value: 0, display: '#ERROR', error: 'ERROR' };
  try {
    const value = evalExpr(src.slice(1), cells, cols, new Set());
    return { ok: true, value, display: formatFormulaValue(value) };
  } catch (e) {
    const cycle = e instanceof Error && e.message === 'cycle';
    return { ok: false, value: 0, display: cycle ? '#CYCLE' : '#ERROR', error: cycle ? 'CYCLE' : 'ERROR' };
  }
};

/** 0 基列号 → A、B … AA 的列字母。 */
const colName = (c: number): string => {
  let n = c + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/**
 * v3.16.0：公式引用的单元格下标（去重、出现顺序）。
 * 用于「引用着色」——当前格是公式时，把它引用的格子标出来。
 * 区域 A1:B3 展开为矩形内全部格；越界引用忽略。
 */
export const formulaRefs = (formula: string, cols: number): number[] => {
  const src = formula.trim();
  if (!src.startsWith('=')) return [];
  const out: number[] = [];
  const seen = new Set<number>();
  const re = /([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const c1 = colIndex(m[1]);
    const r1 = Number(m[2]) - 1;
    if (m[3] !== undefined) {
      const c2 = colIndex(m[3]);
      const r2 = Number(m[4]) - 1;
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r += 1) {
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c += 1) {
          const idx = r * cols + c;
          if (idx >= 0 && !seen.has(idx)) { seen.add(idx); out.push(idx); }
        }
      }
    } else {
      const idx = r1 * cols + c1;
      if (idx >= 0 && c1 < cols && r1 >= 0 && !seen.has(idx)) { seen.add(idx); out.push(idx); }
    }
  }
  return out;
};

/** v3.16.0：把公式里的相对引用按 (dr,dc) 平移 —— 复制公式到相邻单元格时用。 */
export const shiftFormulaRefs = (formula: string, dr: number, dc: number): string => {
  const src = formula.trim();
  if (!src.startsWith('=')) return formula;
  return src.replace(/([A-Z]+)(\d+)/gi, (_all: string, letters: string, digits: string) => {
    const c = colIndex(letters) + dc;
    const r = Number(digits) + dr;
    if (c < 0 || r < 1) return _all;
    return `${colName(c)}${r}`;
  });
};
