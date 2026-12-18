/**
 * GAP2D-P1：轻量拼写检查（纯函数、离线、零依赖）。
 *
 * 三类规则：
 *  1. typo   —— 内置常见错别字小词表（"按装 → 安装" 等），命中原文 + 建议词；
 *  2. repeat —— 相邻相同汉字（"的的"/"了了"），叠词白名单（谢谢/常常/……）不算；
 *  3. space  —— 连续空白 ≥2 / 标点前有空格。
 *
 * 扫描口径与字数统计（App.tsx countNodeChars）一致：
 *  - TextNode：所有 runs 先合并成一个字符串再扫（错别字可能跨 run）；
 *  - TableNode：逐 cell 的纯文本扫，nodeId 记表格节点本身；
 *  - 其余节点类型没有文本，跳过。
 *
 * 只读：不碰文档、不进撤销栈。空文档（无 slide / 无文本）→ []。
 */

import type { Doc, Node } from '../model/types';

export interface SpellIssue {
  slideIndex: number;
  nodeId: string;
  kind: 'typo' | 'repeat' | 'space';
  message: string;
  match: string;
}

/** 常见错别字词表（≥30 对）。左 = 原文里的错写法，右 = 建议写法。 */
const TYPO_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['按装', '安装'], ['安祥', '安详'], ['以经', '已经'], ['曾径', '曾经'],
  ['即然', '既然'], ['在次', '再次'], ['做业', '作业'], ['兰色', '蓝色'],
  ['报消', '报销'], ['部置', '部署'], ['苍桑', '沧桑'], ['沉缅', '沉湎'],
  ['渡假', '度假'], ['防碍', '妨碍'], ['幅射', '辐射'], ['关健', '关键'],
  ['既使', '即使'], ['精萃', '精粹'], ['克苦', '刻苦'], ['蓝球', '篮球'],
  ['了望', '瞭望'], ['谜宫', '迷宫'], ['名星', '明星'], ['前矛', '前茅'],
  ['气慨', '气概'], ['编缉', '编辑'], ['辨论', '辩论'], ['座落', '坐落'],
  ['人才倍出', '人才辈出'], ['融汇贯通', '融会贯通'], ['稍纵既逝', '稍纵即逝'],
  ['世外桃园', '世外桃源'], ['事倍工半', '事倍功半'], ['首曲一指', '首屈一指'],
  ['谈笑风声', '谈笑风生'], ['委屈求全', '委曲求全'], ['相形见拙', '相形见绌'],
  ['兴高彩烈', '兴高采烈'], ['循序渐近', '循序渐进'], ['一如继往', '一如既往'],
  ['以逸代劳', '以逸待劳'], ['义气用事', '意气用事'], ['真知卓见', '真知灼见'],
  ['直接了当', '直截了当'], ['走头无路', '走投无路'], ['变本加利', '变本加厉'],
  ['别出新裁', '别出心裁'], ['不径而走', '不胫而走'], ['甘之如怡', '甘之如饴'],
  ['好高鹜远', '好高骛远'], ['娇揉造作', '矫揉造作'], ['金壁辉煌', '金碧辉煌'],
  ['沤心沥血', '呕心沥血'], ['迫不急待', '迫不及待'], ['恰如其份', '恰如其分'],
  ['磬竹难书', '罄竹难书'], ['雕粱画栋', '雕梁画栋'],
];

/** 合法叠词白名单（相邻同字但语义正确）。 */
const REPEAT_WHITELIST: ReadonlySet<string> = new Set([
  '谢谢', '常常', '刚刚', '渐渐', '仅仅', '明明', '天天', '年年', '人人', '处处',
  '时时', '慢慢', '悄悄', '轻轻', '早早', '远远', '深深', '高高', '聊聊', '谈谈',
  '看看', '想想', '试试', '走走', '停停', '点点', '星星', '宝宝', '猩猩',
]);

/** 标点前不许有空格（只列中文/全角标点；英文半角标点留给常规排版）。 */
const CJK_PUNCT = '，。！？；：、）》」』】';

const isHan = (ch: string): boolean => ch >= '\u4e00' && ch <= '\u9fff';

interface Found {
  pos: number;
  kind: SpellIssue['kind'];
  match: string;
  message: string;
}

/** 扫一段文本，返回带偏移的问题（偏移只用于排序，不写进 SpellIssue）。 */
const scanText = (text: string): Found[] => {
  if (text.length === 0) return [];
  const found: Found[] = [];

  // 1) 错别字
  for (const [wrong, right] of TYPO_PAIRS) {
    let from = 0;
    for (;;) {
      const pos = text.indexOf(wrong, from);
      if (pos < 0) break;
      found.push({ pos, kind: 'typo', match: wrong, message: `错别字「${wrong}」建议改为「${right}」` });
      from = pos + wrong.length;
    }
  }

  // 2) 重复字（相邻相同汉字，白名单除外）。命中后跳过第二个字，避免"的的的"报两次重叠。
  for (let i = 0; i + 1 < text.length; i += 1) {
    const ch = text[i];
    if (!isHan(ch) || text[i + 1] !== ch) continue;
    const pair = ch + ch;
    if (REPEAT_WHITELIST.has(pair)) continue;
    found.push({ pos: i, kind: 'repeat', match: pair, message: `重复字「${pair}」` });
    i += 1;
  }

  // 3a) 连续空白 ≥2
  const wsRe = /[ \t\u00a0\u3000]{2,}/g;
  for (let m = wsRe.exec(text); m !== null; m = wsRe.exec(text)) {
    found.push({
      pos: m.index,
      kind: 'space',
      match: m[0],
      message: `多余空格：连续 ${m[0].length} 个空白`,
    });
  }

  // 3b) 标点前有空格。仅在空白恰为 1 个时报；≥2 已由 3a 覆盖，避免同一处两条。
  const punctRe = new RegExp(`([ \\t\\u00a0\\u3000]+)([${CJK_PUNCT}])`, 'g');
  for (let m = punctRe.exec(text); m !== null; m = punctRe.exec(text)) {
    if (m[1].length !== 1) continue;
    found.push({
      pos: m.index,
      kind: 'space',
      match: m[0],
      message: `标点「${m[2]}」前有多余空格`,
    });
  }

  found.sort((a, b) => a.pos - b.pos);
  return found;
};

const appendFound = (out: SpellIssue[], slideIndex: number, nodeId: string, found: Found[]): void => {
  for (const f of found) {
    out.push({ slideIndex, nodeId, kind: f.kind, message: f.message, match: f.match });
  }
};

/** 遍历整份文档，按 slide → node → 文本顺序返回全部问题。 */
export function spellCheckDoc(doc: Doc): SpellIssue[] {
  if (!doc || !Array.isArray(doc.slides)) return [];
  const issues: SpellIssue[] = [];
  doc.slides.forEach((slide, slideIndex) => {
    slide.nodes.forEach((node: Node) => {
      if (node.type === 'text') {
        appendFound(issues, slideIndex, node.id, scanText(node.runs.map((r) => r.t).join('')));
      } else if (node.type === 'table') {
        node.cells.forEach((cell) => appendFound(issues, slideIndex, node.id, scanText(cell.t)));
      }
    });
  });
  return issues;
}
