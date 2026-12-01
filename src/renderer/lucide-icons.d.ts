/** Per-icon ESM modules of the lucide package (each default-exports an icon node). */
declare module 'lucide/dist/esm/icons/*.mjs' {
  const node: [tag: string, attrs: Record<string, string | number | undefined>][];
  export default node;
}
