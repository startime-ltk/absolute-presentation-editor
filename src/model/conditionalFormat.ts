/**
 * v3.14.1：表格条件格式（数值条件 → 命中单元格下标）。
 * 纯函数、零依赖；数值解析把逗号与百分号归一化，空串/非数字当 0。
 */

export type CondOp = 'gt' | 'gte' | 'lt' | 'lte' | 'eq';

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
