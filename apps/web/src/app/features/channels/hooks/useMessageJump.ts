import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { isInJoinWindow } from '@chatic/runtime-react';
import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { isJumpTargetFor, useMessageJumpStore } from '../../../stores/useMessageJumpStore';
import type { ClientChatView } from '../types';
import { clearSearchKeyword, markSearchKeyword } from '../utils/searchKeywordMarks';
import type { LoadMoreOptions } from './useRoomChats';

const MAX_JUMP_PAGES = 8;
const HIGHLIGHT_FADE_IN_MS = 150;
const HIGHLIGHT_HOLD_MS = 1400;
const HIGHLIGHT_FADE_OUT_MS = 600;
const HIGHLIGHT_MS = HIGHLIGHT_FADE_IN_MS + HIGHLIGHT_HOLD_MS + HIGHLIGHT_FADE_OUT_MS;
const SMOOTH_SCROLL_SCREENS = 2;
const GLIDE_SCREENS = 0.75;
const SPRING_EASING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const HIGHLIGHT_CLASSNAMES = [
    'relative',
    'isolate',
    "before:content-['']",
    'before:absolute',
    'before:inset-x-2',
    'before:-inset-y-1',
    'before:-z-10',
    'before:rounded-lg',
    'before:bg-primary/[0.08]',
    'before:pointer-events-none',
];

const added = new WeakMap<HTMLElement, string[]>();
const pendingDrops = new Map<string, ReturnType<typeof setTimeout>>();
const fades = new WeakMap<HTMLElement, Animation>();

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const fadeHighlight = (node: HTMLElement) => {
    if (prefersReducedMotion() || typeof node.animate !== 'function') return;
    try {
        fades.set(
            node,
            node.animate(
                [
                    { opacity: 0, transform: 'scale(0.96)', offset: 0, easing: SPRING_EASING },
                    { opacity: 1, transform: 'scale(1)', offset: HIGHLIGHT_FADE_IN_MS / HIGHLIGHT_MS },
                    {
                        opacity: 1,
                        offset: (HIGHLIGHT_FADE_IN_MS + HIGHLIGHT_HOLD_MS) / HIGHLIGHT_MS,
                        easing: 'ease-in',
                    },
                    { opacity: 0, offset: 1 },
                ],
                { duration: HIGHLIGHT_MS, fill: 'forwards', pseudoElement: '::before' }
            )
        );
    } catch {
        fades.delete(node);
    }
};

const offsetFromCenter = (container: HTMLElement, node: HTMLElement) => {
    const view = container.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return box.top + box.height / 2 - (view.top + view.height / 2);
};

const glideTo = (container: HTMLElement, node: HTMLElement, block: ScrollLogicalPosition) => {
    const offset = offsetFromCenter(container, node);
    const runway = container.clientHeight * GLIDE_SCREENS;
    if (Math.abs(offset) > runway && typeof container.scrollBy === 'function') {
        container.scrollBy({ top: offset - Math.sign(offset) * runway });
    }
    node.scrollIntoView({ block, behavior: 'smooth' });
};

const scrollToNode = (
    container: HTMLElement,
    node: HTMLElement,
    block: ScrollLogicalPosition,
    firstLook: boolean,
    glide: boolean
) => {
    if (!firstLook || prefersReducedMotion() || container.clientHeight === 0) {
        node.scrollIntoView({ block });
        return;
    }
    if (Math.abs(offsetFromCenter(container, node)) <= container.clientHeight * SMOOTH_SCROLL_SCREENS) {
        node.scrollIntoView({ block, behavior: 'smooth' });
        return;
    }
    if (glide) glideTo(container, node, block);
    else node.scrollIntoView({ block });
};

const releases = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

const highlight = (node: HTMLElement, on: boolean) => {
    clearTimeout(releases.get(node));
    releases.delete(node);
    if (on) {
        const names = HIGHLIGHT_CLASSNAMES.filter(name => !node.classList.contains(name));
        node.classList.add(...names);
        added.set(node, [...(added.get(node) ?? []), ...names]);
        fades.get(node)?.cancel();
        fadeHighlight(node);
        if (fades.has(node)) {
            releases.set(
                node,
                setTimeout(() => {
                    releases.delete(node);
                    node.removeAttribute('data-highlight');
                }, HIGHLIGHT_FADE_IN_MS + HIGHLIGHT_HOLD_MS)
            );
        }
    } else {
        node.classList.remove(...(added.get(node) ?? []));
        added.delete(node);
        fades.get(node)?.cancel();
        fades.delete(node);
    }
    node.toggleAttribute('data-highlight', on);
};

