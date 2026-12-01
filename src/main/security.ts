import { shell } from 'electron';
import type { Session, WebContents } from 'electron';

const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const e2e = process.env['ITZLI_E2E'] === '1';
const hook = globalThis as typeof globalThis & { __itzliOpenedUrls?: string[] };

if (e2e) hook.__itzliOpenedUrls = [];

export async function openExternal(raw: unknown): Promise<boolean> {
  if (typeof raw !== 'string' || !/^(?:https?:\/\/|mailto:)/i.test(raw)) return false;
  try {
    const url = new URL(raw);
    if (!EXTERNAL_PROTOCOLS.has(url.protocol)) return false;
    if (e2e) hook.__itzliOpenedUrls?.push(raw);
    else await shell.openExternal(url.href);
    return true;
  } catch {
    return false;
  }
}

export function hardenSession(session: Session): void {
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
}

export function hardenContents(contents: WebContents): void {
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    void openExternal(url);
    return { action: 'deny' };
  });
}
