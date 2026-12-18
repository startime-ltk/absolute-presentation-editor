/**
 * 空状态引导（unslop · polish mode）。
 *
 * 当前页没有任何节点时，在画布中央显示一张代码绘制的「排版工作台俯视」插画：
 * 米白纸卡 + 克制的灰色排版线 + 一块赤陶标题块，旁边一支铅笔与一把带刻度的直尺。
 * 下方一行引导文案，快捷键用小键帽给出。
 *
 * 纯视觉件：pointer-events:none、无 data-*、不进 store、不导出，
 * 不影响节点选中 / 拖拽 / 命中测试（e2e 大量从空文档插入节点，这里必须完全透明）。
 * 颜色全部来自 :root 变量：暖灰中性 + 赤陶 accent；无渐变、无发光、无 emoji、无彩色阴影。
 */
export default function EmptyState() {
  return (
    <div className="ape-empty" aria-hidden="true">
      <svg
        className="ape-empty-art"
        viewBox="0 0 360 232"
        width="360"
        height="232"
        role="presentation"
        focusable="false"
      >
        {/* 纸卡：白色 + hairline 边框，内里是一张真实排版的幻灯片 */}
        <rect x="66" y="16" width="212" height="166" rx="2" fill="#ffffff" stroke="var(--line-2)" strokeWidth="1" />
        {/* 唯一暖色：赤陶标题块 */}
        <rect x="86" y="38" width="84" height="10" rx="2" fill="var(--accent)" />
        {/* 正文段落线 */}
        <rect x="86" y="62" width="166" height="5" rx="1" fill="var(--line)" />
        <rect x="86" y="74" width="148" height="5" rx="1" fill="var(--line)" />
        <rect x="86" y="86" width="158" height="5" rx="1" fill="var(--line)" />
        {/* 双栏段落线 */}
        <rect x="86" y="104" width="76" height="5" rx="1" fill="var(--line)" />
        <rect x="172" y="104" width="80" height="5" rx="1" fill="var(--line)" />
        <rect x="86" y="116" width="76" height="5" rx="1" fill="var(--line)" />
        <rect x="172" y="116" width="62" height="5" rx="1" fill="var(--line)" />
        {/* 收尾一行 */}
        <rect x="86" y="140" width="166" height="5" rx="1" fill="var(--line)" />
        <rect x="86" y="152" width="120" height="5" rx="1" fill="var(--line)" />

        {/* 铅笔：细线暖灰，笔尖指向纸卡右下角 */}
        <g transform="rotate(38 300 70)" stroke="var(--ink-3)" strokeWidth="1" strokeLinejoin="round">
          <rect x="294" y="20" width="12" height="62" fill="var(--paper-2)" />
          <rect x="294" y="20" width="12" height="10" fill="var(--line)" />
          <path d="M294 82 L300 96 L306 82 Z" fill="var(--paper)" />
          <path d="M297.5 89 L300 96 L302.5 89 Z" fill="var(--ink-3)" stroke="none" />
        </g>

        {/* 直尺：纸卡前方的细长矩形 + 每格刻度（签名细节：4px 网格的测量感） */}
        <rect x="24" y="182" width="156" height="18" rx="2" fill="var(--paper-2)" stroke="var(--line-2)" strokeWidth="1" />
        <path
          d="M36 182v7 M48 182v7 M60 182v7 M72 182v7 M84 182v7 M96 182v7 M108 182v7 M120 182v7 M132 182v7 M144 182v7 M156 182v7 M168 182v7"
          stroke="var(--line-2)"
          strokeWidth="1"
        />
        <path d="M42 182v4 M66 182v4 M90 182v4 M114 182v4 M138 182v4 M162 182v4" stroke="var(--line-2)" strokeWidth="1" />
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