interface UseMessageJumpParams {
    channelId: string;
    containerRef: RefObject<HTMLDivElement | null>;
    messages: ClientChatView[];
    hasMore: boolean;
    isLoadingMore: boolean;
    loadMore: (options?: LoadMoreOptions) => void;
    canLoadMore?: boolean;
    loadUntil: (targetNo: number) => boolean;
    joinedNo?: number;
    threadRootNo?: string;
    onGiveUp?: () => void;
    isFetched?: (chatNo: number) => boolean;
    fetchThrough?: (chatNo: number) => Promise<boolean>;
}

export const useMessageJump = ({
    channelId,
    containerRef,
    messages,
    hasMore,
    isLoadingMore,
    loadMore,
    canLoadMore = true,
    loadUntil,
    joinedNo,
    threadRootNo,
    onGiveUp,
    isFetched,
    fetchThrough,
}: UseMessageJumpParams) => {
    const target = useMessageJumpStore(s => s.target);
    const clear = useMessageJumpStore(s => s.clear);
    const { t } = useTranslation();
    const progressRef = useRef<{
        nonce: number;
        pages: number;
        done: boolean;
        askedOwnPage?: boolean;
        firstLook?: boolean;
    } | null>(null);
    const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const markedRef = useRef(false);
    const onGiveUpRef = useRef(onGiveUp);
    onGiveUpRef.current = onGiveUp;

    useEffect(() => {
        if (!isJumpTargetFor(target, channelId, threadRootNo)) return;
        const container = containerRef.current;
        if (!container) return;

        if (progressRef.current?.nonce !== target.nonce) {
            progressRef.current = { nonce: target.nonce, pages: 0, done: false, firstLook: true };
        }
        const firstLook = progressRef.current.firstLook === true;
        progressRef.current.firstLook = false;
        if (progressRef.current.done) return;

        if (!isInJoinWindow({ chatNo: target.chatNo }, joinedNo)) {
            progressRef.current.done = true;
            if (!target.quiet) toast({ title: t('chat.jumpOutsideJoinWindow') });
            clear();
            onGiveUpRef.current?.();
            return;
        }

        const node = container.querySelector<HTMLElement>(`[data-chat-no="${target.chatNo}"]`);
        if (node) {
            scrollToNode(container, node, target.block ?? 'center', firstLook, !target.quiet);
            if (target.keyword) {
                markSearchKeyword(node, target.keyword);
                markedRef.current = true;
            } else if (markedRef.current) {
                clearSearchKeyword();
                markedRef.current = false;
            }
            if (target.highlight !== false) {
                highlight(node, true);
                if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
                highlightTimerRef.current = setTimeout(() => highlight(node, false), HIGHLIGHT_MS);
            }
            progressRef.current.done = true;
            clear();
            return;
        }

        if (loadUntil(target.chatNo)) return;

        if (
            fetchThrough &&
            isFetched &&
            canLoadMore &&
            messages.length > 0 &&
            !progressRef.current.askedOwnPage &&
            !isFetched(target.chatNo)
        ) {
            progressRef.current.askedOwnPage = true;
            fetchThrough(target.chatNo).catch(() => undefined);
            return;
        }

        if (hasMore && !isLoadingMore && canLoadMore && progressRef.current.pages < MAX_JUMP_PAGES) {
            progressRef.current.pages += 1;
            loadMore({ immediate: true });
            return;
        }

        if (!isLoadingMore && (!hasMore || progressRef.current.pages >= MAX_JUMP_PAGES)) {
            progressRef.current.done = true;
            if (!target.quiet) toast({ title: t('search.messageJumpFailed') });
            clear();
            onGiveUpRef.current?.();
        }
    }, [
        target,
        channelId,
        messages,
        hasMore,
        isLoadingMore,
        loadMore,
        canLoadMore,
        loadUntil,
        containerRef,
        clear,
        t,
        joinedNo,
        threadRootNo,
        isFetched,
        fetchThrough,
    ]);

    useEffect(() => {
        const surface = `${channelId}#${threadRootNo ?? ''}`;
        clearTimeout(pendingDrops.get(surface));
        pendingDrops.delete(surface);
        return () => {
            pendingDrops.set(
                surface,
                setTimeout(() => {
                    pendingDrops.delete(surface);
                    if (isJumpTargetFor(useMessageJumpStore.getState().target, channelId, threadRootNo)) clear();
                }, 0)
            );
        };
    }, [channelId, threadRootNo, clear]);

    useEffect(
        () => () => {
            if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
            if (markedRef.current) clearSearchKeyword();
        },
        []
    );
};
