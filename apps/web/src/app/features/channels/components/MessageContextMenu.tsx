import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { MOTION_DURATION_MS, MOTION_EASING, prefersReducedMotion } from '@chatic/design-system-patterns-mobile';
import { IconCopy, IconDownload, IconEmojiAdd, IconSpinner, IconThread } from '@chatic/design-system-assets/icons';
import { Forward, Pencil, Share, Trash2 } from 'lucide-react';

import { haptics } from '../../../bridge/haptics';
import { useCanExportImages } from '../../../bridge/shellCapabilities';
import { useFileDownloads } from '../hooks/useFileDownloads';
import { useRecentEmojiStore, QUICK_REACTIONS } from '../stores/useRecentEmojiStore';
import type { ClientChatView } from '../types';
import { hasMyReaction, type ReactionTally } from '../utils/foldReactions';
import { audioFileOf, shareableFile } from '../utils/messageActions';

const QUICK_FALLBACK = ['😂', '❤️', '🙏', '😮'];
const QUICK_ROW_SIZE = 6;

export const MENU_WIDTH_PX = 240;
export const MENU_EDGE_PX = 16;
export const MENU_GAP_PX = 8;
export const MENU_STAGGER_MS = 40;
const LIFT_SCALE = 1.02;

export interface AnchorRect {
    top: number;
    left: number;
    width: number;
    height: number;
}

export interface MessageContextMenuAnchor {
    rect: AnchorRect;
    node: HTMLElement | null;
}

const MESSAGE_ROW_ATTRIBUTE = 'data-message-key';
const MESSAGE_BUBBLE_ATTRIBUTE = 'data-message-bubble';

export const findMessageAnchor = (key: string | undefined): MessageContextMenuAnchor => {
    const node = key
        ? (Array.from(document.querySelectorAll<HTMLElement>(`[${MESSAGE_ROW_ATTRIBUTE}]`)).find(
              element => element.getAttribute(MESSAGE_ROW_ATTRIBUTE) === key
          ) ?? null)
        : null;
    if (!node) {
        return {
            node: null,
            rect: {
                top: window.innerHeight / 2,
                left: MENU_EDGE_PX,
                width: window.innerWidth - MENU_EDGE_PX * 2,
                height: 0,
            },
        };
    }
    const bubble = node.querySelector<HTMLElement>(`[${MESSAGE_BUBBLE_ATTRIBUTE}]`) ?? node;
    const box = bubble.getBoundingClientRect();
    return { node: bubble, rect: { top: box.top, left: box.left, width: box.width, height: box.height } };
};

interface ContextMenuLayout {
    cloneTop: number;
    cloneHeight: number;
    reactionTop: number;
    menuTop: number;
    menuLeft: number;
    align: 'start' | 'end';
}

export const layoutContextMenu = ({
    rect,
    viewport,
    reactionHeight,
    menuHeight,
    mine,
}: {
    rect: AnchorRect;
    viewport: { width: number; height: number };
    reactionHeight: number;
    menuHeight: number;
    mine: boolean;
}): ContextMenuLayout => {
    const reactionSpace = reactionHeight > 0 ? reactionHeight + MENU_GAP_PX : 0;
    let cloneHeight = Math.min(rect.height, viewport.height / 2);
    const minTop = MENU_EDGE_PX + reactionSpace;
    const bottomLimit = viewport.height - MENU_EDGE_PX - MENU_GAP_PX - menuHeight;
    let cloneTop = Math.max(rect.top, minTop);
    if (cloneTop + cloneHeight > bottomLimit) cloneTop = Math.max(minTop, bottomLimit - cloneHeight);
    if (cloneTop + cloneHeight > bottomLimit) cloneHeight = Math.max(0, bottomLimit - cloneTop);
    const right = Math.min(
        Math.max(rect.left + rect.width, MENU_EDGE_PX + MENU_WIDTH_PX),
        viewport.width - MENU_EDGE_PX
    );
    const left = Math.min(Math.max(rect.left, MENU_EDGE_PX), viewport.width - MENU_EDGE_PX - MENU_WIDTH_PX);
    return {
        cloneTop,
        cloneHeight,
        reactionTop: cloneTop - reactionSpace,
        menuTop: cloneTop + cloneHeight + MENU_GAP_PX,
        menuLeft: mine ? right - MENU_WIDTH_PX : left,
        align: mine ? 'end' : 'start',
    };
};

