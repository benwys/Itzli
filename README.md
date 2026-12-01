# Itzli

Itzli is a lightweight Markdown reader for Linux x64. Open a file from the command line, the file dialog, or your file manager. Each document has its own window, and edits made by another application are reloaded automatically.

## Linux packages

Build from source with Node.js 26 and pnpm.

```bash
pnpm install
pnpm dist
```

The `dist/` directory contains the AppImage, a `.tar.gz` archive, and `linux-unpacked/`. Electron Builder downloads its Linux packaging tools on the first run. Make the AppImage executable and launch it with your Markdown file as an argument. For the archive, extract it and run its `itzli` executable.

For desktop integration in your user account, install from the same checkout after building.

```bash
scripts/install-local.sh
itzli notes.md reading-list.md
itzli --help
```

The installer copies the unpacked application to `~/.local/lib/itzli`, writes a launcher in `~/.local/bin`, and registers a desktop entry and hicolor icons under `${XDG_DATA_HOME:-~/.local/share}`. Make sure `~/.local/bin` is on your session's `PATH`. To set Itzli as the default application for Markdown files, run `scripts/install-local.sh --set-default` with `xdg-mime` installed.

Run `scripts/uninstall-local.sh` to remove the user installation. Application settings and optional CSS snippets are stored under `${XDG_CONFIG_HOME:-~/.config}/Itzli`.

## Development

```bash
pnpm install
pnpm dev            # run with hot reload
pnpm build && pnpm start
pnpm check          # typecheck + lint + unit tests
pnpm test:e2e       # end-to-end (after pnpm build)
node scripts/gen-large-fixture.ts
```

The last command generates a deterministic 1 MiB performance fixture at `tests/fixtures/generated/large.md`. See [SPEC.md](SPEC.md) for behavior and acceptance criteria and [PLAN.md](PLAN.md) for the implementation plan.
