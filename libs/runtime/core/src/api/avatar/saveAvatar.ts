import { RELAY_CLOUD_ID, type PutResult } from '@chatic/data-model';
import { uploadAvatar } from '@chatic/data-repositories';

import { getCloudRepositories, holdCloud } from '../data/dataCommands';
import { getGlobalSessionContext, getRelaySessionUser } from '../session/sessionReads';
import { configuredAvatars, type AvatarFile } from './avatarHost';

export interface PickedAvatar<F extends AvatarFile = AvatarFile> {
    file: F;
    dataUrl: string;
}

export type AvatarChange<F extends AvatarFile = AvatarFile> = PickedAvatar<F> | null | undefined;

export type AvatarFields<K extends string> = { uploadId?: string } & { [key in K]?: string };

export class AvatarSaveError extends Error {
    constructor(message: string) {
        super(`[avatar] ${message}`);
        this.name = 'AvatarSaveError';
    }
}

const UPLOAD_LIMIT_MS = 30_000;

const canShellRead = async (cid: string): Promise<boolean> => {
    try {
        return await getCloudRepositories(cid).chat.canReadUploads();
    } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'RUNTIME_NOT_AVAILABLE') return false;
        throw new AvatarSaveError('the runtime did not answer');
    }
};

const selection = () => {
    const { cloud, relay } = getGlobalSessionContext();
    const cid = cloud.cloudId || RELAY_CLOUD_ID;
    return { cid, siteId: cid === RELAY_CLOUD_ID ? relay.siteId : cloud.siteId };
};

const accountId = () => getRelaySessionUser()?.['id'];

const transferLimit = () => {
    const controller = new AbortController();
    const expired = new Promise<PutResult>(resolve =>
        controller.signal.addEventListener('abort', () => resolve({ kind: 'no-response', reason: 'system' }), {
            once: true,
        })
    );
    const timer = setTimeout(() => controller.abort(), UPLOAD_LIMIT_MS);
    return { signal: controller.signal, expired, clear: () => clearTimeout(timer) };
};

const uploadTo = async (cid: string, file: AvatarFile): Promise<string | null> => {
    const avatars = configuredAvatars();
    if (!avatars) return null;
    const { host, images, uploads, serversWithoutPublicUploads } = avatars;
    const known = uploads.get(file)?.get(cid);
    if (known) return known;
    if (serversWithoutPublicUploads.has(cid) || !(await canShellRead(cid))) return null;

    const release = holdCloud(cid);
    const limit = transferLimit();
    try {
        const { chat } = getCloudRepositories(cid);
        const result = await uploadAvatar(file, {
            start: input => chat.startUploads(input),
            complete: input => chat.completeUploads(input),
            put: (target, body, label) =>
                Promise.race([host.put(target, body, label, undefined, limit.signal), limit.expired]),
        });
        if (result.status === 'unsupported') {
            serversWithoutPublicUploads.add(cid);
            return null;
        }
        if (result.status === 'failed') throw new AvatarSaveError('the image was not uploaded');
        uploads.set(file, (uploads.get(file) ?? new Map<string, string>()).set(cid, result.uploadId));
        await images.put(cid, result.uploadId, file).catch(() => undefined);
        return result.uploadId;
    } finally {
        limit.clear();
        release();
    }
};

export const avatarFieldsOf = async <K extends 'thumbnail' | 'photo'>(
    change: AvatarChange,
    { cid, field }: { cid: string; field: K }
): Promise<AvatarFields<K>> => {
    if (change === undefined) return {};
    const inline = (src: string) => ({ uploadId: '', [field]: src }) as AvatarFields<K>;
    if (change === null) return inline('');
    const account = accountId();
    const uploadId = await uploadTo(cid, change.file);
    if (accountId() !== account) throw new AvatarSaveError('the account changed during the upload');
    return uploadId ? ({ uploadId } as AvatarFields<K>) : inline(change.dataUrl);
};

export const uploadPublicImage = async (file: AvatarFile, { cid }: { cid: string }): Promise<string> => {
    const account = accountId();
    const uploadId = await uploadTo(cid, file);
    if (accountId() !== account) throw new AvatarSaveError('the account changed during the upload');
    if (!uploadId) throw new AvatarSaveError('this server or app cannot keep public images');
    return uploadId;
};

export const selectedCloudAvatar = async (
    pending: AvatarChange | Promise<AvatarChange>
): Promise<AvatarFields<'thumbnail'>> => {
    if (!pending) return avatarFieldsOf(pending, { cid: RELAY_CLOUD_ID, field: 'thumbnail' });
    const { cid, siteId } = selection();
    const change = await pending;
    const fields = await avatarFieldsOf(change, { cid, field: 'thumbnail' });
    const now = selection();
    if (now.cid !== cid || now.siteId !== siteId) {
        throw new AvatarSaveError('the cloud or place changed during the upload');
    }
    return fields;
};