const animate = (element: HTMLElement | null, frames: Keyframe[], options: KeyframeAnimationOptions) =>
    element && typeof element.animate === 'function' ? element.animate(frames, { fill: 'both', ...options }) : null;

interface ContextMenuMotion {
    duration: number;
    easing: string;
    reduced: boolean;
}

const contextMenuMotion = (phase: 'enter' | 'exit', part: 'lift' | 'scrim' | 'pop'): ContextMenuMotion => {
    const reduced = prefersReducedMotion();
    if (reduced || phase === 'exit') {
        return { duration: MOTION_DURATION_MS.fast, easing: MOTION_EASING.standard, reduced };
    }
    if (part === 'lift') return { duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.emphasized, reduced };
    if (part === 'pop') return { duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.spring, reduced };
    return { duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.standard, reduced };
};

interface MenuItem {
    key: string;
    icon: ReactNode;
    label: string;
    onSelect: () => void;
    destructive?: boolean;
    disabled?: boolean;
}

export interface MessageContextMenuProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    anchor: MessageContextMenuAnchor | null;
    mine: boolean;
    tallies?: ReactionTally[];
    canReact: boolean;
    canReply: boolean;
    canModify: boolean;
    canShare: boolean;
    hasText: boolean;
    isCopying: boolean;
    onPickEmoji: (emoji: string) => void;
    onMoreEmoji: () => void;
    onCopy: () => void;
    onReply: () => void;
    onShare: () => void;
    onEdit: () => void;
    onDelete: () => void;
    fileMessage?: Pick<ClientChatView, 'cid' | 'id' | 'upload$$' | 'chatNo' | 'hidden'> | null;
}

export const MessageContextMenu = (props: MessageContextMenuProps) => {
    const lastOpen = useRef(props);
    const openRef = useRef(props.open);
    openRef.current = props.open;
    if (props.open) lastOpen.current = props;
    const view = props.open ? props : lastOpen.current;
    const [session, setSession] = useState({ mounted: props.open, anchor: props.open ? props.anchor : null });
    if (props.open && (!session.mounted || session.anchor !== props.anchor)) {
        setSession({ mounted: true, anchor: props.anchor });
    }
    const finish = useCallback(() => {
        if (!openRef.current) setSession({ mounted: false, anchor: null });
    }, []);
    if (!session.mounted || !view.anchor) return null;
    return createPortal(
        <MenuSurface key={sessionKey(view.anchor)} {...view} open={props.open} onExited={finish} />,
        document.body
    );
};

const anchorKeys = new WeakMap<MessageContextMenuAnchor, number>();
let nextAnchorKey = 0;
const sessionKey = (anchor: MessageContextMenuAnchor): number => {
    let key = anchorKeys.get(anchor);
    if (key === undefined) {
        nextAnchorKey += 1;
        key = nextAnchorKey;
        anchorKeys.set(anchor, key);
    }
    return key;
};

