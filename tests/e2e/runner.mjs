/**
 * tests/e2e/runner.mjs — 极简断言 runner（S15 固化）
 *
 * 只用 Node 内置 node:assert，不加任何依赖。
 * 三个导出：suite(name, fn) / check(label, condition, detail?) / finish()
 *
 * check 内部用 assert.ok 做真值判定；失败只记录不中断当前 suite，这样一轮能
 * 把所有失败项一次性列出来。finish() 打印分组统计 + 总计，失败则 exit(1)。
 */
import assert from 'node:assert/strict';

const groups = [];
let current = null;
let pass = 0;
let fail = 0;

/** 开启一个测试组。fn 可以是 async。 */
export async function suite(name, fn) {
  const g = { name, rows: [], pass: 0, fail: 0 };
  groups.push(g);
  current = g;
  console.log(`\n=== ${name} ===`);
  try {
    await fn();
  } catch (err) {
    // suite 自身抛异常也算一条失败，保证不静默吞掉。
    record(g, `${name} · suite 异常`, false, (err && err.stack ? err.stack : String(err)).split('\n')[0]);
  }
  console.log(`--- ${name} 小计：PASS ${g.pass} / FAIL ${g.fail} ---`);
  current = null;
}

/** 一条断言。condition 用 assert.ok 判定（truthy 即通过）。 */
export function check(label, condition, detail) {
  if (current === null) {
    // 落在 suite 外（例如生命周期异常），单独挂一个临时组，仍计入总计。
    current = { name: '生命周期', rows: [], pass: 0, fail: 0 };
    groups.push(current);
  }
  let ok = false;
  try {
    assert.ok(condition, detail === undefined ? label : `${label} :: ${fmt(detail)}`);
    ok = true;
  } catch {
    ok = false;
  }
  record(current, label, ok, detail);
  return ok;
}

function record(g, label, ok, detail) {
  const suffix = detail === undefined ? '' : ` :: ${fmt(detail)}`;
  g.rows.push({ label, ok, detail });
  if (ok) {
    g.pass += 1;
    pass += 1;
    console.log(`  PASS  ${label}${suffix}`);
  } else {
    g.fail += 1;
    fail += 1;
    console.log(`  FAIL  ${label}${suffix}`);
  }
}

function fmt(d) {
  if (d === null || d === undefined) return String(d);
  if (typeof d === 'string') return d;
  try { return JSON.stringify(d); } catch { return String(d); }
}

/** 打印分组统计 + 总计。失败 exit(1)，全过 exit(0)。 */
export function finish() {
  console.log('\n================ e2e 结果 ================');
  for (const g of groups) {
    console.log(`${g.name}：PASS ${g.pass} / FAIL ${g.fail}`);
  }
  console.log(`--- 结果：PASS ${pass} / FAIL ${fail} ---`);
  if (fail > 0) {
    const failedRows = [];
    for (const g of groups) for (const r of g.rows) if (!r.ok) failedRows.push(`${g.name} / ${r.label}`);
    console.log('失败项：\n  - ' + failedRows.join('\n  - '));
  }
  process.exit(fail > 0 ? 1 : 0);
}

export function counts() { return { pass, fail, total: pass + fail }; }
