import type { ItzliApi } from '../shared/api';

declare global {
  interface Window {
    itzli: ItzliApi;
  }
}

export {};
