import { RELAY_CLOUD_ID } from './channelScope';

export type AvatarRef =
    | { kind: 'upload'; cid: string; uploadId: string; legacy?: string }
    | { kind: 'inline'; src: string }
    | { kind: 'none' };

export type UploadedAvatar = Extract<AvatarRef, { kind: 'upload' }>;

export interface AvatarSource {
    cid?: string;
    uploadId?: string | null;
    legacy?: string | null;
}

export const NO_AVATAR: AvatarRef = { kind: 'none' };

export const avatarOf = ({ cid, uploadId, legacy }: AvatarSource): AvatarRef => {
    const src = legacy?.trim() ? legacy : undefined;
    if (uploadId) {
        return { kind: 'upload', cid: cid || RELAY_CLOUD_ID, uploadId, ...(src ? { legacy: src } : {}) };
    }
    return src ? { kind: 'inline', src } : NO_AVATAR;
};

export const recordAvatar = (record: object | null | undefined): AvatarRef => {
    if (!record) return NO_AVATAR;
    const { cid, uploadId, thumbnail, photo } = record as {
        cid?: string;
        uploadId?: string | null;
        thumbnail?: string | null;
        photo?: string | null;
    };
    return avatarOf({ cid, uploadId, legacy: thumbnail || photo });
};

export const accountAvatar = (account: object | null | undefined): AvatarRef => {
    if (!account) return NO_AVATAR;
    const { uploadId, photo, thumbnail } = account as {
        uploadId?: string | null;
        photo?: string | null;
        thumbnail?: string | null;
    };
    return avatarOf({ cid: RELAY_CLOUD_ID, uploadId, legacy: photo || thumbnail });
};

export const firstAvatar = (...avatars: (AvatarRef | null | undefined)[]): AvatarRef =>
    avatars.find((avatar): avatar is AvatarRef => !!avatar && avatar.kind !== 'none') ?? NO_AVATAR;

export const avatarKey = (avatar: AvatarRef | null | undefined): string => {
    if (!avatar || avatar.kind === 'none') return '';
    return avatar.kind === 'upload' ? `upload:${avatar.cid}/${avatar.uploadId}` : `inline:${avatar.src}`;
};

export const sameAvatar = (a: AvatarRef | null | undefined, b: AvatarRef | null | undefined): boolean =>
    avatarKey(a) === avatarKey(b);

export const draftAvatar = (
    change: { dataUrl: string } | null | undefined,
    current: AvatarRef | null | undefined
): AvatarRef => {
    if (change === undefined) return current ?? NO_AVATAR;
    return change ? { kind: 'inline', src: change.dataUrl } : NO_AVATAR;
};

export const withoutLegacy = (avatar: AvatarRef): AvatarRef =>
    avatar.kind === 'upload' ? { kind: 'upload', cid: avatar.cid, uploadId: avatar.uploadId } : avatar;

export const hasAvatar = (avatar: AvatarRef | null | undefined): boolean => !!avatar && avatar.kind !== 'none';
