# Itzli — rules for agents

Itzli is a lightweight Electron reader for **single** Markdown files that renders like Obsidian's **Reading view**
(no vaults, no note-to-note linking, no editor). **SPEC.md is the source of truth** (Polish); PLAN.md assigns the work.
When SPEC.md is silent, match Obsidian's behaviour (docs: github.com/obsidianmd/obsidian-help). Never copy Obsidian
code, CSS or assets, and never use the Obsidian name/logo in the UI.

## Commands (pnpm, Node 26, Electron 45, TypeScript 6, Vite 8, Vitest 5)
- `pnpm typecheck` · `pnpm lint` · `pnpm test` (Vitest, `tests/unit/**/*.test.ts`) · `pnpm build` (electron-vite → `out/`)
- `pnpm test:e2e` — Playwright `_electron` on the **built** app (`pnpm build` first). Headless by default
  (`--ozone-platform=headless`, works without a display); helpers in `tests/e2e/helpers.ts`.
- `pnpm dev` — app with hot reload (needs a display). `pnpm start` — preview of the build.
- Gate before every `[done]` (the broker runs exactly this, without pnpm):
  `node_modules/.bin/tsc --noEmit -p tsconfig.node.json && node_modules/.bin/tsc --noEmit -p tsconfig.web.json && node_modules/.bin/eslint . && node_modules/.bin/vitest run`
- In swarm sandboxes pnpm 11 may try to reinstall and rewrite `pnpm-workspace.yaml`: prefer the `node_modules/.bin/*` commands
  above (or `export pnpm_config_verify_deps_before_run=false` first) and never commit changes to `pnpm-workspace.yaml`.

## Ownership and contracts
- Edit only files matching your `--owns` globs (PLAN.md lists them). Everything else is read-only for you.
- **Coordinator-owned contracts** — never edit, propose changes to `@coordinator` with the exact diff and reason:
  `src/shared/**`, `src/renderer/lib/**`, `src/renderer/core/markdown/types.ts`, `src/renderer/main.ts`,
  `src/renderer/index.html`, `src/renderer/styles/index.css`, `src/renderer/i18n/index.ts`, `package.json`,
  `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig*.json`, `*.config.*`, `tests/e2e/helpers.ts`, `tests/fixtures/showcase.md`.
- **No new dependencies.** Installed: markdown-it, markdown-it-footnote, yaml, dompurify, prismjs, mathjax-full (v3),
  mermaid, lucide, chokidar, @codemirror/{state,view,language,lang-markdown,search,commands}, @lezer/highlight;
  dev: electron, electron-vite, vite, vitest, jsdom, @playwright/test, eslint, typescript-eslint, prettier, electron-builder.
  If you truly need another package, ask `@coordinator`.
- Every UI module exports `install(ctx: AppContext)` (called by `src/renderer/main.ts`). Talk to other modules only through
  `AppContext` (`ctx.view`, `ctx.layout`, `ctx.ui`, `ctx.commands`, `ctx.events`, `ctx.settings`, `ctx.i18n`, `ctx.api`).
  Contracts: `src/renderer/lib/context.ts`, `lib/events.ts`, `lib/ui-types.ts`, `lib/commands.ts`, `src/shared/api.ts`.
- If a contract blocks you, keep working against it (stubs/fallbacks exist) and ask the coordinator; do not fork it.

## Code conventions
- TypeScript strict, no `any` (use `unknown` + narrowing), `import type` for types, relative imports, ESM.
- Renderer: vanilla DOM (helper `el()` from `lib/dom.ts`), no UI frameworks. Icons: `setIcon(el, 'name')` /
  `hydrateIcons(root)` from `lib/icons.ts` (Lucide names, e.g. `chevron-down`).
- DOM classes and structure follow **SPEC §7.3** (Obsidian-compatible names) — styling depends on them.
- CSS: W4 owns the theme (`src/renderer/styles/*.css`, tokens in SPEC §7.5). Module layout CSS goes only into your
  `src/renderer/styles/modules/<module>.css` and uses only `var(--…)` tokens — no hard-coded colors or fonts.
- i18n: all UI text via `ctx.i18n.t('<ns>.<feature>.<name>', vars)`; add every key to **both**
  `src/renderer/i18n/en/<ns>.ts` and `pl/<ns>.ts` of your namespace. Plurals: `key.one|few|many|other` + `{count}`.
- Security (SPEC §4.3): never enable nodeIntegration, never disable contextIsolation/sandbox/webSecurity, never
  `innerHTML` unsanitized document content (core output is already sanitized), external URLs only via `ctx.api.openExternal`.
- Performance (SPEC §6): heavy modules (mermaid, mathjax, codemirror, extra prism languages) via dynamic `import()`.
- Tests: unit tests in your `tests/unit/<area>/`; DOM tests start with `// @vitest-environment jsdom`.
  Test behaviour from SPEC, including edge cases. Keep tests fast (< 2 s per file).

## Swarm workflow
- Work in small, mergeable increments. Finish each increment with the gate green, then post `[done]` with a short
  summary (what, spec IDs covered, what's next) and a commit subject line `COMMIT: <subject>`.
- Commit subjects: English, imperative, 5–12 words, no trailers (e.g. `COMMIT: Add callout and comment rules to OFM parser`).
- Ask other workers directly with `@name` only for concrete interface questions; cite `#seq` instead of pasting.
- Report blockers to `@coordinator` with `[blocked]` and what you need. Don't idle-wait: switch to the next item in PLAN.md.
