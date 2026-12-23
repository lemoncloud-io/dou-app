import type { PickedShellAttachment, RefusedAttachment } from './attachment-picker';

export type FetchShareIntakePayload = {
    id: string;
};

export type FetchShareIntakeErrorCode = 'INVALID' | 'GONE' | 'INTERNAL';

export type OnFetchShareIntakePayload = {
    items: PickedShellAttachment[];
    refused: RefusedAttachment[];
    text?: string;
};

export type ReleaseShareIntakePayload = {
    id: string;
    discard: boolean;
};

export type OnReleaseShareIntakePayload = Record<string, never>;

export type ShareDestinationKind = 'self' | 'dm' | 'group';

export type ShareDestinationRow = {
    id: string;
    cid: string;
    kind: ShareDestinationKind;
    title: string;
    avatarUrl?: string;
};

export type ShareDestinationsSnapshot = {
    version: 1;
    cid: string;
    siteId: string;
    placeName: string;
    savedAt: number;
    rooms: ShareDestinationRow[];
};

export type SaveShareDestinationsPayload = {
    snapshot: ShareDestinationsSnapshot | null;
};

export type SaveShareDestinationsErrorCode = 'INVALID' | 'INTERNAL';

export type OnSaveShareDestinationsPayload = Record<string, never>;
