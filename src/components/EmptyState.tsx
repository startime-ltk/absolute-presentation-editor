/**
 * 空状态引导（unslop · polish mode）。
 *
 * 当前页没有任何节点时，在画布中央显示一张自绘 SVG 插画：
 * 冷灰纸卡 + 克制的灰色排版线 + 一块青色标题块，旁边一支铅笔与一把带刻度的直尺。
 * 下方一行引导文案，快捷键用小键帽给出。
 *
 * 纯视觉件：pointer-events:none、无 data-*、不进 store、不导出，
 * 不影响节点选中 / 拖拽 / 命中测试（e2e 大量从空文档插入节点，这里必须完全透明）。
 * 插画为本项目原创 SVG 几何图形，零版权风险。
 */

export default function EmptyState() {
  return (
    <div className="ape-empty" aria-hidden="true">
      <svg className="ape-empty-art" viewBox="0 0 720 480" width={720} height={480} fill="none" aria-hidden="true">
        {/* 桌面阴影 */}
        <rect x="96" y="86" width="528" height="312" rx="10" fill="#d3dade" opacity="0.5" />
        {/* 纸卡 */}
        <rect x="88" y="78" width="520" height="308" rx="8" fill="#ffffff" stroke="#c2cbd1" strokeWidth="1.5" />
        {/* 青色标题块 */}
        <rect x="120" y="110" width="150" height="16" rx="3" fill="#0e7490" />
        {/* 排版线 */}
        <rect x="120" y="146" width="380" height="7" rx="3" fill="#d3dade" />
        <rect x="120" y="164" width="330" height="7" rx="3" fill="#d3dade" />
        <rect x="120" y="182" width="356" height="7" rx="3" fill="#d3dade" />
        {/* 小图表区 */}
        <rect x="120" y="216" width="240" height="130" rx="4" fill="#f5f7f8" stroke="#e6eaed" strokeWidth="1" />
        <rect x="140" y="292" width="26" height="38" rx="2" fill="#0e7490" opacity="0.85" />
        <rect x="174" y="268" width="26" height="62" rx="2" fill="#0e7490" opacity="0.7" />
        <rect x="208" y="280" width="26" height="50" rx="2" fill="#0e7490" opacity="0.55" />
        <rect x="242" y="256" width="26" height="74" rx="2" fill="#0e7490" opacity="0.4" />
        <path d="M140 334h128" stroke="#c2cbd1" strokeWidth="1" />
        {/* 右侧留白里的两条浅线 */}
        <rect x="392" y="216" width="180" height="7" rx="3" fill="#e6eaed" />
        <rect x="392" y="234" width="140" height="7" rx="3" fill="#e6eaed" />
        {/* 直尺（右下，带刻度） */}
        <g transform="rotate(-24 560 380)">
          <rect x="470" y="368" width="180" height="34" rx="3" fill="#e6eaed" stroke="#c2cbd1" strokeWidth="1" />
          <path d="M486 368v9M506 368v9M526 368v9M546 368v9M566 368v9M586 368v9M606 368v9M626 368v9" stroke="#8b959c" strokeWidth="1" />
        </g>
        {/* 铅笔（左下，青色笔尖） */}
        <g transform="rotate(32 150 420)">
          <rect x="118" y="408" width="86" height="13" rx="2" fill="#5f6b73" />
          <rect x="196" y="408" width="10" height="13" fill="#0e7490" />
          <path d="M206 408l12 6.5-12 6.5z" fill="#0e7490" />
          <rect x="118" y="408" width="6" height="13" fill="#c2cbd1" />
        </g>
      </svg>
      <div className="ape-empty-copy">
        <div className="ape-empty-title">从插入文本开始</div>
        <div className="ape-empty-hint">
          或拖入图片 · 按 <kbd>Ctrl</kbd>+<kbd>N</kbd> 新建
        </div>
      </div>
    </div>
  );
}
