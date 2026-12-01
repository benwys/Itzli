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

  'shell.outline.title': 'Outline',
  'shell.outline.empty': 'No headings',
  'shell.outline.noMatches': 'No matching headings',
  'shell.outline.collapseAll': 'Collapse all',
  'shell.outline.expandAll': 'Expand all',
  'shell.outline.filterToggle': 'Filter headings',
  'shell.outline.filterPlaceholder': 'Filter headings…',
  'shell.outline.clearFilter': 'Clear filter',
  'shell.outline.toggleSection': 'Toggle section',

  'shell.statusbar.words.one': '{count} word',
  'shell.statusbar.words.other': '{count} words',
  'shell.statusbar.chars.one': '{count} character',
  'shell.statusbar.chars.other': '{count} characters',
  'shell.statusbar.documentTooltip': 'Document statistics',
  'shell.statusbar.selectionTooltip': 'Selected text',

  'shell.welcome.subtitle': 'Single-file Markdown reader',
  'shell.welcome.openFile': 'Open file…',
  'shell.welcome.recentTitle': 'Recent files',
  'shell.welcome.recentEmpty': 'No recent files',
  'shell.welcome.clearRecent': 'Clear list',
  'shell.welcome.removeRecent': 'Remove from list',
  'shell.welcome.missingFile': 'File not found',
  'shell.welcome.dropHint': 'Or drag and drop a Markdown file onto this window',

  'shell.drop.hint': 'Drop to open',
  'shell.drop.invalidFile': 'Could not determine the path of the dropped file.',

  'shell.context.copy': 'Copy',
  'shell.context.selectAll': 'Select all',
  'shell.context.find': 'Find in document',
  'shell.context.openLink': 'Open link',
  'shell.context.copyLink': 'Copy link address',
  'shell.context.copyCode': 'Copy code',
  'shell.context.copyImage': 'Copy image',
  'shell.context.showInFolder': 'Show in file manager',
  'shell.context.copiedLink': 'Link address copied',
  'shell.context.copiedCode': 'Code copied',
  'shell.context.copiedImage': 'Image copied',
  'shell.context.copyImageFailed': 'Could not copy image',
};

export default messages;
