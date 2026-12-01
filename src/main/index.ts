import { app, protocol, session } from 'electron';
import { join, resolve } from 'node:path';
import { IPC } from '../shared/ipc';
import { ASSET_SCHEME } from '../shared/paths';
import { serveAsset } from './assets';
import { HELP, parseArgv } from './cli';
import { isRecord } from './config';
import { registerIpc } from './ipc';
import { asAbsolutePath, Profile } from './profile';
import { hardenSession } from './security';
import { Snippets } from './snippets';
import { ReaderWindows } from './windows';

const { paths, action } = parseArgv(process.argv, process.cwd(), process.defaultApp);
const profileOverride = process.env['ITZLI_USER_DATA'];
app.setName('Itzli');
app.setPath('userData', profileOverride ? resolve(profileOverride) : join(app.getPath('appData'), 'Itzli'));

if (action !== 'open') {
  process.stdout.write(action === 'help' ? HELP : `${app.getVersion()}\n`);
  app.exit(0);
} else if (!app.requestSingleInstanceLock({ paths })) {
  app.quit();
} else {
  protocol.registerSchemesAsPrivileged([{
    scheme: ASSET_SCHEME,
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true },
  }]);

  async function openPaths(windows: ReaderWindows, files: string[]): Promise<void> {
    if (files.length === 0) windows.focusLastWindow();
    else for (const path of files) await windows.openPath(path);
  }

  let profile: Profile | undefined;
  let stopSnippets: (() => void) | undefined;
  const ready = app.whenReady().then(async () => {
    profile = new Profile(app.getPath('userData'));
    hardenSession(session.defaultSession);
    protocol.handle(ASSET_SCHEME, serveAsset);
    const windows = new ReaderWindows(profile);
    const snippets = new Snippets(profile.snippetsDir, (items) => windows.broadcast(IPC.snippetsChanged, items));
    try {
      stopSnippets = await snippets.observe();
    } catch (error) {
      console.error('Could not start watching CSS snippets', error);
    }
    registerIpc(windows, snippets);
    await openPaths(windows, paths);
    return windows;
  });
  function startupError(error: unknown): void {
    console.error('Could not start Itzli', error);
    app.quit();
  }
  void ready.catch(startupError);

  app.on('second-instance', (_event, argv, cwd, data: unknown) => {
    const files = isRecord(data) && Array.isArray(data.paths)
      ? data.paths.map(asAbsolutePath).filter((path): path is string => path !== null)
      : parseArgv(argv, cwd, process.defaultApp).paths;
    void ready.then((windows) => openPaths(windows, files)).catch(startupError);
  });
  app.on('will-quit', () => {
    stopSnippets?.();
    profile?.flush();
  });
  app.on('window-all-closed', () => app.quit());
}
