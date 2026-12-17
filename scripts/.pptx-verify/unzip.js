"use strict";
var APEUnzip = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/utils/unzip.ts
  var unzip_exports = {};
  __export(unzip_exports, {
    entryByName: () => entryByName,
    entryText: () => entryText,
    unzip: () => unzip
  });
  var LOCAL_SIG = 67324752;
  var CENTRAL_SIG = 33639248;
  var EOCD_SIG = 101010256;
  var inflateRaw = async (compressed) => {
    const Ctor = globalThis.DecompressionStream;
    if (typeof Ctor !== "function") {
      throw new Error("\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301 DecompressionStream\uFF0C\u65E0\u6CD5\u8BFB\u53D6\u538B\u7F29\u7684 PPTX\uFF08method 8\uFF09\u3002");
    }
    const ds = new Ctor("deflate-raw");
    const blob = new Blob([compressed]);
    const stream = blob.stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  };
  var unzip = async (input) => {
    const bytes = new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = bytes.byteLength;
    const searchStart = Math.max(0, size - 22 - 65535);
    let eocd = -1;
    for (let i = size - 22; i >= searchStart; i -= 1) {
      if (view.getUint32(i, true) === EOCD_SIG) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("\u4E0D\u662F\u6709\u6548\u7684 ZIP/PPTX\uFF1A\u627E\u4E0D\u5230\u6587\u4EF6\u7ED3\u675F\u8BB0\u5F55\uFF08EOCD\uFF09\u3002");
    const entryCount = view.getUint16(eocd + 10, true);
    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    if (cdOffset + cdSize > size) throw new Error("ZIP \u4E2D\u592E\u76EE\u5F55\u8D8A\u754C\uFF0C\u6587\u4EF6\u53EF\u80FD\u635F\u574F\u3002");
    const decoder = new TextDecoder("utf-8");
    const out = [];
    let cursor = cdOffset;
    for (let i = 0; i < entryCount; i += 1) {
      if (cursor + 46 > size || view.getUint32(cursor, true) !== CENTRAL_SIG) {
        throw new Error(`ZIP \u4E2D\u592E\u76EE\u5F55\u7B2C ${i + 1} \u6761\u7B7E\u540D\u9519\u8BEF\uFF0C\u6587\u4EF6\u53EF\u80FD\u635F\u574F\u3002`);
      }
      const method = view.getUint16(cursor + 10, true);
      const compSize = view.getUint32(cursor + 20, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localOffset = view.getUint32(cursor + 42, true);
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
      if (localOffset + 30 > size || view.getUint32(localOffset, true) !== LOCAL_SIG) {
        throw new Error(`ZIP \u6761\u76EE ${name} \u7684\u672C\u5730\u6587\u4EF6\u5934\u9519\u8BEF\uFF0C\u6587\u4EF6\u53EF\u80FD\u635F\u574F\u3002`);
      }
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      if (dataStart + compSize > size) throw new Error(`ZIP \u6761\u76EE ${name} \u7684\u6570\u636E\u533A\u8D8A\u754C\uFF0C\u6587\u4EF6\u53EF\u80FD\u635F\u574F\u3002`);
      const raw = bytes.subarray(dataStart, dataStart + compSize);
      let data;
      if (method === 0) {
        data = raw.slice();
      } else if (method === 8) {
        data = await inflateRaw(raw);
      } else {
        throw new Error(`\u4E0D\u652F\u6301\u7684 ZIP \u538B\u7F29\u65B9\u5F0F method=${method}\uFF08\u6761\u76EE ${name}\uFF09\u3002`);
      }
      out.push({ name, data, method });
      cursor += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  };
  var entryByName = (entries, name) => entries.find((e) => e.name === name);
  var entryText = (entry) => new TextDecoder("utf-8").decode(entry.data);
  return __toCommonJS(unzip_exports);
})();
