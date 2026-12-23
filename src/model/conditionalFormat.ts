/**
 * v3.14.1：表格条件格式（数值条件 → 命中单元格下标）。
 * 纯函数、零依赖；数值解析把逗号与百分号归一化，空串/非数字当 0。
 */

import type { CondFormatRule, CondOp } from './types';

export type { CondFormatRule, CondOp };

export const cellNumber = (raw: string): number => {
  const s = (raw ?? '').trim().replace(/,/g, '').replace(/%$/, '');
  if (s === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

export const matchCondCells = (
  cells: Array<{ t: string }>,
  indexes: number[],
  op: CondOp,
  value: number,
): number[] => indexes.filter((i) => {
  const cell = cells[i];
  if (!cell) return false;
  const v = cellNumber(cell.t);
  if (op === 'gt') return v > value;
  if (op === 'gte') return v >= value;
  if (op === 'lt') return v < value;
  if (op === 'lte') return v <= value;
  return v === value;
});

/** v3.14.3：按规则实时计算单元格最终底纹（命中第一条规则优先）。 */
export const resolveCellFill = (
  cells: Array<{ t: string; fill?: string }>,
  rules: CondFormatRule[] | undefined,
  index: number,
): string | undefined => {
  if (rules && rules.length > 0) {
    for (const r of rules) {
      if (r.target && r.target.length > 0 && !r.target.includes(index)) continue;
      if (matchCondCells(cells, [index], r.op, r.value).length > 0) return r.fill;
    }
  }
  return cells[index]?.fill;
};
