import type { AvatarRef, UploadPutTarget, PutResult } from '@chatic/data-model';

import { getCloudRepositories } from '../data/dataCommands';
import { AvatarImages, type AvatarBlob, type AvatarImageAnswer, type AvatarImageCache } from './AvatarImages';

export interface AvatarFile extends AvatarBlob {
    readonly name: string;
}

export interface AvatarHost<F extends AvatarFile = AvatarFile> {
    cache: AvatarImageCache;
    fetch(url: string): Promise<AvatarImageAnswer>;
    isOnline(): boolean;
    put(
        target: UploadPutTarget,
        file: F,
        label: string,
        onProgress?: (sentBytes: number) => void,
        signal?: AbortSignal
    ): Promise<PutResult>;
    fileOf(src: string): Promise<F>;
}

let host: AvatarHost | null = null;
let images: AvatarImages | null = null;

export const configureAvatars = <F extends AvatarFile>(next: AvatarHost<F> | null): void => {
    host = next as AvatarHost | null;
    images = next
        ? new AvatarImages({
              cache: next.cache,
              fetch: url => next.fetch(url),
              isOnline: () => next.isOnline(),
              read: async (cid, uploadId) => (await getCloudRepositories(cid).chat.readUpload({ id: uploadId })).url,
          })
        : null;
};

export const avatarHost = (): AvatarHost | null => host;

export const avatarImages = (): AvatarImages | null => images;

export const avatarFile = async <F extends AvatarFile = AvatarFile>(avatar: AvatarRef): Promise<F | null> => {
    if (!host || avatar.kind === 'none') return null;
    const release = avatar.kind === 'upload' ? images?.hold(avatar) : undefined;
    try {
        const src = avatar.kind === 'inline' ? avatar.src : await images?.load(avatar, { canRead: true });
        return src ? ((await host.fileOf(src)) as F) : null;
    } catch {
        return null;
    } finally {
        release?.();
    }
};
