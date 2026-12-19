/** 让 TypeScript 认识 vite 的 `*.png` default 导入（构建后是资源 URL）。 */
declare module '*.png' {
  const url: string;
  export default url;
}