const MenuSurface = ({
    open,
    onOpenChange,
    anchor,
    mine,
    tallies,
    canReact,
    canReply,
    canModify,
    canShare,
    hasText,
    isCopying,
    onPickEmoji,
    onMoreEmoji,
    onCopy,
    onReply,
    onShare,
    onEdit,
    onDelete,
    fileMessage,
    onExited,
}: MessageContextMenuProps & { onExited: () => void }) => {
    const { t } = useTranslation();
    const recent = useRecentEmojiStore(s => s.recent);
    const canShareFiles = useCanExportImages();
    const files = useFileDownloads({ cid: fileMessage?.cid ?? '', chatId: fileMessage?.id });
    const audioFile = fileMessage ? audioFileOf(fileMessage) : undefined;
    const sharedFile = canShareFiles && fileMessage ? shareableFile(fileMessage) : undefined;
    const quickEmojis = [...new Set([...recent, ...QUICK_REACTIONS, ...QUICK_FALLBACK])].slice(0, QUICK_ROW_SIZE);

    const scrimRef = useRef<HTMLDivElement>(null);
    const cloneRef = useRef<HTMLDivElement>(null);
    const reactionRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [layout, setLayout] = useState<ContextMenuLayout | null>(null);
    const shownRef = useRef(false);

    const rect = anchor?.rect ?? { top: 0, left: 0, width: 0, height: 0 };

    useLayoutEffect(() => {
        if (!open || layout) return;
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) active.blur();
        setLayout(
            layoutContextMenu({
                rect,
                viewport: { width: window.innerWidth, height: window.innerHeight },
                reactionHeight: reactionRef.current?.offsetHeight ?? 0,
                menuHeight: menuRef.current?.offsetHeight ?? 0,
                mine,
            })
        );
    });

    useLayoutEffect(() => {
        const clone = cloneRef.current;
        const source = anchor?.node;
        if (!clone || !source || clone.childElementCount > 0) return;
        const copy = source.cloneNode(true) as HTMLElement;
        copy.removeAttribute('id');
        copy.style.margin = '0';
        clone.appendChild(copy);
    });

    useLayoutEffect(() => {
        if (!open || !layout || shownRef.current) return;
        shownRef.current = true;
        haptics.play('impact');
        const lift = contextMenuMotion('enter', 'lift');
        const scrim = contextMenuMotion('enter', 'scrim');
        const pop = contextMenuMotion('enter', 'pop');
        animate(scrimRef.current, [{ opacity: 0 }, { opacity: 1 }], scrim);
        if (lift.reduced) {
            animate(cloneRef.current, [{ opacity: 0 }, { opacity: 1 }], lift);
            animate(reactionRef.current, [{ opacity: 0 }, { opacity: 1 }], pop);
            animate(menuRef.current, [{ opacity: 0 }, { opacity: 1 }], pop);
        } else {
            const dy = rect.top - layout.cloneTop;
            animate(
                cloneRef.current,
                [{ transform: `translateY(${dy}px) scale(1)` }, { transform: `translateY(0) scale(${LIFT_SCALE})` }],
                lift
            );
            const popIn = [
                { opacity: 0, transform: 'scale(0.9)' },
                { opacity: 1, transform: 'scale(1)' },
            ];
            animate(reactionRef.current, popIn, pop);
            animate(menuRef.current, popIn, { ...pop, delay: MENU_STAGGER_MS });
        }
        const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])');
        first?.focus({ preventScroll: true });
    });

    useLayoutEffect(() => {
        if (open || !shownRef.current) return;
        shownRef.current = false;
        const exit = contextMenuMotion('exit', 'lift');
        const fade = [{ opacity: 1 }, { opacity: 0 }];
        animate(scrimRef.current, fade, exit);
        animate(reactionRef.current, fade, exit);
        animate(menuRef.current, fade, exit);
        const back =
            !exit.reduced && layout
                ? animate(
                      cloneRef.current,
                      [
                          { transform: `translateY(0) scale(${LIFT_SCALE})`, opacity: 1 },
                          {
                              transform: `translateY(${rect.top - layout.cloneTop}px) scale(1)`,
                              opacity: 1,
                              offset: 0.8,
                          },
                          { transform: `translateY(${rect.top - layout.cloneTop}px) scale(1)`, opacity: 0 },
                      ],
                      exit
                  )
                : animate(cloneRef.current, fade, exit);
        const node = anchor?.node;
        const active = document.activeElement;
        const focusIsOurs = !active || active === document.body || !!scrimRef.current?.parentElement?.contains(active);
        if (node?.isConnected && focusIsOurs) {
            if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
            node.focus({ preventScroll: true });
        }
        if (back) back.onfinish = onExited;
        else onExited();
    });

    useLayoutEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onOpenChange(false);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onOpenChange]);

    const run = (action: () => void) => () => {
        onOpenChange(false);
        action();
    };

    const items: MenuItem[] = [];
    if (canReply) {
        items.push({
            key: 'reply',
            icon: <IconThread size={22} />,
            label: t('chat.thread.replyAction'),
            onSelect: onReply,
        });
    }
    if (hasText) {
        items.push({
            key: 'copy',
            icon: isCopying ? <IconSpinner size={18} className="animate-spin" /> : <IconCopy size={20} />,
            label: t('chat.room.copyMessage'),
            onSelect: onCopy,
            disabled: isCopying,
        });
    }
    if (canShare) {
        items.push({
            key: 'share',
            icon: <Forward size={20} />,
            label: t('chat.room.shareMessage'),
            onSelect: onShare,
        });
    }
    if (audioFile) {
        items.push({
            key: 'audio-save',
            icon: <IconDownload size={20} />,
            label: t('chat.attach.audio.save'),
            onSelect: () => void files.download(audioFile),
        });
        if (canShareFiles) {
            items.push({
                key: 'audio-share',
                icon: <Share size={20} />,
                label: t('chat.attach.audio.share'),
                onSelect: () => void files.share(audioFile),
            });
        }
    }
    if (sharedFile) {
        items.push({
            key: 'file-share',
            icon: <Share size={20} />,
            label: t('chat.attach.fileCard.share'),
            onSelect: () => void files.share(sharedFile),
        });
    }
    if (canModify) {
        if (hasText) {
            items.push({
                key: 'edit',
                icon: <Pencil size={20} />,
                label: t('chat.room.editMessage'),
                onSelect: onEdit,
            });
        }
        items.push({
            key: 'delete',
            icon: <Trash2 size={20} />,
            label: t('chat.room.deleteMessage'),
            onSelect: onDelete,
            destructive: true,
        });
    }

    const placed = layout !== null;
    const origin = layout?.align === 'end' ? 'right' : 'left';
    const hidden = placed ? undefined : { visibility: 'hidden' as const };

    return (
        <div
            className={cn('fixed inset-0 z-50', !open && 'pointer-events-none')}
            inert={!open || undefined}
            data-testid="message-context-menu"
        >
            <div
                ref={scrimRef}
                aria-hidden
                className="absolute inset-0 bg-overlay/40"
                onClick={() => onOpenChange(false)}
            />
            <div
                ref={cloneRef}
                aria-hidden
                inert
                className="pointer-events-none absolute overflow-hidden rounded-2xl shadow-xl"
                style={{
                    top: layout?.cloneTop ?? rect.top,
                    left: rect.left,
                    width: rect.width,
                    height: layout?.cloneHeight ?? rect.height,
                    transformOrigin: `${origin} center`,
                    ...hidden,
                }}
            />
            {canReact && (
                <div
                    ref={reactionRef}
                    className="absolute flex items-center gap-1 rounded-full bg-surface p-1.5 shadow-lg"
                    style={{
                        top: layout?.reactionTop ?? 0,
                        ...(layout?.align === 'end'
                            ? { right: MENU_EDGE_PX }
                            : { left: Math.max(MENU_EDGE_PX, layout?.menuLeft ?? MENU_EDGE_PX) }),
                        transformOrigin: `${origin} bottom`,
                        ...hidden,
                    }}
                >
                    {quickEmojis.map(emoji => {
                        const mineReaction = hasMyReaction(tallies, emoji);
                        return (
                            <button
                                key={emoji}
                                type="button"
                                onClick={run(() => onPickEmoji(emoji))}
                                aria-pressed={mineReaction}
                                aria-label={t('chat.room.reactWith', { emoji })}
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-full border text-title leading-7 transition-colors',
                                    mineReaction
                                        ? 'border-main-accent bg-main-accent/[0.06]'
                                        : 'border-transparent active:bg-input-border/70'
                                )}
                            >
                                {emoji}
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        onClick={onMoreEmoji}
                        aria-label={t('chat.room.moreEmoji')}
                        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-input-border/[0.44] text-foreground transition-colors active:bg-input-border/70"
                    >
                        <IconEmojiAdd size={20} />
                    </button>
                </div>
            )}
            <div
                ref={menuRef}
                role="menu"
                data-state={open ? 'open' : 'closed'}
                aria-label={t('chat.room.messageActions')}
                className="absolute overflow-hidden rounded-2xl bg-surface py-1 shadow-xl"
                style={{
                    top: layout?.menuTop ?? 0,
                    left: layout?.menuLeft ?? MENU_EDGE_PX,
                    width: MENU_WIDTH_PX,
                    transformOrigin: `${origin} top`,
                    ...hidden,
                }}
            >
                {items.map(item => (
                    <button
                        key={item.key}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        onClick={run(item.onSelect)}
                        className={cn(
                            'flex h-11 w-full items-center justify-between gap-3 px-4 text-left text-body active:bg-muted disabled:opacity-50',
                            item.destructive ? 'text-destructive' : 'text-foreground'
                        )}
                    >
                        <span className="truncate">{item.label}</span>
                        <span className="flex size-6 shrink-0 items-center justify-center">{item.icon}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};
