/**
 * 空状态引导（unslop · polish mode）。
 *
 * 当前页没有任何节点时，在画布中央显示一张生图插画：
 * 米白纸卡 + 克制的灰色排版线 + 一块赤陶标题块，旁边一支铅笔与一把带刻度的直尺。
 * 下方一行引导文案，快捷键用小键帽给出。
 *
 * 纯视觉件：pointer-events:none、无 data-*、不进 store、不导出，
 * 不影响节点选中 / 拖拽 / 命中测试（e2e 大量从空文档插入节点，这里必须完全透明）。
 * 插画来自 workbuddy 生图（hunyuan-image-alpha），裁掉水印后存为 src/assets/empty-state.png。
 */
import emptyArtUrl from '../assets/empty-state.png';

export default function EmptyState() {
  return (
    <div className="ape-empty" aria-hidden="true">
      <img className="ape-empty-art" src={emptyArtUrl} width={720} height={480} alt="" draggable={false} />
      <div className="ape-empty-copy">
        <div className="ape-empty-title">从插入文本开始</div>
        <div className="ape-empty-hint">
          或拖入图片 · 按 <kbd>Ctrl</kbd>+<kbd>N</kbd> 新建
        </div>
      </div>
    </div>
  );
}
