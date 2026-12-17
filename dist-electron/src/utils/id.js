"use strict";
/**
 * 稳定 ID 生成。
 *
 * 设计约束（见项目方案 6.3）：
 * - 节点 ID 必须稳定、不可变，撤销 / 三层输出 / 协同都靠它定位，绝不靠数组下标。
 * - 不引入任何依赖（不用 uuid / nanoid），因此用「进程内自增序号 + 随机片段」。
 * - 自增序号保证同一会话内绝不重复；随机片段避免跨会话 / 跨标签页合并后撞车。
 * - 回滚：`0` 之后重新递增即可，不需要持久化。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.idSeqValue = exports.uid = void 0;
let seq = 0;
const RAND_LEN = 6;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const randPart = () => {
    let out = '';
    for (let i = 0; i < RAND_LEN; i += 1) {
        out += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    }
    return out;
};
/**
 * 生成一个稳定 ID，形如 `n-1-k3m9zq`。
 *
 * @param prefix 前缀，用于人眼区分对象种类：`n` 节点、`s` 幻灯片。
 *               只允许字母、数字、下划线、短横线，其余字符会被丢弃。
 */
const uid = (prefix) => {
    seq += 1;
    const head = String(prefix ?? '').replace(/[^A-Za-z0-9_-]/g, '');
    return `${head || 'id'}-${seq.toString(36)}-${randPart()}`;
};
exports.uid = uid;
/** 仅供测试/调试：读当前自增水位，不改变任何状态。 */
const idSeqValue = () => seq;
exports.idSeqValue = idSeqValue;
