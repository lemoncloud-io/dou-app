import { useCallback, useReducer, useSyncExternalStore } from 'react';

import { avatarKey, type AvatarRef } from '@chatic/data-model';
import { slotKeyOf } from '@chatic/runtime/api';
import { avatarImages } from '@chatic/runtime/api/avatar';

import { useVerifiedClouds } from '../../connection';

export interface ShownAvatars {
    srcs: (string | undefined)[];
    reject(index: number, failedSrc: string | null | undefined): void;
}

export const useAvatarImages = (avatars: readonly (AvatarRef | null | undefined)[], isVisible = true): ShownAvatars => {
    const images = avatarImages();
    const verified = useVerifiedClouds();
    const [, rerender] = useReducer((n: number) => n + 1, 0);
    const uploads = avatars.flatMap(avatar => (avatar?.kind === 'upload' ? [avatar] : []));
    const signature = uploads
        .map(avatar => `${avatarKey(avatar)}?${verified.includes(slotKeyOf(avatar.cid))}`)
        .join('\n');

    const subscribe = useCallback(
        (changed: () => void) => {
            if (!images || !signature) return () => undefined;
            let isAlive = true;
            const load = () => {
                if (!isVisible) return;
                for (const avatar of uploads) {
                    if (images.peek(avatar)) continue;
                    void images.load(avatar, { canRead: verified.includes(slotKeyOf(avatar.cid)) }).then(src => {
                        if (isAlive && src) changed();
                    });
                }
            };
            const releases = isVisible ? uploads.map(avatar => images.hold(avatar)) : [];
            const unsubscribe = images.subscribe(() => {
                changed();
                load();
            });
            load();
            return () => {
                isAlive = false;
                unsubscribe();
                releases.forEach(release => release());
            };
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `signature` names every upload and its connection
        [images, isVisible, signature]
    );
    useSyncExternalStore(subscribe, () => uploads.map(avatar => images?.peek(avatar) ?? '').join('\n'));

    const srcOf = (avatar: AvatarRef | null | undefined): string | undefined => {
        if (!avatar || avatar.kind === 'none') return undefined;
        return avatar.kind === 'inline' ? avatar.src : (images?.peek(avatar) ?? avatar.legacy);
    };

    const reject = useCallback(
        (index: number, failedSrc: string | null | undefined) => {
            const avatar = avatars[index];
            if (avatar?.kind !== 'upload' || !images || !failedSrc || images.peek(avatar) !== failedSrc) return;
            images.reject(avatar);
            rerender();
        },
        [avatars, images]
    );

    return { srcs: avatars.map(srcOf), reject };
};
