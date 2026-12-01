/** i18n namespace "shell" (en). Keys: "shell.<feature>.<name>". Owner: W5 / agy-b. */
const messages: Record<string, string> = {
  'shell.modal.close': 'Close',
  'shell.prompt.empty': 'No results',

  'shell.header.switchToSource': 'Switch to source view',
  'shell.header.switchToReading': 'Switch to reading view',
  'shell.header.toggleOutline': 'Toggle outline',
  'shell.header.moreOptions': 'More options',

  'shell.menu.readingView': 'Reading view',
  'shell.menu.sourceView': 'Source view',
  'shell.menu.find': 'Find…',
  'shell.menu.exportPdf': 'Export to PDF…',
  'shell.menu.reload': 'Reload file',
  'shell.menu.foldAll': 'Fold all',
  'shell.menu.unfoldAll': 'Unfold all',
  'shell.menu.showInFolder': 'Show in file manager',
  'shell.menu.copyPath': 'Copy file path',
  'shell.menu.settings': 'Settings',

  'shell.banner.deleted': 'This file was deleted or moved from disk.',
  'shell.banner.readError': 'Could not read "{path}": {message}',
  'shell.banner.retry': 'Retry',
  'shell.banner.openOther': 'Open another file…',
  'shell.banner.closeWindow': 'Close window',

  'shell.sidebar.resizeHandle': 'Resize outline sidebar',

  'shell.notice.largeFile': 'This file is large ({size} MB); rendering may take a moment.',
  'shell.notice.pathCopied': 'File path copied to clipboard',
};

export default messages;
