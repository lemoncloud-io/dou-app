import type {
    SaveShareDestinationsErrorCode,
    ShareDestinationRow,
    ShareDestinationsSnapshot,
    WebMessageData,
    WebMessageHandlerResponse,
} from '@chatic/bridge-messages';
import type { IShareIntakeBridge } from '../../bridge';
import type { ILogService } from '../../services';
import { toError } from './attachmentPickerHandlers';

export const SHARE_DESTINATIONS_MAX = 300;
const TITLE_MAX = 200;
const ID_MAX = 128;
const KINDS: readonly ShareDestinationRow['kind'][] = ['self', 'dm', 'group'];

const isText = (value: unknown, max: number): value is string =>
    typeof value === 'string' && value.length > 0 && value.length <= max;

const isAvatarUrl = (value: unknown): boolean => {
    if (value === undefined) return true;
    if (typeof value !== 'string' || value.length > 2048) return false;
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
};

const isRow = (value: unknown): value is ShareDestinationRow => {
    const row = value as Partial<ShareDestinationRow> | null;
    return (
        !!row &&
        isText(row.id, ID_MAX) &&
        isText(row.cid, ID_MAX) &&
        KINDS.includes(row.kind as ShareDestinationRow['kind']) &&
        isText(row.title, TITLE_MAX) &&
        isAvatarUrl(row.avatarUrl)
    );
};

export const isShareDestinationsSnapshot = (value: unknown): value is ShareDestinationsSnapshot => {
    const snapshot = value as Partial<ShareDestinationsSnapshot> | null;
    return (
        !!snapshot &&
        snapshot.version === 1 &&
        isText(snapshot.cid, ID_MAX) &&
        isText(snapshot.siteId, ID_MAX) &&
        typeof snapshot.placeName === 'string' &&
        snapshot.placeName.length <= TITLE_MAX &&
        typeof snapshot.savedAt === 'number' &&
        Number.isFinite(snapshot.savedAt) &&
        Array.isArray(snapshot.rooms) &&
        snapshot.rooms.length <= SHARE_DESTINATIONS_MAX &&
        snapshot.rooms.every(row => isRow(row) && row.cid === snapshot.cid)
    );
};

const cleanRow = ({ id, cid, kind, title, avatarUrl }: ShareDestinationRow): ShareDestinationRow => ({
    id,
    cid,
    kind,
    title,
    ...(avatarUrl ? { avatarUrl } : {}),
});

export type ReadShareCredential = (snapshot: ShareDestinationsSnapshot) => Promise<object | null>;

export const createShareDestinationsHandler = (
    intake: IShareIntakeBridge,
    logger: ILogService,
    readCredential: ReadShareCredential
) => {
    let queue: Promise<unknown> = Promise.resolve();
    const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
        const run = queue.then(work, work);
        queue = run.catch(() => undefined);
        return run;
    };

    const handleSaveShareDestinations = (
        message: WebMessageData<'SaveShareDestinations'>
    ): Promise<WebMessageHandlerResponse<'SaveShareDestinations'>> => inTurn(() => save(message));

    const save = async (
        message: WebMessageData<'SaveShareDestinations'>
    ): Promise<WebMessageHandlerResponse<'SaveShareDestinations'>> => {
        const { snapshot } = (message.data ?? {}) as Partial<WebMessageData<'SaveShareDestinations'>['data']>;
        if (snapshot !== null && !isShareDestinationsSnapshot(snapshot)) {
            return {
                type: 'OnSaveShareDestinations' as const,
                success: false,
                error: { code: 'INVALID', message: 'snapshot must be null or a version 1 snapshot' },
            };
        }
        try {
            const json = snapshot ? JSON.stringify({ ...snapshot, rooms: snapshot.rooms.map(cleanRow) }) : null;
            const credential = snapshot ? await readCredential(snapshot).catch(() => null) : null;
            await intake.saveDestinations(json, credential ? JSON.stringify(credential) : null);
            logger.info(
                'file.share_destinations_saved',
                snapshot
                    ? `SaveShareDestinations: ${snapshot.rooms.length} rooms, credential ${credential ? 'yes' : 'no'}`
                    : 'SaveShareDestinations: cleared'
            );
            return { type: 'OnSaveShareDestinations' as const, success: true, data: {} };
        } catch (e) {
            const error = toError<SaveShareDestinationsErrorCode>(e, [], 'INTERNAL');
            logger.warn('file.share_destinations_failed', `SaveShareDestinations failed: ${error.code}`);
            return { type: 'OnSaveShareDestinations' as const, success: false, error };
        }
    };

    return { handleSaveShareDestinations };
};
