import { app, session } from 'electron';
import { join, resolve } from 'node:path';
import { HELP, parseArgv } from './cli';
import { isRecord } from './config';
import { registerIpc } from './ipc';
import { asAbsolutePath, Profile } from './profile';
import { hardenSession } from './security';
import { ReaderWindows } from './windows';

const { paths, action } = parseArgv(process.argv, process.cwd(), process.defaultApp);
const profileOverride = process.env['ITZLI_USER_DATA'];
app.setName('Itzli');
app.setPath('userData', profileOverride ? resolve(profileOverride) : join(app.getPath('appData'), 'Itzli'));

if (action !== 'open') {
  process.stdout.write(action === 'help' ? HELP : `${app.getVersion()}\n`);
  app.quit();
} else if (!app.requestSingleInstanceLock({ paths })) {
  app.quit();
} else {
  async function openPaths(windows: ReaderWindows, files: string[]): Promise<void> {
    if (files.length === 0) windows.focusLastWindow();
    else for (const path of files) await windows.openPath(path);
  }

  let profile: Profile | undefined;
  const ready = app.whenReady().then(async () => {
    profile = new Profile(app.getPath('userData'));
    hardenSession(session.defaultSession);
    const windows = new ReaderWindows(profile);
    registerIpc(windows);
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
  app.on('will-quit', () => profile?.flush());
  app.on('window-all-closed', () => app.quit());
}
