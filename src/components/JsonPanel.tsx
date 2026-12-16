import { useEffect, useMemo, useRef, useState } from 'react';
import { toJSON } from '../model/serialize';
import { useDocStore } from '../store/docStore';

const legacyCopy = (text: string): boolean => {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

const today = (): string => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

export default function JsonPanel() {
  const doc = useDocStore((s) => s.doc);
  const json = useMemo(() => toJSON(doc), [doc]);

  const slideCount = doc.slides.length;
  const nodeCount = doc.slides.reduce((sum, slide) => sum + slide.nodes.length, 0);

  const [flash, setFlash] = useState<string>('');
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const say = (text: string) => {
    setFlash(text);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setFlash('');
    }, 1600);
  };

  const copy = () => {
    const write = navigator.clipboard ? navigator.clipboard.writeText(json) : Promise.reject(new Error('no clipboard'));
    write.then(
      () => say('已复制'),
      () => {
        say(legacyCopy(json) ? '已复制' : '复制失败');
      },
    );
  };

  const download = () => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ape-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    say('已下载');
  };

  return (
    <section className="json-panel">
      <div className="json-head">
        <span className="json-stats">
          {slideCount} 页 · {nodeCount} 个元素
        </span>
        <span className="json-flash">{flash}</span>
        <div className="json-actions">
          <button type="button" className="json-btn" onClick={copy}>
            复制 JSON
          </button>
          <button type="button" className="json-btn" onClick={download}>
            下载 JSON
          </button>
        </div>
      </div>
      <pre className="json-pre">{json}</pre>
    </section>
  );
}
