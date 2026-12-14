import type { AppMessageType } from './app-message';

export const ACKED_APP_EVENTS = ['OnNavigate'] as const satisfies readonly AppMessageType[];

export type AckedAppEventType = (typeof ACKED_APP_EVENTS)[number];

export const isAckedAppEvent = (type: string): type is AckedAppEventType =>
    (ACKED_APP_EVENTS as readonly string[]).includes(type);
