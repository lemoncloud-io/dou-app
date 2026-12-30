import type { AvatarRef, UploadedAvatar } from '@chatic/data-model';

import { AvatarImages } from '../../engine/avatar/AvatarImages';
import type { AvatarFile, AvatarHost, AvatarRuntime } from '../../engine/avatar/avatarRuntime';
import { runtimeInstance } from '../../engine/runtimeInstance';
import { getCloudRepositories } from '../data/dataCommands';

export type { AvatarFile, AvatarHost, AvatarRuntime };

export const configureAvatars = <F extends AvatarFile>(next: AvatarHost<F> | null): void => {
    runtimeInstance().avatars = next
        ? {
              host: next as AvatarHost,
              images: new AvatarImages({
                  cache: next.cache,
                  fetch: url => next.fetch(url),
                  isOnline: () => next.isOnline(),
                  read: async (cid, uploadId) =>
                      (await getCloudRepositories(cid).chat.readUpload({ id: uploadId })).url,
              }),
              uploads: new WeakMap(),
              serversWithoutPublicUploads: new Set(),
          }
        : null;
};

export const configuredAvatars = (): AvatarRuntime | null => runtimeInstance().avatars;

export const avatarImages = (): AvatarImages | null => configuredAvatars()?.images ?? null;

export const uploadedImageAddress = async ({ cid, uploadId }: UploadedAvatar): Promise<string | null> => {
    try {
        return (await getCloudRepositories(cid).chat.readUpload({ id: uploadId })).url ?? null;
    } catch {
        return null;
    }
};

export const avatarFile = async <F extends AvatarFile = AvatarFile>(avatar: AvatarRef): Promise<F | null> => {
    const avatars = configuredAvatars();
    if (!avatars || avatar.kind === 'none') return null;
    const { host, images } = avatars;
    const release = avatar.kind === 'upload' ? images.hold(avatar) : undefined;
    try {
        const src = avatar.kind === 'inline' ? avatar.src : await images.load(avatar, { canRead: true });
        return src ? ((await host.fileOf(src)) as F) : null;
    } catch {
        return null;
    } finally {
        release?.();
    }
};
