/** i18n namespace "shell" (pl). Keys: "shell.<feature>.<name>". Owner: W5 / agy-b. */
const messages: Record<string, string> = {
  'shell.modal.close': 'Zamknij',
  'shell.prompt.empty': 'Brak wyników',

  'shell.header.switchToSource': 'Przełącz na widok źródła',
  'shell.header.switchToReading': 'Przełącz na widok czytania',
  'shell.header.toggleOutline': 'Pokaż/ukryj konspekt',
  'shell.header.moreOptions': 'Więcej opcji',

  'shell.menu.readingView': 'Widok czytania',
  'shell.menu.sourceView': 'Widok źródła',
  'shell.menu.find': 'Znajdź…',
  'shell.menu.exportPdf': 'Eksportuj do PDF…',
  'shell.menu.reload': 'Wczytaj ponownie',
  'shell.menu.foldAll': 'Zwiń wszystko',
  'shell.menu.unfoldAll': 'Rozwiń wszystko',
  'shell.menu.showInFolder': 'Pokaż w menedżerze plików',
  'shell.menu.copyPath': 'Kopiuj ścieżkę',
  'shell.menu.settings': 'Ustawienia',

  'shell.banner.deleted': 'Ten plik został usunięty lub przeniesiony z dysku.',
  'shell.banner.readError': 'Nie udało się odczytać „{path}”: {message}',
  'shell.banner.retry': 'Spróbuj ponownie',
  'shell.banner.openOther': 'Otwórz inny plik…',
  'shell.banner.closeWindow': 'Zamknij okno',

  'shell.sidebar.resizeHandle': 'Zmień szerokość panelu konspektu',

  'shell.notice.largeFile': 'Ten plik jest duży ({size} MB) — renderowanie może chwilę potrwać.',
  'shell.notice.pathCopied': 'Skopiowano ścieżkę pliku',
};

export default messages;
