import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'ko' } }),
}));

const shareFile = jest.fn();
const mockDownloadFile = jest.fn();
jest.mock('../hooks/useFileDownloads', () => ({
    useFileDownloads: () => ({
        share: (file: unknown) => shareFile(file),
        download: (file: unknown) => mockDownloadFile(file),
    }),
}));
const mockHaptic = jest.fn();
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));

import {
    findMessageAnchor,
    layoutContextMenu,
    MENU_EDGE_PX,
    MENU_GAP_PX,
    MENU_STAGGER_MS,
    MENU_WIDTH_PX,
    MessageContextMenu,
    type MessageContextMenuProps,
} from './MessageContextMenu';
import { shellCapabilities } from '../../../bridge/shellCapabilities';
import { useRecentEmojiStore, QUICK_REACTIONS } from '../stores/useRecentEmojiStore';
import { canOpenMessageActions, canShareMessage } from '../utils/messageActions';

const anchor = { rect: { top: 300, left: 0, width: 390, height: 60 }, node: null };

const baseProps: MessageContextMenuProps = {
    open: true,
    onOpenChange: jest.fn(),
    anchor,
    mine: false,
    canReact: true,
    canReply: true,
    canModify: false,
    canShare: false,
    hasText: true,
    isCopying: false,
    onPickEmoji: jest.fn(),
    onMoreEmoji: jest.fn(),
    onCopy: jest.fn(),
    onReply: jest.fn(),
    onShare: jest.fn(),
    onEdit: jest.fn(),
    onDelete: jest.fn(),
};

const menuLabels = () => screen.getAllByRole('menuitem').map(node => node.textContent);

const setReducedMotion = (reduced: boolean) => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
        matches: reduced && query.includes('reduce'),
        media: query,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    })) as unknown as typeof window.matchMedia;
};

const animateCalls: {
    element: HTMLElement;
    frames: Keyframe[];
    options: KeyframeAnimationOptions;
    animation: Animation;
}[] = [];

beforeEach(() => {
    jest.clearAllMocks();
    animateCalls.length = 0;
    useRecentEmojiStore.setState({ recent: [] });
    setReducedMotion(false);
    HTMLElement.prototype.animate = jest.fn(function (
        this: HTMLElement,
        frames: Keyframe[] | PropertyIndexedKeyframes | null,
        options?: number | KeyframeAnimationOptions
    ) {
        const animation = { cancel: jest.fn(), onfinish: null } as unknown as Animation;
        animateCalls.push({
            element: this,
            frames: frames as Keyframe[],
            options: options as KeyframeAnimationOptions,
            animation,
        });
        return animation;
    });
});

afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

describe('MessageContextMenu — items', () => {
    it('shows the quick reaction row, more, copy and reply', () => {
        render(<MessageContextMenu {...baseProps} />);

        for (const emoji of QUICK_REACTIONS) expect(screen.getByText(emoji)).toBeInTheDocument();
        expect(screen.getByLabelText('chat.room.moreEmoji')).toBeInTheDocument();
        expect(menuLabels()).toEqual(['chat.thread.replyAction', 'chat.room.copyMessage']);
    });

    it('puts the recently used emoji first', () => {
        useRecentEmojiStore.setState({ recent: ['🎉'] });
        render(<MessageContextMenu {...baseProps} />);

        const emojiButtons = screen
            .getAllByRole('button', { pressed: false })
            .filter(b => b.getAttribute('aria-label')?.startsWith('chat.room.reactWith'));
        expect(emojiButtons[0]).toHaveTextContent('🎉');
    });

    it('closes and reacts with the tapped emoji', () => {
        render(<MessageContextMenu {...baseProps} />);
        fireEvent.click(screen.getByText('👍'));
        expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
        expect(baseProps.onPickEmoji).toHaveBeenCalledWith('👍');
    });

    it('drops the reaction row and reply when they are off', () => {
        render(<MessageContextMenu {...baseProps} canReact={false} canReply={false} />);

        expect(screen.queryByLabelText('chat.room.moreEmoji')).not.toBeInTheDocument();
        expect(menuLabels()).toEqual(['chat.room.copyMessage']);
    });

    it('orders reply, copy, share, edit and delete, with delete in the danger colour', () => {
        render(<MessageContextMenu {...baseProps} canModify canShare />);

        expect(menuLabels()).toEqual([
            'chat.thread.replyAction',
            'chat.room.copyMessage',
            'chat.room.shareMessage',
            'chat.room.editMessage',
            'chat.room.deleteMessage',
        ]);
        expect(screen.getByRole('menuitem', { name: 'chat.room.deleteMessage' })).toHaveClass('text-destructive');
    });

    it('leaves out copy and edit for a message with no text, keeping reply and delete', () => {
        render(<MessageContextMenu {...baseProps} canModify hasText={false} />);
        expect(menuLabels()).toEqual(['chat.thread.replyAction', 'chat.room.deleteMessage']);
    });

    it('runs each item and closes at the same time, without waiting for the close', () => {
        render(<MessageContextMenu {...baseProps} canModify canShare />);

        for (const [label, handler] of [
            ['chat.room.copyMessage', baseProps.onCopy],
            ['chat.thread.replyAction', baseProps.onReply],
            ['chat.room.shareMessage', baseProps.onShare],
            ['chat.room.editMessage', baseProps.onEdit],
            ['chat.room.deleteMessage', baseProps.onDelete],
        ] as const) {
            fireEvent.click(screen.getByRole('menuitem', { name: label }));
            expect(handler).toHaveBeenCalledTimes(1);
        }
        expect(baseProps.onOpenChange).toHaveBeenCalledTimes(5);
    });

    it('closes on a tap outside and on Escape, which the system back sends', () => {
        render(<MessageContextMenu {...baseProps} />);

        fireEvent.click(screen.getByTestId('message-context-menu').firstElementChild as HTMLElement);
        fireEvent.keyDown(document, { key: 'Escape' });

        expect(baseProps.onOpenChange).toHaveBeenCalledTimes(2);
        expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
    });

    it('is an open menu the back handler can find', () => {
        render(<MessageContextMenu {...baseProps} />);
        expect(screen.getByRole('menu')).toHaveAttribute('data-state', 'open');
    });
});

