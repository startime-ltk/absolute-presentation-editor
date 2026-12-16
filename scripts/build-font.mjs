#!/usr/bin/env node
/**
 * 一次性离线脚本：下载 Noto Sans SC 并子集化成两个 woff2 子集字体。
 *
 * 产物（提交进仓库，参与构建）：
 *   src/assets/fonts/noto-sans-sc-subset-regular.woff2
 *   src/assets/fonts/noto-sans-sc-subset-bold.woff2
 *
 * 重新生成：node scripts/build-font.mjs
 *          node scripts/build-font.mjs --full-cjk   （收满 U+4E00-9FFF 整块，见下方 SIZE 说明）
 *
 * 依赖：subset-font（devDependency；内部是 harfbuzzjs 的 WASM 版 hb-subset，不参与运行时）。
 *
 * ── 为什么不走 Google Fonts 的 CSS 接口 ─────────────────────────────────────────
 * 那边返回的是 100+ 个 unicode-range 分片，一个文件只覆盖几十一百个字；要用它就得在产物里
 * 写 100+ 段 @font-face + 100+ 个 data URL，比单文件内嵌更大更慢，也和「单文件内嵌」目标冲突。
 * 所以走 Noto CJK 官方仓库的单文件 OTF，自己子集化。
 *
 * ── 为什么汉字只收 GB2312（默认）而不是 U+4E00-9FFF 整块 ──────────────────────
 * 实测（本机，Noto Sans SC SubsetOTF）：
 *   整块 20,992 字 + 五段拉丁标点 = 21,599 码位时，单字重 woff2 = 3.32 MB，且必须砍掉
 *   hinting 与 vhea/vmtx/VORG 才塞得进 harfbuzzjs 固定的 65 MB WASM 堆（否则 hb_subset
 *   直接返回 0）。两个字重 data URL 内嵌后 ≈ 8.8 MB —— 与任务书 8#7「1 页中文产物 < 6 MB」
 *   直接冲突。GB2312 全部汉字（6,763）+ 五段拉丁标点 = 7,370 码位，单字重 ≈ 1.34 MB（Regular）
 *   / 1.39 MB（Bold），两个字重内嵌后 ≈ 3.7 MB，与 3.4 节预期区间同量级，8#7 通过。
 * GB2312 是现代简体中文的标准字集（覆盖日常文本 99.7%），不是「只收文档里出现的字」，
 * 仍是通用可用字集。要收满整块就加 --full-cjk，脚本会自动切到低内存档参数。
 *
 * 授权：Noto Sans SC 是 SIL Open Font License 1.1，无 Reserved Font Name，
 *       允许子集化与再分发（子集仍以 OFL 分发，见 src/assets/fonts/OFL.txt）。
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CACHE_DIR = path.join(ROOT, 'temp', 'v11');
const OUT_DIR = path.join(ROOT, 'src', 'assets', 'fonts');

const FULL_CJK = process.argv.includes('--full-cjk');

/** 上游单文件源（Noto CJK 官方仓库的 Simplified Chinese 单文件 OTF，每字重一个文件）。 */
const SOURCES = {
  regular: [
    'https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
    'https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
  ],
  bold: [
    'https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Bold.otf',
    'https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/SubsetOTF/SC/NotoSansSC-Bold.otf',
  ],
};

const OUT_NAME = {
  regular: 'noto-sans-sc-subset-regular.woff2',
  bold: 'noto-sans-sc-subset-bold.woff2',
};

/** 契约 3.3 的五段（与汉字无关的部分）。 */
const BASE_RANGES = [
  [0x0020, 0x007e], // 基本拉丁
  [0x00a0, 0x00ff], // 拉丁补充
  [0x2000, 0x206f], // 通用标点（— “ ” ‘ ’ … 等）
  [0x3000, 0x303f], // CJK 标点
  [0xff00, 0xffef], // 全角字符
];

