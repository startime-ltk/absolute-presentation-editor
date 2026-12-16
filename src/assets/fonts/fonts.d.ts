/**
 * 让 TypeScript 认识 vite 的 `?url` 资源导入。
 *
 * 项目没有引入 `vite/client` 的类型包（tsconfig 里没有 `types`，也没有 vite-env.d.ts），
 * 而 `import url from '../assets/fonts/x.woff2?url'` 是 TASK-V11 4.1 指定的写法，
 * 于是这里只补这一条最小声明：`?url` 导入的默认导出是字符串（构建后的资源地址），
 * 不是字体的二进制内容 —— 这也是「字体不进 app bundle」的类型层保证。
 */
declare module '*.woff2?url' {
  const url: string;
  export default url;
}