describe('MessageContextMenu — files', () => {
    const canShareFiles = () =>
        shellCapabilities.setReport({
            protocolVersion: '2.3.0',
            supportedWebMessages: ['SaveToPhotoLibrary', 'ShareFile'],
            supportedAppMessages: [],
        });
    const pdfMessage = {
        cid: 'c',
        id: 'm',
        chatNo: 3,
        upload$$: [
            {
                id: 'd1',
                status: 'stored',
                orgUrl: 'https://s3/d1',
                contentType: 'application/pdf',
                stereo: 'file',
                name: 'a.pdf',
            },
        ],
    } as never;
    const audioMessage = {
        cid: 'c',
        id: 'm',
        chatNo: 4,
        upload$$: [
            {
                id: 'a1',
                stereo: 'audio',
                contentType: 'audio/mp4',
                name: 'voice.m4a',
                orgUrl: 'https://s3/a1',
                status: 'ready',
            },
        ],
    } as never;

    afterEach(() => act(() => shellCapabilities.reset()));

    it('offers no file share in a browser, which cannot share a file', () => {
        render(<MessageContextMenu {...baseProps} fileMessage={pdfMessage} />);
        expect(screen.queryByText('chat.attach.fileCard.share')).not.toBeInTheDocument();
    });

    it('puts the file share after share and before edit and delete, and shares the first document', () => {
        canShareFiles();
        render(<MessageContextMenu {...baseProps} canModify canShare fileMessage={pdfMessage} />);

        expect(menuLabels()).toEqual([
            'chat.thread.replyAction',
            'chat.room.copyMessage',
            'chat.room.shareMessage',
            'chat.attach.fileCard.share',
            'chat.room.editMessage',
            'chat.room.deleteMessage',
        ]);
        fireEvent.click(screen.getByText('chat.attach.fileCard.share'));
        expect(shareFile).toHaveBeenCalledWith(expect.objectContaining({ key: 'c/d1', uploadId: 'd1' }));
        expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
    });

    it('orders reply, audio save, audio share and delete for a voice message', () => {
        canShareFiles();
        render(<MessageContextMenu {...baseProps} hasText={false} canModify canShare fileMessage={audioMessage} />);

        expect(menuLabels()).toEqual([
            'chat.thread.replyAction',
            'chat.room.shareMessage',
            'chat.attach.audio.save',
            'chat.attach.audio.share',
            'chat.room.deleteMessage',
        ]);
        fireEvent.click(screen.getByText('chat.attach.audio.save'));
        expect(mockDownloadFile).toHaveBeenCalledWith(expect.objectContaining({ key: 'c/a1', audio: true }));
    });

    it('offers audio save but not audio share in a browser', () => {
        render(<MessageContextMenu {...baseProps} hasText={false} fileMessage={audioMessage} />);
        expect(menuLabels()).toEqual(['chat.thread.replyAction', 'chat.attach.audio.save']);
    });
});

