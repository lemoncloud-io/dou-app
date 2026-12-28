import type { PutResult, UploadPutTarget } from '@chatic/data-model';

import type { AvatarBlob, AvatarImageAnswer, AvatarImageCache, AvatarImages } from './AvatarImages';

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

export interface AvatarRuntime {
    readonly host: AvatarHost;
    readonly images: AvatarImages;
    readonly uploads: WeakMap<object, Map<string, string>>;
    readonly serversWithoutPublicUploads: Set<string>;
}
