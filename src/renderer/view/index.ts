/** Reading view + view controller (owner: W3 / chatgpt-b). */
import type { AppContext } from '../lib/context';
import { ViewControllerImpl } from './controller';

export function install(ctx: AppContext): void {
  ctx.view = new ViewControllerImpl(ctx);
}
