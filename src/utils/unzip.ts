/**
 * ZIP 读取（S16 · 零运行时依赖，导入 PPTX 用）。
 *
 * 浏览器内置 DecompressionStream('deflate-raw') 解 method 8；method 0（store）直接切片。
 * 因此既能读 APE 自己导出的包（store），也能读 PowerPoint / WPS / LibreOffice
 * 生成的标准压缩 PPTX（deflate-raw）。
 *
 * 只解析中央目录（EOCD → 每条 central header → 对应 local header 的数据区），
 * 不依赖任何第三方库。结构损坏时抛明确错误，交给调用方弹原文、不替换文档。
 */

/** 解压后的一个条目：name 是包内路径（用 UTF-8 解码），data 是解压后的字节。 */
export interface UnzippedEntry {
  name: string;
  data: Uint8Array;
  method: number;
}

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

/**
 * deflate-raw → 原始字节。浏览器内置，无依赖。
 * 老内核没有 DecompressionStream 时抛错（明确失败，不静默降级）。
 */
const inflateRaw = async (compressed: Uint8Array): Promise<Uint8Array> => {
  const Ctor = (globalThis as unknown as { DecompressionStream?: new (format: string) => GenericTransformStream })
    .DecompressionStream;
  if (typeof Ctor !== 'function') {
    throw new Error('当前浏览器不支持 DecompressionStream，无法读取压缩的 PPTX（method 8）。');
  }
  const ds = new Ctor('deflate-raw');
  const blob = new Blob([compressed as BlobPart]);
  const stream = blob.stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
};

/**
 * 解一个 ZIP 包。输入是文件的 ArrayBuffer。
 * 找不到 EOCD / 中央目录签名不对 / 本地头不对 / 压缩方式不支持 → 抛 Error（原文可展示）。
 */
export const unzip = async (input: ArrayBuffer): Promise<UnzippedEntry[]> => {
  const bytes = new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = bytes.byteLength;

  // EOCD 在文件末尾 22 + 64KB 注释范围内；从后往前找签名。
  const searchStart = Math.max(0, size - 22 - 0xffff);
  let eocd = -1;
  for (let i = size - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP/PPTX：找不到文件结束记录（EOCD）。');

  const entryCount = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > size) throw new Error('ZIP 中央目录越界，文件可能损坏。');

  const decoder = new TextDecoder('utf-8');
  const out: UnzippedEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > size || view.getUint32(cursor, true) !== CENTRAL_SIG) {
      throw new Error(`ZIP 中央目录第 ${i + 1} 条签名错误，文件可能损坏。`);
    }
    const method = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));

    if (localOffset + 30 > size || view.getUint32(localOffset, true) !== LOCAL_SIG) {
      throw new Error(`ZIP 条目 ${name} 的本地文件头错误，文件可能损坏。`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > size) throw new Error(`ZIP 条目 ${name} 的数据区越界，文件可能损坏。`);
    const raw = bytes.subarray(dataStart, dataStart + compSize);

    let data: Uint8Array;
    if (method === 0) {
      data = raw.slice();
    } else if (method === 8) {
      data = await inflateRaw(raw);
    } else {
      throw new Error(`不支持的 ZIP 压缩方式 method=${method}（条目 ${name}）。`);
    }
    out.push({ name, data, method });
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return out;
};

/** 按精确路径取一个条目；找不到返回 undefined。 */
export const entryByName = (entries: UnzippedEntry[], name: string): UnzippedEntry | undefined =>
  entries.find((e) => e.name === name);

/** 条目字节 → UTF-8 文本。 */
export const entryText = (entry: UnzippedEntry): string => new TextDecoder('utf-8').decode(entry.data);
