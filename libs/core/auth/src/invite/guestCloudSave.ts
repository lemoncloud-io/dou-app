import { httpErrorReason, httpErrorStatus } from '../session/utils/httpError';

export type CloudLinkedAccount = { state: 'account'; uid: string } | { state: 'other' };

export interface DeviceCloudRecord {
    id: string;
    name?: string;
    linkedAccount?: CloudLinkedAccount;
}

export interface JoinedCloudRecord {
    id: string;
    name?: string;
    isOwner?: boolean;
}

export interface GuestSaveCandidate {
    id: string;
    name?: string;
    checked: boolean;
}

export type GuestSaveOutcome = 'saved' | 'conflict' | 'hidden' | 'retry';

export interface GuestSaveCandidateInput {
    deviceClouds: readonly DeviceCloudRecord[];
    joinedIds: ReadonlySet<string>;
    ownedIds: ReadonlySet<string>;
    linkable?: Readonly<Record<string, boolean | undefined>>;
    skipped?: ReadonlySet<string>;
    paired?: boolean;
}

export const guestSaveCandidates = (input: GuestSaveCandidateInput): GuestSaveCandidate[] => {
    if (input.paired) return [];
    return input.deviceClouds
        .filter(cloud => !cloud.linkedAccount)
        .filter(cloud => !input.joinedIds.has(cloud.id) && !input.ownedIds.has(cloud.id))
        .filter(cloud => !input.skipped?.has(cloud.id))
        .map(cloud => ({ id: cloud.id, name: cloud.name, checked: input.linkable?.[cloud.id] !== false }));
};

export const classifyLinkGuestError = (error: unknown): GuestSaveOutcome => {
    const status = httpErrorStatus(error);
    if (status === 409) return 'conflict';
    if (status === 403 || status === 404) return 'hidden';
    return 'retry';
};

export const isAnotherAccountLinked = (error: unknown): boolean =>
    httpErrorReason(error).includes('another account is already linked');

export interface GuestSaveResult {
    id: string;
    outcome: GuestSaveOutcome;
    error?: unknown;
}

export const saveGuestClouds = async (
    ids: readonly string[],
    linkGuest: (id: string) => Promise<unknown>,
    onResult?: (result: GuestSaveResult) => void | Promise<void>
): Promise<GuestSaveResult[]> => {
    const results: GuestSaveResult[] = [];
    for (const id of ids) {
        let result: GuestSaveResult;
        try {
            await linkGuest(id);
            result = { id, outcome: 'saved' };
        } catch (error) {
            result = { id, outcome: classifyLinkGuestError(error), error };
        }
        results.push(result);
        await onResult?.(result);
    }
    return results;
};

export const summarizeGuestSave = (results: readonly GuestSaveResult[]) => {
    const done = results.filter(result => result.outcome === 'saved').length;
    const retryIds = results.filter(result => result.outcome === 'retry').map(result => result.id);
    return { total: results.length, done, retryIds, allSaved: done === results.length };
};

export const linkedAccountAfterSave = (result: GuestSaveResult, accountUid: string): CloudLinkedAccount | undefined => {
    if (result.outcome === 'saved') return { state: 'account', uid: accountUid };
    if (result.outcome === 'conflict' && isAnotherAccountLinked(result.error)) return { state: 'other' };
    return undefined;
};

export type JoinedCloudRowKind = 'joined' | 'deviceOnly';

export interface JoinedCloudRow {
    id: string;
    name?: string;
    kind: JoinedCloudRowKind;
}

export interface JoinedCloudMergeInput {
    server: readonly JoinedCloudRecord[];
    device: readonly DeviceCloudRecord[];
    accountUid: string | null;
}

export interface JoinedCloudMerge {
    rows: JoinedCloudRow[];
    hiddenSavedCount: number;
}

export const mergeJoinedClouds = ({ server, device, accountUid }: JoinedCloudMergeInput): JoinedCloudMerge => {
    const joined = accountUid ? server.filter(cloud => !cloud.isOwner) : [];
    const joinedIds = new Set(joined.map(cloud => cloud.id));
    const rows: JoinedCloudRow[] = joined.map(cloud => ({ id: cloud.id, name: cloud.name, kind: 'joined' }));
    let hiddenSavedCount = 0;
    for (const cloud of device) {
        if (joinedIds.has(cloud.id)) continue;
        const linked = cloud.linkedAccount;
        if (!linked) {
            rows.push({ id: cloud.id, name: cloud.name, kind: 'deviceOnly' });
            continue;
        }
        if (linked.state === 'account' && linked.uid !== accountUid) hiddenSavedCount += 1;
    }
    return { rows, hiddenSavedCount: accountUid ? 0 : hiddenSavedCount };
};

export const adoptJoinedDeviceClouds = (
    device: readonly DeviceCloudRecord[],
    joinedIds: ReadonlySet<string>,
    accountUid: string
): DeviceCloudRecord[] =>
    device
        .filter(cloud => !cloud.linkedAccount && joinedIds.has(cloud.id))
        .map(cloud => ({ ...cloud, linkedAccount: { state: 'account', uid: accountUid } }));