/**
 * GB2312 全部汉字。
 * 不用外部字表：把 GB2312 的双字节区（0xA1A1—0xFEFE）逐格交给 Node 自带的 gbk 解码器
 * （ICU），留下落在 CJK 统一表意区的字即可 —— 结果可复现，不依赖任何第三方清单。
 */
const gb2312Hanzi = () => {
  const decoder = new TextDecoder('gbk');
  const out = new Set();
  for (let hi = 0xa1; hi <= 0xf7; hi += 1) {
    for (let lo = 0xa1; lo <= 0xfe; lo += 1) {
      const ch = decoder.decode(new Uint8Array([hi, lo]));
      if (ch.length !== 1) continue;
      const cp = ch.codePointAt(0);
      if (cp >= 0x4e00 && cp <= 0x9fff) out.add(cp);
    }
  }
  return out;
};

const buildCodePoints = () => {
  const set = new Set();
  for (const [from, to] of BASE_RANGES) {
    for (let cp = from; cp <= to; cp += 1) set.add(cp);
  }
  if (FULL_CJK) {
    for (let cp = 0x4e00; cp <= 0x9fff; cp += 1) set.add(cp);
  } else {
    for (const cp of gb2312Hanzi()) set.add(cp);
  }
  return [...set].sort((a, b) => a - b);
};

/**
 * 两档子集参数。
 * harfbuzzjs 的 WASM 堆固定 65 MB（memory max == min == 1040 页），整块 CJK 在默认参数下
 * 必然 OOM（hb_subset_or_fail 返回 0），所以整块模式只能走 lowMemory 档：
 * 丢掉所有 OpenType layout 特性（横向 CJK 排版用不到 kerning/ligature）+ 丢 hinting + 丢竖排度量表。
 */
const OPTIONS = {
  default: { targetFormat: 'woff2' },
  lowMemory: {
    targetFormat: 'woff2',
    keepFeatures: [],
    noHinting: true,
    dropTables: ['vhea', 'vmtx', 'VORG', 'MATH'],
  },
};

/** 极简 sfnt name 表解析：只为在交接文档里写清「字体名 / 版本」，不做别的。 */
const readNameTable = (buffer) => {
  const numTables = buffer.readUInt16BE(4);
  let nameOffset = -1;
  let nameLength = 0;
  for (let i = 0; i < numTables; i += 1) {
    const record = 12 + i * 16;
    const tag = buffer.toString('latin1', record, record + 4);
    if (tag === 'name') {
      nameOffset = buffer.readUInt32BE(record + 8);
      nameLength = buffer.readUInt32BE(record + 12);
      break;
    }
  }
  if (nameOffset < 0) return {};
  const count = buffer.readUInt16BE(nameOffset + 2);
  const stringOffset = nameOffset + buffer.readUInt16BE(nameOffset + 4);
  const wanted = new Set([0, 1, 2, 4, 5, 6, 13, 14]);
  const out = {};
  for (let i = 0; i < count; i += 1) {
    const rec = nameOffset + 6 + i * 12;
    if (rec + 12 > nameOffset + nameLength) break;
    const platformID = buffer.readUInt16BE(rec);
    const nameID = buffer.readUInt16BE(rec + 6);
    const length = buffer.readUInt16BE(rec + 8);
    const offset = buffer.readUInt16BE(rec + 10);
    if (!wanted.has(nameID) || platformID !== 3) continue;
    const start = stringOffset + offset;
    const raw = buffer.subarray(start, start + length);
    let text = '';
    for (let j = 0; j + 1 < raw.length; j += 2) text += String.fromCharCode(raw.readUInt16BE(j));
    if (out[nameID] === undefined || out[nameID].length === 0) out[nameID] = text.trim();
  }
  return out;
};

