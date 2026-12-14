import type { DataContext } from './types';
import { RELAY_CLOUD_ID } from '@chatic/data-model';

export const isForeignContext = (context: DataContext): boolean =>
    context.socketCid != null && (context.cid || RELAY_CLOUD_ID) !== context.socketCid;
