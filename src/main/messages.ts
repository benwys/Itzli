import { app } from 'electron';
import type { LanguageSetting } from '../shared/settings';

const messages = {
  en: {
    openFile: 'Open file…',
    markdown: 'Markdown',
    text: 'Text',
    all: 'All files',
    exportPdf: 'Export to PDF…',
    savePdf: 'Save',
    pdfPath: 'Select a PDF destination in the save dialog',
    taskUnavailable: 'Task updates are unavailable for this document',
    taskConflict: 'The checkbox line changed on disk',
    taskReadOnly: 'The file is read-only',
    imageUnavailable: 'Could not copy this image',
  },
  pl: {
    openFile: 'Otwórz plik…',
    markdown: 'Markdown',
    text: 'Tekst',
    all: 'Wszystkie pliki',
    exportPdf: 'Eksportuj do PDF…',
    savePdf: 'Zapisz',
    pdfPath: 'Wybierz miejsce zapisu PDF w oknie dialogowym',
    taskUnavailable: 'Zmiana zadań jest niedostępna dla tego dokumentu',
    taskConflict: 'Linia z zadaniem zmieniła się na dysku',
    taskReadOnly: 'Plik jest tylko do odczytu',
    imageUnavailable: 'Nie udało się skopiować obrazu',
  },
};

export function mainMessages(language: LanguageSetting): (typeof messages)['en'] {
  const resolved = language === 'auto' ? (app.getLocale().startsWith('pl') ? 'pl' : 'en') : language;
  return messages[resolved];
}
