/**
 * v3.26.7：多标签窗口的标签栏（App 顶部，TopBar 之上）。
 * 点标签切换、× 关闭、＋ 新标签。
 */
import { useEffect } from 'react';
import { useTabsStore } from '../store/tabsStore';

export default function DocTabs() {
  const tabs = useTabsStore((s) => s.tabs);
  const activeId = useTabsStore((s) => s.activeId);
  const ensureInit = useTabsStore((s) => s.ensureInit);
  const switchTo = useTabsStore((s) => s.switchTo);
  const newTab = useTabsStore((s) => s.newTab);
  const closeTab = useTabsStore((s) => s.closeTab);

  useEffect(() => {
    ensureInit();
  }, [ensureInit]);

  return (
    <div className="ape-multitabs" data-doc-tabs="true" role="tablist" aria-label="文档标签">
      {tabs.map((t) => (
        <div
          key={t.id}
          className={t.id === activeId ? 'ape-multitab-item ape-multitab-item--on' : 'ape-multitab-item'}
          data-doc-tab={t.id}
          data-doc-tab-title={t.title}
          role="tab"
          aria-selected={t.id === activeId}
          onClick={() => switchTo(t.id)}
        >
          <span className="ape-multitab-title">{t.title}</span>
          {tabs.length > 1 ? (
            <button
              type="button"
              className="ape-multitab-close"
              data-doc-tab-close={t.id}
              title="关闭标签"
              onClick={(e) => {
                e.stopPropagation();
                closeTab(t.id);
              }}
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
      <button type="button" className="ape-multitab-new" data-doc-tab-new="true" onClick={() => newTab()} title="新建标签">
        ＋ 新标签
      </button>
    </div>
  );
}
