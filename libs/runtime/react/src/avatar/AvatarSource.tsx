import { useCallback, useState, type ReactNode } from 'react';

import type { AvatarRef, UploadedAvatar } from '@chatic/data-model';

import { useAvatarImages } from './hooks/useAvatarImages';

export interface AvatarSourceProps {
    avatar: AvatarRef | null | undefined;
    children: (src: string | undefined, reject: () => void) => ReactNode;
}

const canObserve = () => typeof IntersectionObserver !== 'undefined';

const UploadedAvatarSource = ({
    avatar,
    children,
}: { avatar: UploadedAvatar } & Pick<AvatarSourceProps, 'children'>) => {
    const [isVisible, setIsVisible] = useState(() => !canObserve());
    const { srcs, reject } = useAvatarImages([avatar], isVisible);

    const watch = useCallback((wrapper: HTMLSpanElement | null) => {
        if (!wrapper || !canObserve()) return undefined;
        let target: Element | null = null;
        const sight = new IntersectionObserver(entries => setIsVisible(entries[entries.length - 1].isIntersecting));
        const follow = () => {
            if (wrapper.firstElementChild === target) return;
            sight.disconnect();
            target = wrapper.firstElementChild;
            if (target) sight.observe(target);
        };
        const swaps = new MutationObserver(follow);
        swaps.observe(wrapper, { childList: true });
        follow();
        return () => {
            swaps.disconnect();
            sight.disconnect();
        };
    }, []);

    return (
        <span
            ref={watch}
            style={{ display: 'contents' }}
            onErrorCapture={event => reject(0, (event.target as Element).getAttribute('src'))}
        >
            {children(srcs[0], () => reject(0, srcs[0]))}
        </span>
    );
};

export const AvatarSource = ({ avatar, children }: AvatarSourceProps) => {
    if (avatar?.kind === 'upload') return <UploadedAvatarSource avatar={avatar}>{children}</UploadedAvatarSource>;
    return <>{children(avatar?.kind === 'inline' ? avatar.src : undefined, () => undefined)}</>;
};
