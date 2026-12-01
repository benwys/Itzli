import enCommands from './en/commands';
import enCore from './en/core';
import enSettings from './en/settings';
import enShell from './en/shell';
import enView from './en/view';
import plCommands from './pl/commands';
import plCore from './pl/core';
import plSettings from './pl/settings';
import plShell from './pl/shell';
import plView from './pl/view';

export type Dict = Record<string, string>;

export const DICTIONARIES: Record<'en' | 'pl', Dict> = {
  en: { ...enCore, ...enView, ...enShell, ...enCommands, ...enSettings },
  pl: { ...plCore, ...plView, ...plShell, ...plCommands, ...plSettings },
};
