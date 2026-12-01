/**
 * Renderer bootstrap (PHASE 0, owner: coordinator). Install order matters: theme → shell (creates ctx.layout,
 * replaces ctx.ui) → view (ctx.view) → modules. A failing module must not break the others.
 */
import './styles/index.css';
import { createContext, type AppContext } from './lib/context';
import { installHotkeys } from './lib/hotkeys';
import { install as installTheme } from './ui/theme';
import { install as installShell } from './ui/shell';
import { install as installView } from './view';
import { install as installSourceView } from './ui/source';
import { install as installOutline } from './ui/outline';
import { install as installStatusBar } from './ui/statusbar';
import { install as installWelcome } from './ui/welcome';
import { install as installContextMenu } from './ui/contextmenu';
import { install as installDrop } from './ui/drop';
import { install as installCommands } from './ui/commands';
import { install as installSearch } from './ui/search';
import { install as installPalette } from './ui/palette';
import { install as installSwitcher } from './ui/switcher';
import { install as installSettings } from './ui/settings';
import { install as installPdf } from './ui/pdf';

const MODULES: [string, (ctx: AppContext) => void][] = [
  ['theme', installTheme],
  ['shell', installShell],
  ['view', installView],
  ['source', installSourceView],
  ['outline', installOutline],
  ['statusbar', installStatusBar],
  ['welcome', installWelcome],
  ['contextmenu', installContextMenu],
  ['drop', installDrop],
  ['commands', installCommands],
  ['search', installSearch],
  ['palette', installPalette],
  ['switcher', installSwitcher],
  ['settings', installSettings],
  ['pdf', installPdf],
];

async function boot(): Promise<void> {
  const initial = await window.itzli.getInitialState();
  const ctx = createContext(window.itzli, initial);
  for (const [name, install] of MODULES) {
    try {
      install(ctx);
    } catch (err) {
      console.error(`[itzli] module "${name}" failed to install`, err);
    }
  }
  installHotkeys(ctx);
  ctx.start();
  (window as unknown as { __itzli?: AppContext }).__itzli = ctx;
}

void boot();
