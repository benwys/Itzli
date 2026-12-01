import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CliArguments {
  paths: string[];
  action: 'open' | 'help' | 'version';
}

export const HELP = `Usage: itzli [options] [--] [file ...]

Open each file in its own Itzli window.

  --help      Show this help
  --version   Show the application version
  --          Treat subsequent arguments as file names
`;

function resolveFileArgument(arg: string, cwd: string): string {
  if (arg.startsWith('file://')) {
    try {
      return fileURLToPath(arg);
    } catch {
      // The desktop launcher can supply a file URL. Other inputs use normal path handling.
    }
  }
  return resolve(cwd, arg);
}

export function parseArgv(argv: readonly string[], cwd: string, defaultApp: boolean): CliArguments {
  const paths: string[] = [];
  let action: CliArguments['action'] = 'open';
  let skipAppEntry = defaultApp;
  let positionalOnly = false;

  for (const arg of argv.slice(1)) {
    if (!positionalOnly && arg === '--') {
      positionalOnly = true;
      continue;
    }
    if (!positionalOnly && arg.startsWith('-')) {
      if (!skipAppEntry && arg === '--help') action = 'help';
      if (!skipAppEntry && arg === '--version' && action !== 'help') action = 'version';
      continue;
    }
    if (skipAppEntry) {
      skipAppEntry = false;
      continue;
    }
    if (arg) paths.push(resolveFileArgument(arg, cwd));
  }
  return { paths, action };
}