describe('canShareMessage', () => {
    const ready = { id: 'u1', status: 'stored', orgUrl: 'https://s3/u1', contentType: 'image/jpeg', name: 'a.jpg' };

    it('is on for a sent message with text', () => {
        expect(canShareMessage({ cid: 'c', content: 'hi', chatNo: 1 } as never)).toBe(true);
    });

    it('is on for a sent message with a ready attachment and no text', () => {
        expect(canShareMessage({ cid: 'c', content: '', chatNo: 1, upload$$: [ready] } as never)).toBe(true);
    });

    it('is off before the message has a number, while it is still sending', () => {
        expect(canShareMessage({ cid: 'c', content: 'hi' } as never)).toBe(false);
    });

    it('is off when the only attachment is still uploading or broken', () => {
        const pending = { localStatus: 'uploading', localName: 'a.jpg' };
        const broken = { ...ready, status: 'failed' };
        expect(canShareMessage({ cid: 'c', content: '', chatNo: 1, upload$$: [pending] } as never)).toBe(false);
        expect(canShareMessage({ cid: 'c', content: '', chatNo: 1, upload$$: [broken] } as never)).toBe(false);
    });

    it('is off for a hidden message, which opens no menu at all', () => {
        const hidden = { cid: 'c', content: 'hi', chatNo: 1, hidden: true } as never;
        expect(canShareMessage(hidden)).toBe(false);
        expect(canOpenMessageActions(hidden)).toBe(false);
    });
});

describe('layoutContextMenu', () => {
    const viewport = { width: 390, height: 800 };

    it('keeps the message where it was and hangs the menu below it, 240 wide inside the 16 px edges', () => {
        const layout = layoutContextMenu({
            rect: { top: 300, left: 0, width: 390, height: 60 },
            viewport,
            reactionHeight: 52,
            menuHeight: 200,
            mine: false,
        });

        expect(layout.cloneTop).toBe(300);
        expect(layout.reactionTop).toBe(300 - 52 - MENU_GAP_PX);
        expect(layout.menuTop).toBe(360 + MENU_GAP_PX);
        expect(layout.menuLeft).toBe(MENU_EDGE_PX);
        expect(layout.align).toBe('start');
    });

    it('lifts a message near the bottom so the menu fits under it, never flipping the menu above', () => {
        const layout = layoutContextMenu({
            rect: { top: 700, left: 0, width: 390, height: 60 },
            viewport,
            reactionHeight: 52,
            menuHeight: 200,
            mine: true,
        });

        expect(layout.menuTop).toBeGreaterThan(layout.cloneTop);
        expect(layout.menuTop + 200).toBe(viewport.height - MENU_EDGE_PX);
        expect(layout.cloneTop).toBe(viewport.height - MENU_EDGE_PX - 200 - MENU_GAP_PX - 60);
        expect(layout.menuLeft).toBe(viewport.width - MENU_EDGE_PX - MENU_WIDTH_PX);
        expect(layout.align).toBe('end');
    });

    it('clips a message taller than half the screen', () => {
        const layout = layoutContextMenu({
            rect: { top: 50, left: 0, width: 390, height: 700 },
            viewport,
            reactionHeight: 52,
            menuHeight: 200,
            mine: false,
        });

        expect(layout.cloneHeight).toBeLessThanOrEqual(viewport.height / 2);
        expect(layout.menuTop + 200).toBeLessThanOrEqual(viewport.height - MENU_EDGE_PX);
        expect(layout.reactionTop).toBeGreaterThanOrEqual(MENU_EDGE_PX);
    });

    it('keeps the reaction row on screen for a message at the very top', () => {
        const layout = layoutContextMenu({
            rect: { top: -20, left: 0, width: 390, height: 60 },
            viewport,
            reactionHeight: 52,
            menuHeight: 200,
            mine: false,
        });
        expect(layout.reactionTop).toBe(MENU_EDGE_PX);
    });
});

