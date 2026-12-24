/**
 * v3.26.2：动画刷（复制 / 粘贴一套动画参数）。
 * 纯内存剪切板：复制当前节点的 anim / animDuration / animDelay / animTrigger / animExtra，
 * 选另一个节点后「应用动画」一次写回（一步撤销）。
 */
export interface AnimClip {
  anim?: string;
  animDuration?: number;
  animDelay?: number;
  animTrigger?: 'click' | 'with' | 'after';
  animExtra?: Array<{ anim: string; duration?: number; delay?: number }>;
}

let clip: AnimClip | null = null;

export const setAnimClip = (c: AnimClip | null): void => {
  clip = c;
};

export const getAnimClip = (): AnimClip | null => clip;