const download = async (weight) => {
  await mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, `NotoSansSC-${weight === 'regular' ? 'Regular' : 'Bold'}.otf`);
  if (existsSync(cachePath)) {
    const info = await stat(cachePath);
    if (info.size > 1_000_000) {
      console.log(`[cache] ${path.relative(ROOT, cachePath)} (${info.size} bytes)`);
      return readFile(cachePath);
    }
    console.log(`[cache] ${cachePath} too small, re-downloading`);
  }
  const errors = [];
  for (const url of SOURCES[weight]) {
    try {
      console.log(`[fetch] ${url}`);
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length < 1_000_000) throw new Error(`unexpected size ${data.length} bytes`);
      await writeFile(cachePath, data);
      console.log(`[fetch] ok ${data.length} bytes -> ${path.relative(ROOT, cachePath)}`);
      return data;
    } catch (err) {
      errors.push(`${url} -> ${err.message}`);
      console.log(`[fetch] FAIL ${url} -> ${err.message}`);
    }
  }
  throw new Error(`all source URLs failed for ${weight}:\n${errors.join('\n')}`);
};

const subset = async (subsetFont, src, text, opts, label) => {
  try {
    return { buffer: await subsetFont(src, text, opts), used: label };
  } catch (err) {
    console.log(`[subset] ${label} failed: ${err.message}`);
    return null;
  }
};

const main = async () => {
  const codePoints = buildCodePoints();
  const text = codePoints.map((cp) => String.fromCodePoint(cp)).join('');
  console.log(
    `[charset] ${text.length} code points (${FULL_CJK ? 'full U+4E00-9FFF block' : 'GB2312 hanzi 6763'} + 5 base ranges)`,
  );

  const subsetFont = (await import('subset-font')).default;
  await mkdir(OUT_DIR, { recursive: true });

  const report = [];
  for (const weight of ['regular', 'bold']) {
    const src = await download(weight);
    const names = readNameTable(src);
    console.log(
      `[name] ${weight}: family="${names[1] || '?'}" style="${names[2] || '?'}" version="${names[5] || '?'}" ps="${names[6] || '?'}"`,
    );

    const t0 = Date.now();
    let result = await subset(subsetFont, src, text, OPTIONS.default, 'default');
    if (!result) {
      console.log('[subset] retrying with lowMemory options (harfbuzzjs has a fixed 65MB heap)');
      result = await subset(subsetFont, src, text, OPTIONS.lowMemory, 'lowMemory');
    }
    if (!result) throw new Error(`subsetting failed for ${weight} with both option sets`);

    const out = result.buffer;
    const magic = out.subarray(0, 4).toString('latin1');
    if (magic !== 'wOF2') throw new Error(`subset output is not woff2 (magic="${magic}")`);
    if (out.length > 4 * 1024 * 1024) {
      throw new Error(`subset output is ${out.length} bytes (> 4MB) - subsetting probably did not apply`);
    }
    if (out.length > 2.5 * 1024 * 1024) {
      console.log(`[warn] ${weight} is ${(out.length / 1048576).toFixed(2)}MB, above the 2.5MB expectation in TASK-V11 3.4`);
    }

    const file = path.join(OUT_DIR, OUT_NAME[weight]);
    await writeFile(file, out);
    const sha = createHash('sha256').update(out).digest('hex');
    console.log(
      `[subset] ${weight} (${result.used}): ${src.length} -> ${out.length} bytes (${(out.length / 1048576).toFixed(2)} MB) in ${Date.now() - t0}ms sha256=${sha.slice(0, 16)}`,
    );
    report.push({ weight, used: result.used, out, sha, names, file: path.relative(ROOT, file) });
  }

  const total = report.reduce((sum, row) => sum + row.out.length, 0);
  console.log('');
  console.log('=== report ===');
  console.log(`charset code points: ${text.length}`);
  for (const row of report) {
    console.log(
      `${row.weight}\t${row.out.length} bytes\t${(row.out.length / 1048576).toFixed(2)}MB\t${row.names[1]}\t${row.names[5]}\t${row.file}\tsha256:${row.sha}\topts:${row.used}`,
    );
  }
  console.log(
    `two weights: ${(total / 1048576).toFixed(2)}MB woff2 -> ~${((total * 4) / 3 / 1048576).toFixed(2)}MB after base64 data URL`,
  );
};

main().catch((err) => {
  console.error('');
  console.error('!!! FAILED !!!');
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
