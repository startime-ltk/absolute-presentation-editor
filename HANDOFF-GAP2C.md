# HANDOFF-GAP2C — 字数统计（P1）+ 幻灯片节（P2）交付

> 契约：`TASK-GAP2C.md`（Lead 已解锁 `Slide.section?: string` 一处）
> 基线：HEAD a4baaaf（v2.7.0 GAP1D/1E 已提交，e2e 217/217），工作区干净

## 1. 完成情况（TASK-GAP2C §1 → §2，逐项可验收）

**P1 字数统计（App 状态栏）**
- `src/App.tsx` 的 `<footer className="ape-status">` 末尾新增 `<span data-word-count="true" data-word-total={N} data-word-page={M}>字数 N（本页 M）</span>`（文案逐字：`字数 {total}（本页 {page}）`）。
- 统计口径（与任务书一致）：遍历 `doc.slides[].nodes`，仅 TextNode（`runs.map(r=>r.t).join('')`）与 TableNode（`cells[].t`）；**去掉全部空白字符后计数**（`/\s/g`），中文逐字计（`"数据"→2`）。其余节点类型不产生字数。
- 本页 = 当前 slide（按 `currentSlideId` 定位），总计 = 全部 slide；`slides` 来自 `useDocStore((s) => s.doc.slides)`，**doc 变即重算（实时）**。切页、改文本、撤销/重做全部即时反映。
- 实现为 App.tsx 内三个纯函数：`countTextChars` / `countNodeChars` / `countSlideChars`，不碰 store、不加依赖。

**P2 幻灯片节（slide.section + 节标题渲染）**
- `src/model/types.ts`：`Slide` 加 **`section?: string`**（可选，唯一契约改动；旧文档无该字段照常打开）。
- `src/model/serialize.ts`：`normalizeSlide` 追加——**只有非空字符串才写 `slide.section`**（空串 = 无节，删除字段，保持 undefined；非法值丢弃）。
- **Inspector 页面态**（无选中节点、`切换效果` 区块之后）：新增「节」输入框 `<input data-slide-section="true">`，受控（`value={slide?.section ?? ''}`），`onChange` 走 `setSlideSection(value)`：`replaceDoc` 整文档替换（`applyDoc` 记历史，**一步 Ctrl+Z 可回退**）→ `setCurrentSlide(current.id)` 还原当前页；`value.length > 0` 写 `next.section`，否则 `delete next.section`（空 = 无节）。无 window.confirm，不阻塞。
- **Thumbnails 面板**：`slides.map` 里判断「节内第一张」——`slide.section` 有值且（`index === 0` 或与 `slides[index-1].section` 不同）时，在该缩略图**上方**渲染 `<div class="thumb-section-header" data-section-header="<name>">{name}</div>`；**同节后续页不重复**。用 `Fragment` 包 header+Thumb，不改缩略图拖拽/删除/切页语义（`.thumbs-list` 仍是 flex column，header 作为 flex item 插入）。
- 节名数据存 slide 上（相邻同 `section` string 即一节；节内改名 → header 随「上一张不同名」即时重算）。
- `src/styles.css`：文件末尾追加 `.thumb-section-header`（左侧 accent 竖线 + 10px 灰色字 + ellipsis），**精确 append**，无其他改动。

## 2. 变更文件清单

- 改：`src/App.tsx`（字数统计 + 状态栏元素）、`src/components/Inspector.tsx`（setSlideSection + data-slide-section 输入框）、`src/components/Thumbnails.tsx`（Fragment + 节标题渲染）、`src/model/types.ts`（Slide.section 一行）、`src/model/serialize.ts`（normalizeSlide 保留非空 section）、`src/styles.css`（追加节标题样式）、`tests/e2e/groups.mjs`（import + runGap2C 调用点）
- 新：`tests/e2e/verify-gap2c.mjs`（30 条断言）、`HANDOFF-GAP2C.md`
- 未碰：`src/model/ops.ts`、`src/store/*`、`src/components/NodeView.tsx`、`src/export/*`、`electron/*`、`package.json`、文档（TopBar.tsx 本轮一个字节未动，无顶栏视口风险）；未 commit / push。

## 3. 验收结果（全部实跑）

| 项目 | 结果 |
| --- | --- |
| `npm run typecheck` | exit 0 |
| `npm run build:desktop` | exit 0 |
| `npm run e2e` | **PASS 247 / FAIL 0**（既有 217 全过 + 新增 GAP2C 30 全过） |
| `node tests/e2e/verify-shapes.mjs` | **PASS 68 / FAIL 0（68/68）** |
| 全程未捕获异常 / console.error | 0 |

GAP2C 新增分组（30 条）：GAP2C-P1 字数统计 9/9、GAP2C-P2 节名输入框 / 节标题 10/10、GAP2C-P2 相邻同 section 只在首张显示 7/7、GAP2C-P2 serialize 归一 4/4。
e2e 217→247（+30 全部来自 GAP2C），覆盖任务书 §2 三件事：设节名 → 缩略图出现 `data-section-header`、清空 → 消失；字数元素存在且数值符合、改文本后变化（24→26）；撤销可用（含文本编辑一步撤销 + 节名两步回退/重做）。

## 4. 交接说明 / 已知约束

- **字数统计不计空白**：`\s`（含换行/全角空格）全部剔除，中文逐字计，故 `'你 好'` = 2、`'hello world'` = 10、空文本 = 0。TextNode runs 与 TableNode cells（`t`）是唯一计数字段；图表标签/备注/节名不计。e2e 的 `NON_WS` 与 App 同口径，改口径需两处同步。
- **节名提交必须走 replaceDoc**：`Slide.section` 没有 store action、`ops.assertNode` 也不认（ops 禁改）→ 照 GAP1B chart / GAP1C transition / GAP1D media 的同一写法：`replaceDoc`（applyDoc 记历史、一步撤销）+ `setCurrentSlide(current.id)` 还原当前页（replaceDoc 会把 currentSlideId 设到 slides[0]）。**不要**用 `updateNode`。
- **空字符串 = 无节**：输入框清空 → `delete next.section`；serialize 也只写非空 section。这一条被 e2e 锁定（P2-6/P2-18：清空后 `section === undefined`，重载无 header）。
- **节标题只认「相邻同 section」**：`slides[i-1].section` 不同（包括上一张无节）就重新起一条 header；隔断后同名（第一章…[无]…第一章）会出两条。e2e 用 6 页场景锁定 index [0,2,5]（甲甲/乙乙/无/甲）。
- **e2e 顺序**：groups.mjs 顶部已 `import runGap2C`，`await runGap1E(c);` 之后 `await runGap2C(c);`（全程异常检查之前），与任务书「接 groups.mjs 末尾（runGap1E 之后）」一致。
- **受控 input 的 e2e 写法**：React 值写入走 `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set` + `input` 事件（verify-gap1d 同款），输入框自身不触发任何文档外动作。
- **可选「切页时显示节名」未做**：任务书标为可选，本轮未实现；当前节名只在 Inspector 页面态输入框 + Thumbnails 节标题两处呈现。
- **样式是纯 append**：styles.css 只有文件尾部追加（`.thumb-section-header`），无任何既有规则修改；`.ape-status` 复用现有 `.ape-status-dot` 分隔符布局，状态栏不变高。