import type { SelfUpdateStatus } from '@chatic/ports';

export type OnUpdateStatusPayload = SelfUpdateStatus;

export type StartUpdateDownloadPayload = {};

export type OnStartUpdateDownloadPayload = {
    success: boolean;
};

export type RestartToUpdatePayload = {};

export type OnRestartToUpdatePayload = {
    success: boolean;
};
