import type { ShareDestinationKind, ShareDestinationRow, ShareDestinationsSnapshot, ShareIntake } from '@chatic/ports';

export type FetchShareIntakePayload = {
    id: string;
};

export type FetchShareIntakeErrorCode = 'INVALID' | 'GONE' | 'INTERNAL';

export type OnFetchShareIntakePayload = ShareIntake;

export type ReleaseShareIntakePayload = {
    id: string;
    discard: boolean;
};

export type OnReleaseShareIntakePayload = Record<string, never>;

export type { ShareDestinationKind };

export type { ShareDestinationRow };

export type { ShareDestinationsSnapshot };

export type SaveShareDestinationsPayload = {
    snapshot: ShareDestinationsSnapshot | null;
};

export type SaveShareDestinationsErrorCode = 'INVALID' | 'INTERNAL';

export type OnSaveShareDestinationsPayload = Record<string, never>;
