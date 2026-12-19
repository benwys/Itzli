# Itzli — rules for agents

Itzli is a lightweight Electron reader for **single** Markdown files that renders like Obsidian's **Reading view**
(no vaults, no note-to-note linking, no editor). **[docs/SPEC.md](docs/SPEC.md) is the source of truth** (Polish).
When the spec is silent, match Obsidian's behaviour (docs: github.com/obsidianmd/obsidian-help). Never copy Obsidian
code, CSS or assets, and never use the Obsidian name/logo in the UI.

## Commands (pnpm, Node 26, Electron 45, TypeScript 6, Vite 8, Vitest 5)
- `pnpm typecheck` · `pnpm lint` · `pnpm test` (Vitest, `tests/unit/**/*.test.ts`) · `pnpm build` (electron-vite → `out/`)
- `pnpm test:e2e` — Playwright `_electron` on the **built** app (`pnpm build` first). Headless by default
  (`--ozone-platform=headless`, works without a display); helpers in `tests/e2e/helpers.ts`.
- `pnpm dev` — app with hot reload (needs a display). `pnpm start` — preview of the build.
- Gate before finishing any change: `pnpm check` (typecheck + lint + unit tests).

## Architecture and contracts
- Shared contracts: `src/shared/**` (preload API, IPC, settings), `src/renderer/lib/**` (`AppContext`, events, commands,
  UI types), `src/renderer/core/markdown/types.ts`. Change them deliberately and update every consumer.
- **No new dependencies** without a clear reason. Runtime: markdown-it, markdown-it-footnote, yaml, dompurify, prismjs,
  mathjax-full (v3), mermaid, lucide, chokidar, @codemirror/{state,view,language,lang-markdown,search,commands}, @lezer/highlight.
- Every UI module exports `install(ctx: AppContext)` (called by `src/renderer/main.ts`). Talk to other modules only through
  `AppContext` (`ctx.view`, `ctx.layout`, `ctx.ui`, `ctx.commands`, `ctx.events`, `ctx.settings`, `ctx.i18n`, `ctx.api`).

## Code conventions
- TypeScript strict, no `any` (use `unknown` + narrowing), `import type` for types, relative imports, ESM.
- Renderer: vanilla DOM (helper `el()` from `lib/dom.ts`), no UI frameworks. Icons: `setIcon(el, 'name')` /
  `hydrateIcons(root)` from `lib/icons.ts` (Lucide names, e.g. `chevron-down`).
- DOM classes and structure follow **SPEC §7.3** (Obsidian-compatible names) — styling depends on them.
- CSS: theme in `src/renderer/styles/*.css` (tokens in SPEC §7.5). Module layout CSS goes into
  `src/renderer/styles/modules/<module>.css` and uses only `var(--…)` tokens — no hard-coded colors or fonts.
- i18n: all UI text via `ctx.i18n.t('<ns>.<feature>.<name>', vars)`; add every key to **both**
  `src/renderer/i18n/en/<ns>.ts` and `pl/<ns>.ts`. Plurals: `key.one|few|many|other` + `{count}`.
- Security (SPEC §4.3): never enable nodeIntegration, never disable contextIsolation/sandbox/webSecurity, never
  `innerHTML` unsanitized document content (core output is already sanitized), external URLs only via `ctx.api.openExternal`.
- Performance (SPEC §6): heavy modules (mermaid, mathjax, codemirror, extra prism languages) via dynamic `import()`.
- Tests: unit tests in `tests/unit/<area>/`; DOM tests start with `// @vitest-environment jsdom`.
  Test behaviour from the spec, including edge cases. Keep tests fast (< 2 s per file).
- Commit subjects: English, imperative, 5–12 words, no trailers.
