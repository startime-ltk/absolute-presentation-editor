/**
 * 手写 ZIP 写入（S16 · 零运行时依赖）。
 *
 * 为什么是 store（method 0）而不是 deflate：
 *   本文件在**浏览器**里运行（顶栏点导出时），浏览器没有 Node 的 zlib.deflateRawSync。
 *   要保持「零新增运行时依赖 + 同步纯函数」，最稳的合法 ZIP 就是 store：
 *   PowerPoint / WPS / LibreOffice 对 method 0 的支持是 ZIP 规范的一部分，100% 可打开。
 *   读取方向（src/utils/unzip.ts）同时支持 method 0 与 method 8（deflate-raw），
 *   所以导出的包能被自己导回，标准工具生成的压缩 PPTX 也能导回。
 *
 * ZIP 结构（三段，偏移必须逐字节对齐，写错一处 PowerPoint 就报"文件损坏"）：
 *   1) 每个 entry：本地文件头(30B) + UTF-8 文件名 + 原始数据
 *   2) 中央目录：每个 entry 一条头(46B) + 文件名；每条里的 local header offset 必须指向 1) 的起点
 *   3) EOCD(22B)：中央目录大小 / 偏移 / entry 数
 */

/** 一个待写入的 ZIP 条目：name 是包内路径，data 是未压缩字节。 */
export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** CRC-32（IEEE 802.3，ZIP 规定的多项式 0xEDB88320）。 */
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** DOS 时间戳固定为 1980-01-01 00:00:00：产物可复现，且是 ZIP 允许的最早时间。 */
const DOS_TIME = 0;
const DOS_DATE = 0x0021;
/** General purpose bit 11 = 文件名用 UTF-8。 */
const FLAG_UTF8 = 0x0800;
const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

/**
 * 拼一个 ZIP 包。纯函数：不碰 DOM、不读 store、不写文件。
 * 返回完整字节（可直接 new Blob([bytes]) 下载）。
 */
export const buildZip = (entries: ZipEntry[]): Uint8Array => {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);
    const size = data.length;

    // 本地文件头：30 字节定长 + 文件名
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOCAL_SIG, true);
    lv.setUint16(4, 20, true); // version needed: 2.0
    lv.setUint16(6, FLAG_UTF8, true);
    lv.setUint16(8, 0, true); // method 0 = store
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true); // compressed size
    lv.setUint32(22, size, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    local.set(nameBytes, 30);
    locals.push(local, data);

    // 中央目录头：46 字节定长 + 文件名。offset 就是本 entry 本地头的起始位置。
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, CENTRAL_SIG, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, FLAG_UTF8, true);
    cv.setUint16(10, 0, true); // method
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number start
    cv.setUint16(36, 0, true); // internal attributes
    cv.setUint32(38, 0, true); // external attributes
    cv.setUint32(42, offset, true); // relative offset of local header
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length + data.length;
  }

  const cdStart = offset;
  const cdSize = centrals.reduce((sum, part) => sum + part.length, 0);

  // EOCD
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD_SIG, true);
  ev.setUint16(4, 0, true); // this disk
  ev.setUint16(6, 0, true); // disk with central dir
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);
  ev.setUint16(20, 0, true); // comment length

  const parts = [...locals, ...centrals, eocd];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
};