describe('MessageContextMenu — focus and keyboard', () => {
    it('moves focus to the first item, and gives it back to the pressed row on close', () => {
        const row = document.createElement('div');
        row.setAttribute('data-message-key', 'm1');
        document.body.appendChild(row);
        const input = document.createElement('textarea');
        document.body.appendChild(input);
        input.focus();

        const props = { ...baseProps, anchor: findMessageAnchor('m1') };
        const { rerender } = render(<MessageContextMenu {...props} />);

        expect(input).not.toHaveFocus();
        expect(screen.getAllByRole('menuitem')[0]).toHaveFocus();

        rerender(<MessageContextMenu {...props} open={false} />);
        expect(row).toHaveFocus();
        row.remove();
        input.remove();
    });

    it('draws a copy of the pressed row, not the row itself', () => {
        const row = document.createElement('div');
        row.setAttribute('data-message-key', 'm2');
        row.textContent = 'original message';
        document.body.appendChild(row);

        render(<MessageContextMenu {...baseProps} anchor={findMessageAnchor('m2')} />);

        expect(screen.getAllByText('original message')).toHaveLength(2);
        expect(row.parentElement).toBe(document.body);
        row.remove();
    });
});

describe('findMessageAnchor', () => {
    it('lifts only the bubble of the pressed row, not the full-width row', () => {
        const row = document.createElement('div');
        row.setAttribute('data-message-key', 'm3');
        const bubble = document.createElement('span');
        bubble.setAttribute('data-message-bubble', '');
        bubble.textContent = 'bubble text';
        row.append(document.createTextNode('row chrome'), bubble);
        document.body.appendChild(row);

        expect(findMessageAnchor('m3').node).toBe(bubble);
        row.remove();
    });
});

describe('MessageContextMenu — motion', () => {
    it('plays the impact haptic when it opens', () => {
        render(<MessageContextMenu {...baseProps} />);
        expect(mockHaptic).toHaveBeenCalledWith('impact');
    });

    it('lifts the copy with base · emphasized and pops the row and menu with base · spring, the menu 40 ms later', () => {
        render(<MessageContextMenu {...baseProps} />);

        const menu = screen.getByRole('menu');
        const menuCall = animateCalls.find(call => call.element === menu);
        expect(menuCall?.options).toMatchObject({
            duration: MOTION_DURATION_MS.base,
            easing: MOTION_EASING.spring,
            delay: MENU_STAGGER_MS,
        });
        expect(menuCall?.frames[0]).toMatchObject({ opacity: 0, transform: 'scale(0.9)' });

        const lift = animateCalls.find(call => String(call.frames[1]?.transform).includes('scale(1.02)'));
        expect(lift?.options).toMatchObject({ duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.emphasized });

        for (const call of animateCalls) {
            for (const frame of call.frames) {
                expect(Object.keys(frame).filter(key => !['transform', 'opacity', 'offset'].includes(key))).toEqual([]);
            }
        }
    });

    it('closes in reverse with fast · standard', () => {
        const { rerender } = render(<MessageContextMenu {...baseProps} />);
        animateCalls.length = 0;

        rerender(<MessageContextMenu {...baseProps} open={false} />);

        expect(animateCalls.length).toBeGreaterThan(0);
        for (const call of animateCalls) {
            expect(call.options).toMatchObject({ duration: MOTION_DURATION_MS.fast, easing: MOTION_EASING.standard });
        }
    });

    it('takes no press and no back while it closes, and leaves once the copy has gone back', () => {
        const { rerender } = render(<MessageContextMenu {...baseProps} />);
        animateCalls.length = 0;

        rerender(<MessageContextMenu {...baseProps} open={false} />);

        const surface = screen.getByTestId('message-context-menu');
        expect(surface).toHaveAttribute('inert');
        expect(surface).toHaveClass('pointer-events-none');
        expect(document.querySelector('[data-state="open"][role="menu"]')).toBeNull();

        const lift = animateCalls.find(call => call.frames.length === 3);
        expect(lift?.animation.onfinish).toEqual(expect.any(Function));
        act(() => lift?.animation.onfinish?.call(lift.animation, new Event('finish') as AnimationPlaybackEvent));
        expect(screen.queryByTestId('message-context-menu')).toBeNull();
    });

    it('fades only, at fast, with reduced motion, and keeps the haptic', () => {
        setReducedMotion(true);
        render(<MessageContextMenu {...baseProps} />);

        expect(mockHaptic).toHaveBeenCalledWith('impact');
        expect(animateCalls.length).toBeGreaterThan(0);
        for (const call of animateCalls) {
            expect(call.options.duration).toBe(MOTION_DURATION_MS.fast);
            for (const frame of call.frames) expect(frame.transform).toBeUndefined();
        }
    });
});
