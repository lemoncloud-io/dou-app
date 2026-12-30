import '@testing-library/jest-dom';

import { useRef } from 'react';

import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { logger } from '@chatic/logger';
import type { ChatAttachmentSource } from '@chatic/runtime-react';
import { IDENTITY_PHOTO_EDIT, SLIDE_MS, type PhotoEdit } from '@chatic/design-system-patterns-mobile';

import type { AttachmentPick, AttachmentPicker } from '../../../bridge/attachmentPicker';
import { usePermissionStore } from '../../permissions/stores/usePermissionStore';
import { ATTACH_INSET_VAR, KEYBOARD_COVER_MS, KEYBOARD_WAIT_MS } from '../hooks/useAttachPanelSlot';
import type { PhotoPicker } from '../hooks/usePhotoPicker';
import { useComposerDraftStore } from '../stores/useComposerDraftStore';
import { INPUT_CLICK_WINDOW_MS, useChatImageAttach } from './ChatImageAttach';

const toast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast: (arg: unknown) => toast(arg) }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key}:${JSON.stringify(vars)}` : key),
    }),
}));

const report = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
beforeEach(() => report.mockClear());
const attachFailure = (at: string) => [
    'chat.attach_failed',
    expect.any(String),
    { error: expect.any(Error), data: { at } },
];

const openSettings = jest.fn();
type Status = 'GRANTED' | 'LIMITED' | 'DENIED' | 'BLOCKED' | null;
const mockPermission = { status: jest.fn<Promise<Status>, [string]>(), request: jest.fn<Promise<Status>, [string]>() };
const mockCapture = jest.fn();
const mockSaved = new Map<string, unknown>();
const guide = () => usePermissionStore.getState().guide;

let mockNative = false;
let mockStartsTicked = false;
jest.mock('@chatic/bridge-client', () => ({
    ...jest.requireActual('@chatic/bridge-client'),
    isNative: () => mockNative,
}));
jest.mock('@chatic/runtime-react', () => {
    const { browserAppShell, browserMedia, fakeRuntimeModule } = require('@chatic/runtime-react/testing');
    return fakeRuntimeModule({
        settings: {
            get: (key: string) => mockSaved.get(key),
            set: (key: string, value: unknown) => {
                mockSaved.set(key, value);
                return { ok: true };
            },
            useConfigValue: (key: string) => mockSaved.get(key),
        },
        get media() {
            return mockNative
                ? {
                      ...browserMedia(),
                      kind: 'shell',
                      picker: { pick: jest.fn(), read: jest.fn() },
                      photoLibrary: {
                          albums: jest.fn(),
                          photos: jest.fn(),
                          read: jest.fn(),
                          keepVideo: jest.fn(),
                          selectionStartsTicked: mockStartsTicked,
                          manageSelection: jest.fn(),
                      },
                      videoConverter: { prepare: jest.fn() },
                      camera: { capture: mockCapture },
                  }
                : browserMedia();
        },
        get appShell() {
            return {
                ...browserAppShell(),
                reportsKeyboardHeight: mockNative,
                systemSettings: { open: () => openSettings() },
                permissions: mockNative ? mockPermission : null,
            };
        },
    });
});
let mockAppleTouch = false;
jest.mock('../utils/attachSources', () => ({
    ...jest.requireActual('../utils/attachSources'),
    isAppleTouchWebKit: () => mockAppleTouch,
}));

const unsupportedPicker = (): PhotoPicker => ({
    supported: false,
    access: null,
    recent: [],
    recentLoaded: false,
    probe: jest.fn().mockResolvedValue(undefined),
    gridOpen: false,
    openGrid: jest.fn(),
    closeGrid: jest.fn(),
    albumsOpen: false,
    toggleAlbums: jest.fn(),
    albums: [],
    album: { title: 'Recents' },
    selectAlbum: jest.fn(),
    count: 0,
    photoAt: () => undefined,
    loading: false,
    setVisibleRange: jest.fn(),
    picked: [],
    toggle: jest.fn(),
    clearPicked: jest.fn(),
    releaseBytes: jest.fn(),
    takePicked: jest.fn().mockResolvedValue({ items: [], refused: [] }),
    preparing: false,
    manageSelection: jest.fn().mockResolvedValue(undefined),
    editAssets: new Map(),
    loadForEdit: jest.fn(),
    edits: new Map(),
    setEdit: jest.fn(),
    restoreEdits: jest.fn(),
});
jest.mock('../hooks/usePhotoPicker', () => ({
    ...jest.requireActual('../hooks/usePhotoPicker'),
    usePhotoPicker: () => mockOwnPicker,
}));
jest.mock('../hooks/usePhotoGridColumns', () => ({
    usePhotoGridColumns: () => ({ columns: 3, setColumns: jest.fn() }),
}));
let mockGrouped = true;
const mockSetGrouped = jest.fn();
jest.mock('../hooks/usePhotoSendGrouping', () => ({
    usePhotoSendGrouping: () => ({ grouped: mockGrouped, setGrouped: (value: boolean) => mockSetGrouped(value) }),
}));
let mockOwnPicker: PhotoPicker = unsupportedPicker();

const photo = (name: string, type = 'image/jpeg', lastModified = 1) => new File(['x'], name, { type, lastModified });

let sentPicked: boolean | undefined;
let dropFiles: (files: readonly File[]) => void = () => undefined;
let composerSlides: boolean[] = [];

const Harness = ({
    sendImages,
    disabled,
    picker,
    shellPicker,
    now,
    caption = '',
    onUnsentText,
    scope,
}: {
    sendImages: (files: ChatAttachmentSource[], options?: { separately?: boolean; content?: string }) => Promise<void>;
    disabled?: boolean;
    picker?: PhotoPicker;
    shellPicker?: AttachmentPicker;
    now?: () => number;
    caption?: string;
    onUnsentText?: (text: string) => void;
    scope?: string;
}) => {
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const composerRef = useRef<HTMLDivElement>(null);
    const attach = useChatImageAttach({
        sendImages,
        disabled,
        inputRef,
        composerRef,
        onComposerSlide: sliding => composerSlides.push(sliding),
        picker,
        shellPicker,
        now,
        onUnsentText,
        scope,
    });
    dropFiles = attach.dropFiles;
    return (
        <div style={{ position: 'relative' }}>
            {attach.button}
            <div ref={composerRef} data-testid="composer-bar">
                <div data-testid="strip-slot">{attach.strip}</div>
                <textarea ref={inputRef} aria-label="composer" onFocus={attach.closePanel} />
            </div>
            <button
                type="button"
                data-testid="composer-send"
                data-ready={String(attach.sendReady)}
                onClick={() => {
                    sentPicked = attach.sendPicked(caption);
                }}
            />
            <output data-testid="attach-state" data-panel-open={String(attach.panelOpen)} />
            {attach.overlays}
        </div>
    );
};

const state = () => screen.getByTestId('attach-state');
const inset = () => parseFloat(screen.getByTestId('composer-bar').style.getPropertyValue(ATTACH_INSET_VAR)) || 0;
const slideOver = () => act(() => jest.advanceTimersByTime(SLIDE_MS + 32));

const pick = (testId: string, files: File[]) => {
    const input = screen.getByTestId(testId) as HTMLInputElement;
    act(() => {
        fireEvent.change(input, { target: { files } });
    });
    return input;
};

beforeEach(() => {
    useComposerDraftStore.setState({ texts: {}, held: {} });
    toast.mockClear();
    openSettings.mockClear();
    mockSaved.clear();
    mockCapture.mockReset();
    mockPermission.status.mockReset().mockResolvedValue('GRANTED');
    mockPermission.request.mockReset().mockResolvedValue('GRANTED');
    usePermissionStore.setState({ statuses: {}, guide: null, isGuideOpen: false });
    mockOwnPicker = unsupportedPicker();
    mockStartsTicked = false;
    mockGrouped = true;
    mockSetGrouped.mockClear();
    sentPicked = undefined;
    composerSlides = [];
});

afterEach(() => {
    document.documentElement.style.removeProperty('--keyboard-height');
    document.documentElement.style.removeProperty('--safe-bottom');
});

describe('useChatImageAttach', () => {
    it('sends what was picked at once, in pick order', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-library', [photo('a.jpg', 'image/jpeg', 1), photo('b.png', 'image/png', 2)]);

        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.jpg', 'b.png']);
        expect(toast).not.toHaveBeenCalled();
    });

    it('sends the rest and says why once when part of the pick is refused', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-library', [photo('a.heic', 'image/heic'), photo('b.pdf', 'application/pdf'), photo('c.jpg')]);

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['c.jpg']);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupported');
    });

    it('sends nothing when nothing passes', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-library', [photo('a.gif', 'video/mp4')]);

        expect(sendImages).not.toHaveBeenCalled();
    });

    it('cuts a pick at ten and names the limit', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick(
            'chat-attach-library',
            Array.from({ length: 11 }, (_, i) => photo(`p${i}.jpg`, 'image/jpeg', i))
        );

        expect(sendImages.mock.calls[0][0]).toHaveLength(10);
        expect(toast.mock.calls[0][0].title).toBe('chat.attach.rejected.limit:{"max":10}');
    });

    it('clears the input so the same photo can be picked again', () => {
        render(<Harness sendImages={jest.fn().mockResolvedValue(undefined)} />);

        const input = pick('chat-attach-camera', [photo('a.jpg')]);

        expect(input.value).toBe('');
    });

    it('tells the user when the send itself fails', async () => {
        const sendImages = jest.fn().mockRejectedValue(new Error('offline'));
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-library', [photo('a.jpg')]);
        await act(async () => undefined);

        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.sendFailed', variant: 'destructive' });
    });

    it('gives the camera its own capturing input and keeps the album one free of it', () => {
        render(<Harness sendImages={jest.fn()} />);

        expect(screen.getByTestId('chat-attach-camera')).toHaveAttribute('capture', 'environment');
        expect(screen.getByTestId('chat-attach-library')).not.toHaveAttribute('capture');
        expect(screen.getByTestId('chat-attach-library')).toHaveAttribute('multiple');
    });

    it('locks the button with the composer', () => {
        render(<Harness sendImages={jest.fn()} disabled />);

        expect(screen.getByRole('button', { name: 'chat.attach.open' })).toBeDisabled();
    });
});

describe('useChatImageAttach — dropped and pasted files', () => {
    const files = () => screen.queryByRole('group', { name: 'chat.attach.pickedFiles' });
    const chips = () => within(files() as HTMLElement).getAllByRole('listitem');
    const ready = () => screen.getByTestId('composer-send').getAttribute('data-ready');

    it('keeps dropped documents and photos above the field instead of sending them, and readies the send', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        act(() => dropFiles([photo('report.pdf', 'application/pdf'), photo('shot.png', 'image/png')]));

        expect(sendImages).not.toHaveBeenCalled();
        expect(chips().map(chip => chip.textContent)).toEqual([
            expect.stringContaining('report.pdf'),
            expect.stringContaining('shot.png'),
        ]);
        expect(ready()).toBe('true');
        expect(toast).not.toHaveBeenCalled();
    });

    it('sends the dropped files with the typed text as one message', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} caption=" see this " />);
        act(() => dropFiles([photo('report.pdf', 'application/pdf')]));

        fireEvent.click(screen.getByTestId('composer-send'));
        await act(async () => undefined);

        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['report.pdf']);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'see this' });
        expect(files()).not.toBeInTheDocument();
    });

    it('keeps the rest of a drop and names what it refused', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        act(() => dropFiles([photo('clip.mov', 'video/quicktime'), photo('clip.mp4', 'video/mp4')]));

        expect(sendImages).not.toHaveBeenCalled();
        expect(chips().map(chip => chip.textContent)).toEqual([expect.stringContaining('clip.mp4')]);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupportedVideo');
    });

    it('holds nothing from a locked composer or an empty drop', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const { rerender } = render(<Harness sendImages={sendImages} disabled />);

        act(() => dropFiles([photo('shot.png', 'image/png')]));
        rerender(<Harness sendImages={sendImages} />);
        act(() => dropFiles([]));

        expect(files()).not.toBeInTheDocument();
        expect(sendImages).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
    });
});

describe('useChatImageAttach — in-app grid', () => {
    const gridPicker = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'granted',
        recent: [{ id: 'r1', src: 'data:r1' }],
        ...over,
    });
    const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));

    it('probes the library when the menu opens', () => {
        const picker = gridPicker({ supported: null });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();

        expect(picker.probe).toHaveBeenCalledTimes(1);
    });

    it('does not ask a shell already known to have no picker', () => {
        const picker = unsupportedPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();

        expect(picker.probe).not.toHaveBeenCalled();
    });

    it('opens the grid from the photos entry instead of the file input, over the panel', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        const input = screen.getByTestId('chat-attach-library') as HTMLInputElement;
        const click = jest.spyOn(input, 'click');

        openMenu();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.photo' }));

        expect(picker.openGrid).toHaveBeenCalledWith();
        expect(click).not.toHaveBeenCalled();
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('opens the grid from "see all" without touching the pick', () => {
        const picker = gridPicker({ picked: [{ id: 'r1', src: 'data:r1' }] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.seeAll' }));

        expect(picker.openGrid).toHaveBeenCalledWith();
        expect(picker.toggle).not.toHaveBeenCalled();
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('picks a recent photo in place, and shows the pick order on the row', () => {
        const recent = [
            { id: 'r1', src: 'data:r1' },
            { id: 'r2', src: 'data:r2', kind: 'video' as const },
        ];
        const picker = gridPicker({ recent, picked: [{ id: 'g9', src: 'data:g9' }, recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.recentVideo:{"position":2}' }));

        expect(picker.toggle).toHaveBeenCalledWith(recent[1]);
        expect(picker.openGrid).not.toHaveBeenCalled();
        const first = screen.getByRole('button', { name: 'chat.attach.recentPhoto:{"position":1}' });
        expect(first).toHaveAttribute('aria-pressed', 'true');
        expect(first).toHaveTextContent('2');
    });

    it('locks the unpicked recent photos at the per-message cap', () => {
        const recent = [
            { id: 'r1', src: 'data:r1' },
            { id: 'r2', src: 'data:r2' },
        ];
        const picked = Array.from({ length: 10 }, (_, i) => ({ id: i === 0 ? 'r1' : `g${i}`, src: `data:g${i}` }));
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ recent, picked })} />);

        openMenu();

        expect(screen.getByRole('button', { name: 'chat.attach.recentPhoto:{"position":2}' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'chat.attach.recentPhoto:{"position":1}' })).toBeEnabled();
    });

    it('guides to the photo permission instead of opening an empty grid when access is denied', async () => {
        const picker = gridPicker({ access: 'denied', probe: jest.fn().mockResolvedValue('denied') });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();
        expect(screen.queryByRole('button', { name: 'chat.attach.seeAll' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.photo' }));
        await act(async () => undefined);

        expect(picker.openGrid).not.toHaveBeenCalled();
        expect(guide()).toMatchObject({ kind: 'PHOTO_LIBRARY', variant: 'settings' });
    });

    it('opens the grid on an app that cannot say, once photos were turned on in Settings', async () => {
        const picker = gridPicker({ access: 'denied', probe: jest.fn().mockResolvedValue('granted') });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        openMenu();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.photo' }));
        await act(async () => undefined);

        expect(picker.openGrid).toHaveBeenCalled();
        expect(guide()).toBeNull();
    });

    it('sends the grid pick through the same judge as a file pick, without a caption', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            gridOpen: true,
            picked: [{ id: 'p1', src: 'data:p1' }],
            count: 1,
            photoAt: (index: number) => [{ id: 'p1', src: 'data:p1' }][index],
            takePicked: jest
                .fn()
                .mockResolvedValue({ items: [photo('p1.jpg'), photo('p2.heic', 'image/heic')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":1}' }));
        await act(async () => undefined);

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['p1.jpg']);
        expect(sendImages.mock.calls[0]).toHaveLength(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupported');
    });

    it('sends the photos and videos the grid kept, and names a video the shell would not keep', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const kept = {
            uri: 'file:///c/attach-pick/a/v.mp4',
            name: 'v.mp4',
            type: 'video/mp4',
            size: 9,
            kind: 'video' as const,
        };
        const picker = gridPicker({
            gridOpen: true,
            picked: [{ id: 'p1', src: 'data:p1' }],
            count: 1,
            photoAt: (index: number) => [{ id: 'p1', src: 'data:p1' }][index],
            takePicked: jest.fn().mockResolvedValue({
                items: [photo('p1.jpg'), kept],
                refused: [{ name: '', kind: 'video', reason: 'unsupported' }],
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":1}' }));
        await act(async () => undefined);

        expect(sendImages.mock.calls[0][0]).toEqual([expect.objectContaining({ name: 'p1.jpg' }), kept]);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupportedVideo');
    });

    it('says the grid is preparing and takes no second send meanwhile', () => {
        const picker = gridPicker({
            gridOpen: true,
            preparing: true,
            picked: [{ id: 'v', src: 'data:v', kind: 'video' }],
            count: 1,
            photoAt: (index: number) => [{ id: 'v', src: 'data:v', kind: 'video' as const }][index],
        });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        const button = screen.getByRole('button', { name: 'chat.attach.preparing' });
        fireEvent.click(button);

        expect(picker.takePicked).not.toHaveBeenCalled();
    });
});

describe('useChatImageAttach — videos and documents', () => {
    const openSource = (name: 'chat.attach.source.album' | 'chat.attach.source.files') => {
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.file' }));
        fireEvent.click(screen.getByRole('button', { name }));
    };
    const shellPicker = (answer: () => Promise<AttachmentPick | null>, unsupported = false): AttachmentPicker => ({
        pick: jest.fn(answer),
        readPhotos: jest.fn(async items => ({ items, refused: [] })),
        prepareVideo: jest.fn(),
        isUnsupported: () => unsupported,
    });
    const shellVideo = {
        uri: 'file:///c/attach-pick/a/v.mp4',
        name: 'v.mp4',
        type: 'video/mp4',
        size: 9,
        kind: 'video' as const,
    };
    const flush = () => act(async () => undefined);

    it('opens the app’s album picker from the file entry’s second step and sends what it picked', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({ items: [shellVideo, photo('a.jpg')], refused: [] }));
        render(<Harness sendImages={sendImages} shellPicker={shell} />);

        openSource('chat.attach.source.album');
        await flush();

        expect(shell.pick).toHaveBeenCalledWith({ source: 'media', selectionLimit: 10 });
        expect(sendImages.mock.calls[0][0]).toEqual([shellVideo, expect.objectContaining({ name: 'a.jpg' })]);
        expect(toast).not.toHaveBeenCalled();
    });

    it('reports what the shell would not copy, naming the limit of the kind the shell says it was', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({
            items: [],
            refused: [{ name: 'clip.mov', kind: 'video', reason: 'too-large' }],
        }));
        render(<Harness sendImages={sendImages} shellPicker={shell} />);

        openSource('chat.attach.source.album');
        await flush();

        expect(shell.pick).toHaveBeenCalledWith({ source: 'media', selectionLimit: 10 });
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.too-large.video');
        expect(sendImages).not.toHaveBeenCalled();
    });

    it('says nothing when a second tap meets the picker still busy with the first', async () => {
        const shell = shellPicker(async () => {
            throw Object.assign(new Error('busy'), { code: 'BUSY' });
        });
        render(<Harness sendImages={jest.fn()} shellPicker={shell} />);

        openSource('chat.attach.source.files');
        await flush();

        expect(toast).not.toHaveBeenCalled();
        expect(report).not.toHaveBeenCalled();
    });

    it('says a picker that broke failed, and logs it', async () => {
        const shell = shellPicker(async () => {
            throw new Error('bridge');
        });
        render(<Harness sendImages={jest.fn()} shellPicker={shell} />);

        openSource('chat.attach.source.files');
        await flush();

        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.sendFailed', variant: 'destructive' });
        expect(report.mock.calls).toEqual([attachFailure('source')]);
    });

    describe('on iOS WebKit without the app picker', () => {
        beforeEach(() => {
            mockAppleTouch = true;
        });
        afterEach(() => {
            mockAppleTouch = false;
            mockNative = false;
        });
        const openSheet = () => {
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.file' }));
        };

        it('tells a browser user that videos go from the app', () => {
            render(<Harness sendImages={jest.fn()} shellPicker={shellPicker(async () => null, true)} />);

            openSheet();

            expect(screen.getByText('chat.attach.source.videoInApp')).toBeInTheDocument();
        });
    });

    it('opens the page input straight from the tap in a browser', () => {
        const shell = shellPicker(async () => null, true);
        render(<Harness sendImages={jest.fn()} shellPicker={shell} />);
        const click = jest.spyOn(screen.getByTestId('chat-attach-files') as HTMLInputElement, 'click');

        openSource('chat.attach.source.files');

        expect(shell.pick).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalledTimes(1);
    });

    it('lets the album input take an mp4, and the files input a document and a photo kept among files, outside iOS', () => {
        render(<Harness sendImages={jest.fn()} />);

        expect((screen.getByTestId('chat-attach-album') as HTMLInputElement).accept).toContain('video/mp4');
        expect((screen.getByTestId('chat-attach-files') as HTMLInputElement).accept).toContain('application/pdf');
        expect((screen.getByTestId('chat-attach-files') as HTMLInputElement).accept).toContain('image/');
    });

    it('keeps image types out of the files input on iOS WebKit', () => {
        mockAppleTouch = true;
        try {
            render(<Harness sendImages={jest.fn()} />);
            expect((screen.getByTestId('chat-attach-files') as HTMLInputElement).accept).not.toContain('image/');
        } finally {
            mockAppleTouch = false;
        }
    });

    it('sends a page video and document through the full judgement, and refuses a QuickTime video by name', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-album', [photo('clip.mov', 'video/quicktime'), photo('clip.mp4', 'video/mp4')]);

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['clip.mp4']);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupportedVideo');
    });

    it('takes an untyped HWP from the files input by its extension, and refuses any other file it lets through', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-files', [
            photo('a.7z', 'application/x-7z-compressed'),
            photo('b.rar', 'application/octet-stream'),
            photo('보고서.hwp', ''),
            photo('b.hwpx', ''),
        ]);
        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['보고서.hwp', 'b.hwpx']);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupported');
    });

    it('sends an audio file from the files input, by its type, an alias or its extension', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-files', [
            photo('memo.m4a', 'audio/x-m4a'),
            photo('song.mp3', 'application/octet-stream'),
            photo('a.pdf', 'application/pdf'),
        ]);
        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['memo.m4a', 'song.mp3', 'a.pdf']);
        expect(toast).not.toHaveBeenCalled();
    });

    it('still refuses an audio format the server does not take', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-files', [photo('clip.aac', 'audio/aac'), photo('a.pdf', 'application/pdf')]);
        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.pdf']);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupported');
    });

    it('sends a ZIP archive from the files input, typed as one, under an alias or generically', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-files', [
            photo('a.zip', 'application/zip'),
            photo('b.zip', 'application/x-zip-compressed'),
            photo('c.zip', 'application/octet-stream'),
        ]);
        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.zip', 'b.zip', 'c.zip']);
        expect(toast).not.toHaveBeenCalled();
    });

    it("refuses a ZIP archive past a file's size limit", () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        const big = photo('big.zip', 'application/zip');
        Object.defineProperty(big, 'size', { value: 60 * 1024 * 1024 });
        pick('chat-attach-files', [big]);

        expect(sendImages).not.toHaveBeenCalled();
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.too-large.file');
    });

    it('keeps the photos entry to photos, whatever the system picker let through', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);

        pick('chat-attach-library', [photo('clip.mp4', 'video/mp4'), photo('a.jpg')]);

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.jpg']);
    });
});

describe('useChatImageAttach — editing and grouping in the grid', () => {
    const turned: PhotoEdit = { ...IDENTITY_PHOTO_EDIT, rotation: 90 };
    const items = [
        { id: 'v', src: 'data:v', kind: 'video' as const, durationMs: 3000 },
        { id: 'p1', src: 'data:p1' },
        { id: 'p2', src: 'data:p2' },
    ];
    const gridPicker = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'granted',
        gridOpen: true,
        picked: items,
        count: items.length,
        photoAt: (index: number) => items[index],
        takePicked: jest.fn().mockResolvedValue({ items: [photo('p1.jpg', 'image/jpeg', 1)], refused: [] }),
        ...over,
    });
    const editor = () => screen.getByRole('dialog', { name: 'chat.attach.edit.title' });
    const queryEditor = () => screen.queryByRole('dialog', { name: 'chat.attach.edit.title' });
    const flush = () => act(async () => undefined);

    it('opens the editor from the Edit button at the first photo it can edit, and reads it and its neighbours', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));

        expect(editor()).toBeInTheDocument();
        expect(picker.loadForEdit).toHaveBeenLastCalledWith('p1', 'p2');
    });

    it('opens the editor at the photo tapped in the picked strip', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.select:{"position":3}' }));

        expect(editor()).toBeInTheDocument();
        expect(picker.loadForEdit).toHaveBeenLastCalledWith('p2', 'p1');
    });

    it('greys the Edit button when nothing picked can be edited', () => {
        const picker = gridPicker({
            picked: [items[0], { id: 'g', src: 'data:g' }],
            editAssets: new Map([
                ['g', { status: 'ready' as const, editable: false, src: 'blob:g', width: 1, height: 1 }],
            ]),
        });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        expect(screen.getByRole('button', { name: 'chat.attach.edit.open' })).toBeDisabled();
    });

    it('offers no crop on a video', () => {
        render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.select:{"position":1}' }));

        expect(within(editor()).getByRole('button', { name: 'chat.attach.edit.crop' })).toBeDisabled();
    });

    it('goes back to the grid keeping the edits with Done', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.done' }));

        expect(queryEditor()).not.toBeInTheDocument();
        expect(picker.restoreEdits).not.toHaveBeenCalled();
        expect(picker.releaseBytes).not.toHaveBeenCalled();
    });

    it('drops the editor’s waiting reads once it closes', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));
        expect(picker.loadForEdit).toHaveBeenLastCalledWith('p1', 'p2');

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.done' }));

        expect(picker.loadForEdit).toHaveBeenLastCalledWith();
    });

    it('leaves at once with ✕ when nothing was changed', () => {
        const picker = gridPicker({ edits: new Map([['p1', turned]]) });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.close' }));

        expect(queryEditor()).not.toBeInTheDocument();
        expect(screen.queryByText('chat.attach.edit.discard.title')).not.toBeInTheDocument();
    });

    it('asks before ✕ throws edits away, and puts back the edits from when the editor opened', () => {
        const before = new Map([['p1', turned]]);
        const picker = gridPicker({ edits: before });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));
        const edited = { ...picker, edits: new Map([...before, ['p2', turned]]) };
        rerender(<Harness sendImages={jest.fn()} picker={edited} />);

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.close' }));
        expect(screen.getByText('chat.attach.edit.discard.title')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.discard.keep' }));
        expect(editor()).toBeInTheDocument();
        expect(picker.restoreEdits).not.toHaveBeenCalled();

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.close' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.discard.confirm' }));

        expect(picker.restoreEdits).toHaveBeenCalledWith(before);
        expect(queryEditor()).not.toBeInTheDocument();
    });

    it('sends from the editor as the grid would, and closes it onto the grid', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker();
        render(<Harness sendImages={sendImages} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.send:{"count":3}' }));
        await flush();

        expect(picker.takePicked).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['p1.jpg']);
        expect(queryEditor()).not.toBeInTheDocument();
    });

    it('closes the editor when the grid closes under it', () => {
        const picker = gridPicker();
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.open' }));

        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, gridOpen: false }} />);
        rerender(<Harness sendImages={jest.fn()} picker={picker} />);

        expect(queryEditor()).not.toBeInTheDocument();
    });

    it('names a photo whose edit could not be drawn, and sends the rest', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            takePicked: jest.fn().mockResolvedValue({ items: [photo('p2.jpg')], refused: [], editFailed: 1 }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":3}' }));
        await flush();

        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toBe('chat.attach.edit.bakeFailed');
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['p2.jpg']);
    });

    it('shows the remembered grouping and stores a change to it', () => {
        mockGrouped = false;
        render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);

        const box = screen.getByRole('checkbox', { name: 'chat.attach.grouped' });
        expect(box).not.toBeChecked();
        fireEvent.click(box);

        expect(mockSetGrouped).toHaveBeenCalledWith(true);
    });

    it('sends the grid pick as one message while grouping is on', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            takePicked: jest.fn().mockResolvedValue({
                items: [photo('a.jpg', 'image/jpeg', 1), photo('b.jpg', 'image/jpeg', 2)],
                refused: [],
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":3}' }));
        await flush();

        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0]).toHaveLength(1);
    });

    it('sends the grid pick as one message each while grouping is off', async () => {
        mockGrouped = false;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            takePicked: jest.fn().mockResolvedValue({
                items: [photo('a.jpg', 'image/jpeg', 1), photo('b.jpg', 'image/jpeg', 2)],
                refused: [],
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":3}' }));
        await flush();

        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.jpg', 'b.jpg']);
        expect(sendImages.mock.calls[0][1]).toEqual({ separately: true });
    });

    it('sends a single passing item the usual way even while grouping is off', async () => {
        mockGrouped = false;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            takePicked: jest
                .fn()
                .mockResolvedValue({ items: [photo('a.jpg'), photo('b.heic', 'image/heic')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":3}' }));
        await flush();

        expect(sendImages.mock.calls[0]).toHaveLength(1);
    });

    it('keeps every path outside the grid to one message, whatever the grouping', async () => {
        mockGrouped = false;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell: AttachmentPicker = {
            pick: jest.fn(async () => ({
                items: [photo('s1.jpg', 'image/jpeg', 3), photo('s2.jpg', 'image/jpeg', 4)],
                refused: [],
            })),
            readPhotos: jest.fn(async items => ({ items, refused: [] })),
            prepareVideo: jest.fn(),
            isUnsupported: () => false,
        };
        render(<Harness sendImages={sendImages} shellPicker={shell} />);

        pick('chat-attach-library', [photo('a.jpg', 'image/jpeg', 1), photo('b.jpg', 'image/jpeg', 2)]);
        pick('chat-attach-album', [photo('c.jpg', 'image/jpeg', 1), photo('d.jpg', 'image/jpeg', 2)]);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.file' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.source.album' }));
        await flush();

        expect(sendImages).toHaveBeenCalledTimes(3);
        for (const call of sendImages.mock.calls) {
            expect(call).toHaveLength(1);
            expect(call[0]).toHaveLength(2);
        }
    });
});

describe('useChatImageAttach — the panel in the keyboard’s place', () => {
    const recent = [
        { id: 'r1', src: 'data:r1' },
        { id: 'r2', src: 'data:r2' },
    ];
    const gridPicker = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'granted',
        recent,
        ...over,
    });
    const openButton = () => screen.getByRole('button', { name: 'chat.attach.open' });
    const panel = () => screen.getByRole('dialog', { name: 'chat.attach.menuTitle' });
    const panelInPage = () =>
        document.querySelector<HTMLElement>('[role="dialog"][aria-label="chat.attach.menuTitle"]');
    const below = () => {
        const match = /^translateY\((-?[\d.e-]+)%\)$/.exec(panelInPage()?.style.transform ?? '');
        return match ? parseFloat(match[1]) : null;
    };
    const inject = (name: string, value: string) =>
        act(() => {
            document.documentElement.style.setProperty(name, value);
        });
    const flush = () => act(async () => undefined);
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('opens under the composer, turns + into ×, and drops the keyboard', () => {
        render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
        const field = screen.getByRole('textbox', { name: 'composer' });
        field.focus();
        expect(state()).toHaveAttribute('data-panel-open', 'false');

        fireEvent.click(openButton());

        expect(panel()).toHaveAttribute('data-state', 'open');
        expect(panel()).toHaveAttribute('aria-modal', 'false');
        expect(state()).toHaveAttribute('data-panel-open', 'true');
        expect(screen.getByRole('button', { name: 'chat.attach.close' })).toBeInTheDocument();
        expect(field).not.toHaveFocus();
    });

    it('takes the last keyboard’s height, and moves the composer up with its slide', () => {
        inject('--safe-bottom', '34px');
        inject('--keyboard-height', '336px');
        render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
        inject('--keyboard-height', '0px');

        fireEvent.click(openButton());

        expect(panel().style.height).toBe('calc(302px + var(--safe-bottom, 0px))');
        expect(panel()).toHaveClass('transition-none');
        expect(below()).toBe(100);
        expect(inset()).toBe(0);
        expect(composerSlides).toEqual([true]);
        act(() => jest.advanceTimersByTime(SLIDE_MS / 3));
        const midway = below() ?? 100;
        expect(midway).toBeGreaterThan(0);
        expect(midway).toBeLessThan(100);
        expect(inset()).toBeCloseTo((1 - midway / 100) * 336, 6);

        slideOver();

        expect(below()).toBe(0);
        expect(panel()).toHaveClass('translate-y-0');
        expect(inset()).toBe(336);
        expect(composerSlides).toEqual([true, false]);
    });

    it('takes the place of a keyboard that is up without moving the composer', () => {
        inject('--keyboard-height', '336px');
        render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
        const field = screen.getByRole('textbox', { name: 'composer' });
        act(() => field.focus());

        fireEvent.click(openButton());

        expect(panel()).toHaveClass('transition-none', 'translate-y-0');
        expect(below()).toBeNull();
        expect(inset()).toBe(336);
        expect(composerSlides).toEqual([]);
        expect(field).not.toHaveFocus();
    });

    it('× dismisses the panel and lets the pick go, the composer descending with it', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        slideOver();
        const whole = inset();
        composerSlides = [];

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.close' }));

        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(picker.clearPicked).toHaveBeenCalledTimes(1);
        expect(openButton()).toBeInTheDocument();
        expect(panelInPage()).toHaveAttribute('data-state', 'closed');
        expect(composerSlides).toEqual([true]);
        act(() => jest.advanceTimersByTime(SLIDE_MS / 3));
        expect(inset()).toBeCloseTo((1 - (below() ?? 0) / 100) * whole, 6);

        slideOver();

        expect(inset()).toBe(0);
        expect(panelInPage()).not.toBeInTheDocument();
        expect(composerSlides).toEqual([true, false]);
    });

    it('Escape dismisses the panel and lets the pick go, the composer descending with it', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(picker.clearPicked).toHaveBeenCalledTimes(1);
        slideOver();
        expect(inset()).toBe(0);
        expect(panelInPage()).not.toBeInTheDocument();
    });

    it('lets the grid above it take Escape first', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, gridOpen: true }} />);

        fireEvent.keyDown(document.activeElement ?? document, { key: 'Escape' });

        expect(picker.closeGrid).toHaveBeenCalledTimes(1);
        expect(picker.clearPicked).not.toHaveBeenCalled();
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    describe('in the app, when the field takes focus', () => {
        beforeEach(() => {
            mockNative = true;
            jest.useFakeTimers();
        });
        afterEach(() => {
            mockNative = false;
            jest.useRealTimers();
        });
        const focusField = () => act(() => screen.getByRole('textbox', { name: 'composer' }).focus());

        it('keeps the pick, and the panel in place holding the composer up until the keyboard covers it', async () => {
            inject('--keyboard-height', '320px');
            inject('--keyboard-height', '0px');
            const picker = gridPicker({ picked: [recent[0]] });
            render(<Harness sendImages={jest.fn()} picker={picker} />);
            fireEvent.click(openButton());
            slideOver();
            const held = inset();
            composerSlides = [];

            focusField();

            expect(state()).toHaveAttribute('data-panel-open', 'false');
            expect(picker.clearPicked).not.toHaveBeenCalled();
            expect(panel()).toHaveAttribute('data-state', 'open');
            expect(inset()).toBe(held);
            await act(async () => {
                document.documentElement.style.setProperty('--keyboard-height', '320px');
            });
            act(() => jest.advanceTimersByTime(KEYBOARD_COVER_MS));

            expect(inset()).toBe(0);
            expect(composerSlides).toEqual([]);
            expect(panelInPage()).not.toBeInTheDocument();
        });

        it('slides the panel down with the composer when no keyboard comes', () => {
            render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
            fireEvent.click(openButton());
            slideOver();
            focusField();
            expect(inset()).not.toBe(0);

            act(() => jest.advanceTimersByTime(KEYBOARD_WAIT_MS));

            expect(composerSlides).toEqual([true, false, true]);
            slideOver();
            expect(inset()).toBe(0);
            expect(panelInPage()).not.toBeInTheDocument();
        });
    });

    it('slides the panel down with the composer at once when the field takes focus in a browser', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        slideOver();
        composerSlides = [];

        act(() => screen.getByRole('textbox', { name: 'composer' }).focus());

        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(composerSlides).toEqual([true]);
        slideOver();
        expect(inset()).toBe(0);
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('closes when the composer locks, rather than coming back when it unlocks', () => {
        const picker = gridPicker();
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());

        rerender(<Harness sendImages={jest.fn()} picker={picker} disabled />);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        slideOver();
        expect(inset()).toBe(0);
        rerender(<Harness sendImages={jest.fn()} picker={picker} />);

        expect(state()).toHaveAttribute('data-panel-open', 'false');
    });

    it('opens the camera and the files sheet as before, closing the panel and keeping its pick', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        const camera = jest.spyOn(screen.getByTestId('chat-attach-camera') as HTMLInputElement, 'click');

        fireEvent.click(openButton());
        slideOver();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.camera' }));
        expect(camera).toHaveBeenCalledTimes(1);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(composerSlides).toEqual([true, false, true]);
        slideOver();

        fireEvent.click(openButton());
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.file' }));
        expect(screen.getByRole('button', { name: 'chat.attach.source.album' })).toBeInTheDocument();
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('readies the composer’s send whenever something is picked, the panel open or closed', () => {
        const picked = { picked: [recent[0]] };
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={gridPicker(picked)} />);
        const ready = () => screen.getByTestId('composer-send').getAttribute('data-ready');
        expect(ready()).toBe('true');

        fireEvent.click(openButton());
        expect(ready()).toBe('true');
        act(() => screen.getByRole('textbox', { name: 'composer' }).focus());
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(ready()).toBe('true');

        rerender(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
        expect(ready()).toBe('false');
        rerender(<Harness sendImages={jest.fn()} picker={gridPicker({ ...picked, preparing: true })} />);
        expect(ready()).toBe('false');
        rerender(<Harness sendImages={jest.fn()} picker={gridPicker(picked)} disabled />);
        expect(ready()).toBe('false');
    });

    it('sends the pick with the typed text as its caption, as one message, and closes the panel', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: [recent[1], recent[0]],
            takePicked: jest.fn().mockResolvedValue({
                items: [photo('r2.jpg', 'image/jpeg', 2), photo('r1.jpg', 'image/jpeg', 1)],
                refused: [],
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="  look at these  " />);
        fireEvent.click(openButton());

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sentPicked).toBe(true);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['r2.jpg', 'r1.jpg']);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'look at these' });
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('sends the pick as one message each with the caption while grouping is off', async () => {
        mockGrouped = false;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: recent,
            takePicked: jest.fn().mockResolvedValue({
                items: [photo('r1.jpg', 'image/jpeg', 1), photo('r2.jpg', 'image/jpeg', 2)],
                refused: [],
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="hi" />);
        fireEvent.click(openButton());

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][1]).toEqual({ separately: true, content: 'hi' });
    });

    it('sends the pick alone when nothing is typed', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: [recent[0]],
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.jpg')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="   " />);
        fireEvent.click(openButton());

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0]).toHaveLength(1);
    });

    it('answers false and sends nothing when nothing is picked, so the page sends its text', () => {
        const picker = gridPicker();
        render(<Harness sendImages={jest.fn()} picker={picker} caption="hi" />);
        fireEvent.click(openButton());

        fireEvent.click(screen.getByTestId('composer-send'));

        expect(sentPicked).toBe(false);
        expect(picker.takePicked).not.toHaveBeenCalled();
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('hands the caption back when nothing in the pick could be sent', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const onUnsentText = jest.fn();
        const picker = gridPicker({
            picked: [recent[0]],
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.heic', 'image/heic')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="hi" onUnsentText={onUnsentText} />);
        fireEvent.click(openButton());

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages).not.toHaveBeenCalled();
        expect(onUnsentText).toHaveBeenCalledWith('hi');
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unsupported');
    });

    it('closes the panel when the grid sends, and leaves the typed text out', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: [recent[0]],
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.jpg')], refused: [] }),
        });
        const { rerender } = render(<Harness sendImages={sendImages} picker={picker} caption="hi" />);
        fireEvent.click(openButton());
        rerender(<Harness sendImages={sendImages} picker={{ ...picker, gridOpen: true }} caption="hi" />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.send:{"count":1}' }));
        await flush();

        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(sendImages.mock.calls[0]).toHaveLength(1);
    });

    it('closes the grid back onto the panel, with the pick kept', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, gridOpen: true }} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerClose' }));

        expect(picker.closeGrid).toHaveBeenCalledTimes(1);
        expect(picker.clearPicked).not.toHaveBeenCalled();
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('closes the panel too when the grid’s camera opens', () => {
        const width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
        const height = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
        try {
            const picker = gridPicker({ count: 1, photoAt: (index: number) => recent[index] });
            const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
            fireEvent.click(openButton());
            rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, gridOpen: true }} />);

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.camera' }));

            expect(picker.closeGrid).toHaveBeenCalledTimes(1);
            expect(state()).toHaveAttribute('data-panel-open', 'false');
        } finally {
            width.mockRestore();
            height.mockRestore();
        }
    });
});

describe('useChatImageAttach — the recent row while the app is asked for its library', () => {
    const recent = [
        { id: 'r1', src: 'data:r1' },
        { id: 'r2', src: 'data:r2' },
    ];
    const openButton = () => screen.getByRole('button', { name: 'chat.attach.open' });
    const row = () => document.querySelector<HTMLElement>('[data-recent-strip]');
    const placeholders = () => document.querySelectorAll('[data-recent-placeholder]');
    const unasked = () => {
        let answer: () => void = () => undefined;
        const probe = jest.fn(
            () =>
                new Promise<null>(resolve => {
                    answer = () => resolve(null);
                })
        );
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: null, probe };
        return { picker, answer: () => act(async () => answer()) };
    };
    beforeEach(() => {
        mockNative = true;
        jest.useFakeTimers();
    });
    afterEach(() => {
        mockNative = false;
        jest.useRealTimers();
    });

    it('stands in skeleton tiles from the panel’s first frame, and fills in where it stands', async () => {
        const { picker, answer } = unasked();
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(openButton());

        const standing = row();
        expect(standing).toBeInTheDocument();
        expect(placeholders().length).toBeGreaterThan(0);
        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, supported: true, access: 'granted', recent }} />);
        await answer();

        expect(row()).toBe(standing);
        expect(standing).not.toHaveAttribute('inert');
        expect(placeholders()).toHaveLength(0);
        expect(screen.getByRole('button', { name: 'chat.attach.recentPhoto:{"position":2}' })).toBeInTheDocument();
    });

    it('closes the row when the app turns out to have no library', async () => {
        const { picker, answer } = unasked();
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        expect(row()).toBeInTheDocument();

        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, supported: false }} />);
        await answer();

        expect(row()).toHaveAttribute('inert');
        act(() => jest.advanceTimersByTime(SLIDE_MS + 100));
        expect(row()).not.toBeInTheDocument();
    });

    it('stops waiting once a probe has come back with no answer, closing the row for this time', async () => {
        const { picker, answer } = unasked();
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());

        await act(async () => undefined);
        await answer();

        expect(row()).toHaveAttribute('inert');
        act(() => jest.advanceTimersByTime(SLIDE_MS + 100));
        expect(row()).not.toBeInTheDocument();
    });

    it('draws no row in a browser, which never has a library', () => {
        mockNative = false;
        const { picker } = unasked();
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(openButton());

        expect(row()).not.toBeInTheDocument();
        expect(screen.getByTestId('attach-entries')).toHaveClass('my-auto');
    });

    it('centres the entries once the app turns out to have no library, while the row folds away', async () => {
        const { picker, answer } = unasked();
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        expect(screen.getByTestId('attach-entries')).toHaveClass('pt-6');

        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, supported: false }} />);
        await answer();
        expect(screen.getByTestId('attach-entries')).toHaveClass('my-auto');
    });
});

describe('useChatImageAttach — the pick above the composer', () => {
    const recent = [
        { id: 'r1', src: 'data:r1' },
        { id: 'r2', src: 'data:r2', kind: 'video' as const, durationMs: 2000 },
    ];
    const gridPicker = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'granted',
        recent,
        ...over,
    });
    const openButton = () => screen.getByRole('button', { name: 'chat.attach.open' });
    const field = () => screen.getByRole('textbox', { name: 'composer' });
    const row = () => screen.queryByRole('group', { name: 'chat.attach.pickedTitle' });
    const thumb = (position: number) =>
        screen.getByRole('button', { name: `chat.attach.edit.select:${JSON.stringify({ position })}` });
    const ready = () => screen.getByTestId('composer-send').getAttribute('data-ready');
    const editor = () => screen.getByRole('dialog', { name: 'chat.attach.edit.title' });
    const queryEditor = () => screen.queryByRole('dialog', { name: 'chat.attach.edit.title' });
    const flush = () => act(async () => undefined);

    it('keeps the pick on screen above the field once the panel closes for the keyboard, with send still live', () => {
        const picker = gridPicker({ picked: recent });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        expect(row()).not.toBeInTheDocument();

        act(() => field().focus());

        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(row()).toBeInTheDocument();
        expect(
            within(row() as HTMLElement).getAllByRole('button', { name: /chat\.attach\.edit\.select/ })
        ).toHaveLength(2);
        expect(thumb(2).querySelector('[data-video-mark]')).toBeInTheDocument();
        expect(ready()).toBe('true');
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('shows the pick above the composer while the panel is open, when some of it is not in the recent row', () => {
        const older = { id: 'g40', src: 'data:g40' };
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: [recent[0], older] })} />);

        fireEvent.click(openButton());

        expect(state()).toHaveAttribute('data-panel-open', 'true');
        expect(
            within(row() as HTMLElement).getAllByRole('button', { name: /chat\.attach\.edit\.select/ })
        ).toHaveLength(2);
        expect(ready()).toBe('true');
    });

    it('shows the pick above the composer while the open panel draws no recent row to show it in', () => {
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: [recent[0]], access: 'denied' })} />);

        fireEvent.click(openButton());

        expect(state()).toHaveAttribute('data-panel-open', 'true');
        expect(row()).toBeInTheDocument();
    });

    it('keeps the row in the composer as it empties, folding the gap above the field with it', () => {
        const picker = gridPicker({ picked: recent });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        const holder = screen.getByTestId('strip-slot').firstElementChild as HTMLElement;
        const strip = () => holder.querySelector('[data-picked-strip]');
        const shown = strip();
        expect(shown).toBeInTheDocument();
        expect(row()).toHaveClass('mb-2');
        expect(holder.className).not.toMatch(/(^|\s)p[by]?-/);

        fireEvent.click(openButton());

        expect(strip()).toBe(shown);
        expect(shown).toHaveAttribute('inert');
        expect(row()).not.toBeInTheDocument();
    });

    it('gives the composer no row where there is no in-app pick', () => {
        render(<Harness sendImages={jest.fn()} />);

        expect(screen.getByTestId('strip-slot')).toBeEmptyDOMElement();
    });

    it('shows no row while nothing is picked, or while the composer is locked', () => {
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={gridPicker()} />);
        expect(row()).not.toBeInTheDocument();

        rerender(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: recent })} disabled />);

        expect(row()).not.toBeInTheDocument();
    });

    it('sends the pick from above the field with the typed text as its caption, as one message', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: recent,
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.jpg')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption=" for you " />);
        expect(state()).toHaveAttribute('data-panel-open', 'false');

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sentPicked).toBe(true);
        expect(picker.takePicked).toHaveBeenCalledTimes(1);
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'for you' });
        expect(state()).toHaveAttribute('data-panel-open', 'false');
    });

    it('unpicks a photo with its ×, and leaves the send to the text once the last one has gone', () => {
        const picker = gridPicker({ picked: recent });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.removePicked:{"position":2}' }));

        expect(picker.toggle).toHaveBeenCalledWith(recent[1]);
        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, picked: [] }} />);
        expect(row()).not.toBeInTheDocument();
        expect(ready()).toBe('false');
    });

    it('keeps the field’s caret through a tap on the row, so removing a photo leaves the keyboard up', () => {
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: recent })} />);
        const remove = screen.getByRole('button', { name: 'chat.attach.removePicked:{"position":1}' });

        expect(fireEvent.pointerDown(remove)).toBe(false);
        expect(fireEvent.mouseDown(remove)).toBe(false);
    });

    it('opens the editor at a tapped thumbnail with no grid under it, dropping the keyboard', () => {
        const picker = gridPicker({ picked: [{ id: 'p1', src: 'data:p1' }, recent[0], { id: 'p3', src: 'data:p3' }] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        const input = field();
        act(() => input.focus());

        fireEvent.click(thumb(2));

        expect(editor()).toBeInTheDocument();
        expect(within(editor()).getByText('chat.attach.edit.counter:{"position":2,"total":3}')).toBeInTheDocument();
        expect(picker.loadForEdit).toHaveBeenLastCalledWith('r1', 'p3', 'p1');
        expect(input).not.toHaveFocus();
        expect(picker.openGrid).not.toHaveBeenCalled();
    });

    it('closes the editor back onto the composer with "완료", and lets the bytes it read go', () => {
        const picker = gridPicker({ picked: recent });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        const input = field();
        act(() => input.focus());
        fireEvent.click(thumb(1));

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.done' }));

        expect(queryEditor()).not.toBeInTheDocument();
        expect(picker.releaseBytes).toHaveBeenCalledTimes(1);
        expect(row()).toBeInTheDocument();
        expect(input).not.toHaveFocus();
    });

    it('lets the bytes go when ✕ leaves the editor over the composer, after asking when there were edits', () => {
        const turned: PhotoEdit = { ...IDENTITY_PHOTO_EDIT, rotation: 90 };
        const picker = gridPicker({ picked: recent });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(thumb(1));
        rerender(<Harness sendImages={jest.fn()} picker={{ ...picker, edits: new Map([['r1', turned]]) }} />);

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.edit.close' }));
        expect(picker.releaseBytes).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.edit.discard.confirm' }));

        expect(picker.restoreEdits).toHaveBeenCalledWith(new Map());
        expect(picker.releaseBytes).toHaveBeenCalledTimes(1);
        expect(queryEditor()).not.toBeInTheDocument();
    });

    it('sends from an editor opened over the composer without the caption, keeping the bytes for the send', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: recent,
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.jpg')], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="stays in the field" />);
        fireEvent.click(thumb(1));

        fireEvent.click(within(editor()).getByRole('button', { name: 'chat.attach.send:{"count":2}' }));
        await flush();

        expect(queryEditor()).not.toBeInTheDocument();
        expect(sendImages.mock.calls[0]).toHaveLength(1);
        expect(picker.releaseBytes).not.toHaveBeenCalled();
    });

    it('fades the row and opens nothing from it while the send reads the pick', () => {
        const picker = gridPicker({ picked: recent, preparing: true });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        expect((row() as HTMLElement).closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');
        fireEvent.click(thumb(1));

        expect(queryEditor()).not.toBeInTheDocument();
    });
});

describe('useChatImageAttach — files waiting above the composer', () => {
    const recent = [
        { id: 'r1', src: 'data:r1' },
        { id: 'r2', src: 'data:r2' },
    ];
    const gridPicker = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'granted',
        recent,
        ...over,
    });
    const shellPicker = (answer: () => Promise<AttachmentPick | null>): AttachmentPicker => ({
        pick: jest.fn(answer),
        readPhotos: jest.fn(async items => ({ items, refused: [] })),
        prepareVideo: jest.fn(),
        isUnsupported: () => false,
    });
    const shellDoc = {
        uri: 'file:///c/attach-pick/a/plan.pdf',
        name: 'plan.pdf',
        type: 'application/pdf',
        size: 2048,
        kind: 'file' as const,
    };
    const openSource = (name: 'chat.attach.source.album' | 'chat.attach.source.files') => {
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.file' }));
        fireEvent.click(screen.getByRole('button', { name }));
    };
    const files = () => screen.queryByRole('group', { name: 'chat.attach.pickedFiles' });
    const chips = () => within(files() as HTMLElement).getAllByRole('listitem');
    const ready = () => screen.getByTestId('composer-send').getAttribute('data-ready');
    const shellPhoto = {
        uri: 'file:///c/attach-pick/b/shot.png',
        name: 'shot.png',
        type: 'image/png',
        size: 4096,
        kind: 'file' as const,
    };
    const doc = (name: string, lastModified = 1) => photo(name, 'application/pdf', lastModified);
    const flush = () => act(async () => undefined);

    it('keeps a pick from the files input above the field instead of sending it, and readies the send', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} />);
        expect(screen.getByTestId('strip-slot')).toBeEmptyDOMElement();

        pick('chat-attach-files', [doc('a.pdf', 1), doc('b.pdf', 2)]);

        expect(sendImages).not.toHaveBeenCalled();
        expect(chips().map(chip => chip.textContent)).toEqual([
            expect.stringContaining('a.pdf'),
            expect.stringContaining('b.pdf'),
        ]);
        expect(ready()).toBe('true');
    });

    it('sends the waiting files with the typed text as one message, and clears the row', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} caption=" the plan " />);
        pick('chat-attach-files', [doc('a.pdf', 1), doc('b.pdf', 2)]);

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sentPicked).toBe(true);
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.pdf', 'b.pdf']);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'the plan' });
        expect(files()).not.toBeInTheDocument();
        expect(ready()).toBe('false');
    });

    it('keeps what the app’s files picker gives above the field, and still sends the album’s at once', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({ items: [shellDoc], refused: [] }));
        render(<Harness sendImages={sendImages} shellPicker={shell} />);

        openSource('chat.attach.source.files');
        await flush();

        expect(shell.pick).toHaveBeenCalledWith({ source: 'document', selectionLimit: 10 });
        expect(sendImages).not.toHaveBeenCalled();
        expect(chips()).toHaveLength(1);

        openSource('chat.attach.source.album');
        await flush();

        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0]).toEqual([shellDoc]);
        expect(chips()).toHaveLength(1);
    });

    it('removes a file with its ×, and leaves the send to the text once the last one has gone', () => {
        render(<Harness sendImages={jest.fn()} />);
        pick('chat-attach-files', [doc('a.pdf', 1), doc('b.pdf', 2)]);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.removeFile:{"name":"a.pdf"}' }));
        expect(chips()).toHaveLength(1);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.removeFile:{"name":"b.pdf"}' }));
        expect(files()).not.toBeInTheDocument();
        expect(ready()).toBe('false');
    });

    it('keeps the waiting files when the panel is dismissed, while the pick goes', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        pick('chat-attach-files', [doc('a.pdf')]);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.close' }));

        expect(picker.clearPicked).toHaveBeenCalledTimes(1);
        expect(chips()).toHaveLength(1);
    });

    it('sends the in-app pick and the waiting files as one message with the caption, whatever the grouping', async () => {
        mockGrouped = false;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({
            picked: recent,
            takePicked: jest.fn().mockResolvedValue({ items: [photo('r1.jpg', 'image/jpeg', 7)], refused: [] }),
        });
        render(<Harness sendImages={sendImages} picker={picker} caption="look" />);
        pick('chat-attach-files', [doc('a.pdf')]);

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(picker.takePicked).toHaveBeenCalledTimes(1);
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['r1.jpg', 'a.pdf']);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'look' });
        expect(files()).not.toBeInTheDocument();
    });

    it('keeps the files and hands the caption back when the in-app pick cannot be read', async () => {
        const sendImages = jest.fn();
        const onUnsentText = jest.fn();
        const picker = gridPicker({ picked: recent, takePicked: jest.fn().mockRejectedValue(new Error('read')) });
        render(<Harness sendImages={sendImages} picker={picker} caption="look" onUnsentText={onUnsentText} />);
        pick('chat-attach-files', [doc('a.pdf')]);

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages).not.toHaveBeenCalled();
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.sendFailed', variant: 'destructive' });
        expect(onUnsentText).toHaveBeenCalledWith('look');
        expect(chips()).toHaveLength(1);
    });

    it('logs an in-app pick it could not read', async () => {
        const picker = gridPicker({ picked: recent, takePicked: jest.fn().mockRejectedValue(new Error('read')) });
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(report.mock.calls).toEqual([attachFailure('grid')]);
    });

    it('counts the in-app pick against the per-message limit, and names it for what is over', () => {
        const picked = Array.from({ length: 9 }, (_, i) => ({ id: `g${i}`, src: `data:g${i}` }));
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked })} />);

        pick('chat-attach-files', [doc('a.pdf', 1), doc('b.pdf', 2)]);

        expect(chips()).toHaveLength(1);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toBe('chat.attach.rejected.limit:{"max":10}');
    });

    it('counts the files already waiting against the limit, across picks', () => {
        render(<Harness sendImages={jest.fn()} />);
        pick(
            'chat-attach-files',
            Array.from({ length: 8 }, (_, i) => doc(`d${i}.pdf`, i))
        );

        pick('chat-attach-files', [doc('x.pdf', 100), doc('y.pdf', 101), doc('z.pdf', 102)]);

        expect(chips()).toHaveLength(10);
        expect(toast.mock.calls[0][0].title).toBe('chat.attach.rejected.limit:{"max":10}');
    });

    it('refuses a file already waiting as the same item picked twice', () => {
        render(<Harness sendImages={jest.fn()} />);
        pick('chat-attach-files', [doc('a.pdf', 1)]);

        pick('chat-attach-files', [doc('a.pdf', 1)]);

        expect(chips()).toHaveLength(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.duplicate');
    });

    it('asks the app’s files picker for the room left, and not at all once there is none', async () => {
        const shell = shellPicker(async () => ({ items: [], refused: [] }));
        const picked = Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, src: `data:g${i}` }));
        const { rerender } = render(
            <Harness sendImages={jest.fn()} picker={gridPicker({ picked })} shellPicker={shell} />
        );

        openSource('chat.attach.source.files');
        await flush();
        expect(shell.pick).toHaveBeenCalledWith({ source: 'document', selectionLimit: 3 });

        const full = Array.from({ length: 10 }, (_, i) => ({ id: `g${i}`, src: `data:g${i}` }));
        rerender(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: full })} shellPicker={shell} />);
        openSource('chat.attach.source.files');
        await flush();

        expect(shell.pick).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.rejected.limit:{"max":10}' });
    });

    it('locks the recent row once the waiting files and the pick together reach the limit', () => {
        const picked = Array.from({ length: 8 }, (_, i) => ({ id: i === 0 ? 'r1' : `g${i}`, src: `data:g${i}` }));
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked })} />);
        pick('chat-attach-files', [doc('a.pdf', 1), doc('b.pdf', 2)]);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));

        expect(screen.getByRole('button', { name: 'chat.attach.recentPhoto:{"position":2}' })).toBeDisabled();
    });

    it('hides the waiting files and holds the send while the composer is locked', () => {
        const { rerender } = render(<Harness sendImages={jest.fn()} />);
        pick('chat-attach-files', [doc('a.pdf')]);

        rerender(<Harness sendImages={jest.fn()} disabled />);

        expect(files()).not.toBeInTheDocument();
        expect(ready()).toBe('false');

        rerender(<Harness sendImages={jest.fn()} />);
        expect(chips()).toHaveLength(1);
    });

    it('keeps a photo from the app’s files picker in the shell while it waits, and reads it at the send', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const read = photo('shot.png', 'image/png', 9);
        const shell = shellPicker(async () => ({ items: [shellPhoto, shellDoc], refused: [] }));
        shell.readPhotos = jest.fn(async items => ({
            items: items.map(item => (item === shellPhoto ? read : item)),
            refused: [],
        }));
        render(<Harness sendImages={sendImages} shellPicker={shell} caption="both" />);

        openSource('chat.attach.source.files');
        await flush();
        expect(chips()).toHaveLength(2);
        expect(shell.readPhotos).not.toHaveBeenCalled();

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(shell.readPhotos).toHaveBeenCalledWith([shellPhoto, shellDoc]);
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0]).toEqual([read, shellDoc]);
        expect(sendImages.mock.calls[0][1]).toEqual({ content: 'both' });
        expect(files()).not.toBeInTheDocument();
    });

    it('names a waiting photo that cannot be read at the send, and sends the rest', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({ items: [shellPhoto, shellDoc], refused: [] }));
        shell.readPhotos = jest.fn(async () => ({
            items: [shellDoc],
            refused: [{ name: 'shot.png', kind: 'image' as const, reason: 'unreadable' as const }],
        }));
        render(<Harness sendImages={sendImages} shellPicker={shell} />);
        openSource('chat.attach.source.files');
        await flush();

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages.mock.calls[0][0]).toEqual([shellDoc]);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast.mock.calls[0][0].title).toContain('chat.attach.rejected.unreadable');
        expect(files()).not.toBeInTheDocument();
    });

    it('reads the waiting photos before the in-app pick, and sends them together after it', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const order: string[] = [];
        const read = photo('shot.png', 'image/png', 9);
        const shell = shellPicker(async () => ({ items: [shellPhoto], refused: [] }));
        shell.readPhotos = jest.fn(async () => {
            order.push('held');
            return { items: [read], refused: [] };
        });
        const picker = gridPicker({
            picked: recent,
            takePicked: jest.fn(async () => {
                order.push('pick');
                return { items: [photo('r1.jpg', 'image/jpeg', 7)], refused: [] };
            }),
        });
        render(<Harness sendImages={sendImages} picker={picker} shellPicker={shell} />);
        openSource('chat.attach.source.files');
        await flush();

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(order).toEqual(['held', 'pick']);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['r1.jpg', 'shot.png']);
    });

    it('keeps the files, the in-app pick and the caption when the waiting photos cannot be read at all', async () => {
        const sendImages = jest.fn();
        const onUnsentText = jest.fn();
        const shell = shellPicker(async () => ({ items: [shellPhoto], refused: [] }));
        shell.readPhotos = jest.fn().mockRejectedValue(new Error('bridge'));
        const picker = gridPicker({ picked: recent });
        render(
            <Harness
                sendImages={sendImages}
                picker={picker}
                shellPicker={shell}
                caption="look"
                onUnsentText={onUnsentText}
            />
        );
        openSource('chat.attach.source.files');
        await flush();

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        expect(sendImages).not.toHaveBeenCalled();
        expect(picker.takePicked).not.toHaveBeenCalled();
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.sendFailed', variant: 'destructive' });
        expect(onUnsentText).toHaveBeenCalledWith('look');
        expect(chips()).toHaveLength(1);
        expect(ready()).toBe('true');
        expect(report.mock.calls).toEqual([attachFailure('held')]);
    });

    it('holds the send while the waiting photos are read, so they cannot go twice', async () => {
        let finish: (pick: AttachmentPick) => void = () => undefined;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({ items: [shellPhoto], refused: [] }));
        shell.readPhotos = jest.fn(() => new Promise<AttachmentPick>(resolve => (finish = resolve)));
        render(<Harness sendImages={sendImages} shellPicker={shell} />);
        openSource('chat.attach.source.files');
        await flush();

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();
        expect(ready()).toBe('false');
        expect((files() as HTMLElement).closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');
        fireEvent.click(screen.getByTestId('composer-send'));
        expect(sentPicked).toBe(false);

        await act(async () => finish({ items: [photo('shot.png', 'image/png')], refused: [] }));
        expect(sendImages).toHaveBeenCalledTimes(1);
    });

    it('keeps the waiting files with their room: another room shows its own, and coming back finds them', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = gridPicker({ picked: [recent[0]] });
        const { rerender } = render(<Harness sendImages={sendImages} picker={picker} scope="room-a" />);
        pick('chat-attach-files', [doc('a.pdf')]);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.open' }));
        expect(state()).toHaveAttribute('data-panel-open', 'true');

        rerender(<Harness sendImages={sendImages} picker={picker} scope="room-a" />);
        expect(chips()).toHaveLength(1);
        expect(picker.clearPicked).not.toHaveBeenCalled();

        const cleared = gridPicker();
        rerender(<Harness sendImages={sendImages} picker={cleared} scope="room-b" />);

        expect(files()).not.toBeInTheDocument();
        expect(cleared.clearPicked).toHaveBeenCalledTimes(1);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(ready()).toBe('false');

        pick('chat-attach-files', [doc('b.pdf')]);
        expect(chips().map(chip => chip.textContent)).toEqual([expect.stringContaining('b.pdf')]);

        rerender(<Harness sendImages={sendImages} picker={cleared} scope="room-a" />);
        expect(chips().map(chip => chip.textContent)).toEqual([expect.stringContaining('a.pdf')]);
        expect(ready()).toBe('true');

        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0].map((f: File) => f.name)).toEqual(['a.pdf']);
    });

    it('finds a room’s waiting files again after the composer left the page and came back', () => {
        const { unmount } = render(<Harness sendImages={jest.fn()} scope="room-a" />);
        pick('chat-attach-files', [doc('a.pdf')]);
        unmount();

        render(<Harness sendImages={jest.fn()} scope="room-a" />);

        expect(chips()).toHaveLength(1);
    });

    it('keeps nothing for a composer with no scope', () => {
        const { unmount } = render(<Harness sendImages={jest.fn()} />);
        pick('chat-attach-files', [doc('a.pdf')]);
        unmount();

        render(<Harness sendImages={jest.fn()} />);

        expect(files()).not.toBeInTheDocument();
    });

    it('lets sent files leave the room they waited in, even when the composer moved on during the read', async () => {
        let finish: (pick: AttachmentPick) => void = () => undefined;
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker(async () => ({ items: [shellPhoto], refused: [] }));
        shell.readPhotos = jest.fn(() => new Promise<AttachmentPick>(resolve => (finish = resolve)));
        const { rerender } = render(<Harness sendImages={sendImages} shellPicker={shell} scope="room-a" />);
        openSource('chat.attach.source.files');
        await flush();
        fireEvent.click(screen.getByTestId('composer-send'));
        await flush();

        rerender(<Harness sendImages={sendImages} shellPicker={shell} scope="room-b" />);
        await act(async () => finish({ items: [photo('shot.png', 'image/png')], refused: [] }));
        expect(sendImages).toHaveBeenCalledTimes(1);

        rerender(<Harness sendImages={sendImages} shellPicker={shell} scope="room-a" />);
        expect(files()).not.toBeInTheDocument();
    });

    it('clears the in-app pick when the composer moves to another thread', () => {
        const picker = gridPicker({ picked: [recent[0]] });
        const { rerender } = render(<Harness sendImages={jest.fn()} picker={picker} scope="c1/5" />);

        rerender(<Harness sendImages={jest.fn()} picker={picker} scope="c1/6" />);

        expect(picker.clearPicked).toHaveBeenCalledTimes(1);
        expect(picker.closeGrid).toHaveBeenCalledTimes(1);
    });

    it('holds the send while a send reads the in-app pick, so the files cannot go twice', () => {
        render(<Harness sendImages={jest.fn()} picker={gridPicker({ picked: recent, preparing: true })} />);
        pick('chat-attach-files', [doc('a.pdf')]);

        expect(ready()).toBe('false');
        expect((files() as HTMLElement).closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true');
    });
});

describe('useChatImageAttach — the camera inside the app', () => {
    const openButton = () => screen.getByRole('button', { name: 'chat.attach.open' });
    const flush = () => act(async () => undefined);
    const tapCamera = async () => {
        fireEvent.click(openButton());
        slideOver();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.camera' }));
        await flush();
    };
    const cameraClick = () => jest.spyOn(screen.getByTestId('chat-attach-camera') as HTMLInputElement, 'click');
    beforeEach(() => {
        mockNative = true;
        jest.useFakeTimers();
    });
    afterEach(() => {
        mockNative = false;
        jest.useRealTimers();
    });

    it('opens the camera at once with the permission on', async () => {
        render(<Harness sendImages={jest.fn()} now={() => 0} />);
        const click = cameraClick();

        await tapCamera();

        expect(mockPermission.request).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalledTimes(1);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
    });

    it('guides over the open panel instead of opening a camera that is off', async () => {
        mockPermission.status.mockResolvedValue('BLOCKED');
        render(<Harness sendImages={jest.fn()} now={() => 0} />);
        const click = cameraClick();

        fireEvent.click(openButton());
        slideOver();
        await flush();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.camera, chat.attach.off' }));
        await flush();

        expect(click).not.toHaveBeenCalled();
        expect(guide()).toMatchObject({ kind: 'CAMERA', variant: 'settings' });
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('takes the photo with the app camera when the yes came after the tap window', async () => {
        let clock = 0;
        mockPermission.status.mockResolvedValueOnce('DENIED').mockResolvedValue('DENIED');
        mockPermission.request.mockImplementation(async () => {
            clock += INPUT_CLICK_WINDOW_MS + 1;
            mockPermission.status.mockResolvedValue('GRANTED');
            return 'GRANTED';
        });
        mockCapture.mockResolvedValue({ assets: [{ base64: btoa('jpeg'), type: 'image/jpeg', fileName: 'shot.jpg' }] });
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} now={() => clock} />);
        const click = cameraClick();

        await tapCamera();
        await flush();

        expect(click).not.toHaveBeenCalled();
        expect(mockCapture).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0][0]).toMatchObject({ name: 'shot.jpg', type: 'image/jpeg' });
    });

    it('sends nothing when the app camera was left without a photo', async () => {
        let clock = 0;
        mockPermission.status.mockResolvedValue('DENIED');
        mockPermission.request.mockImplementation(async () => {
            clock += INPUT_CLICK_WINDOW_MS + 1;
            return 'GRANTED';
        });
        mockCapture.mockResolvedValue({ didCancel: true });
        const sendImages = jest.fn();
        render(<Harness sendImages={sendImages} now={() => clock} />);

        await tapCamera();
        await flush();

        expect(sendImages).not.toHaveBeenCalled();
    });

    it('drops an answer that lands after the composer moved to another conversation', async () => {
        let answer: (status: Status) => void = () => undefined;
        mockPermission.status.mockResolvedValue('DENIED');
        mockPermission.request.mockImplementation(() => new Promise(resolve => (answer = resolve)));
        const { rerender } = render(<Harness sendImages={jest.fn()} now={() => 0} scope="room-a" />);
        const click = cameraClick();

        await tapCamera();
        rerender(<Harness sendImages={jest.fn()} now={() => 0} scope="room-b" />);
        await act(async () => answer('GRANTED'));

        expect(click).not.toHaveBeenCalled();
        expect(mockCapture).not.toHaveBeenCalled();
    });

    it('asks nothing in a browser, where the tap opens the camera itself', () => {
        mockNative = false;
        render(<Harness sendImages={jest.fn()} />);
        const click = cameraClick();

        fireEvent.click(openButton());
        slideOver();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.camera' }));

        expect(mockPermission.request).not.toHaveBeenCalled();
        expect(click).toHaveBeenCalledTimes(1);
    });

    it('asks for photos from the tap, not from opening the panel, and then opens the grid', async () => {
        mockPermission.status.mockResolvedValue('DENIED');
        mockPermission.request.mockImplementation(async () => {
            mockPermission.status.mockResolvedValue('GRANTED');
            return 'GRANTED';
        });
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: null };
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(openButton());
        await flush();
        expect(mockPermission.request).not.toHaveBeenCalled();
        expect(picker.probe).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.photo' }));
        await flush();
        expect(mockPermission.request).toHaveBeenCalledWith('PHOTO_LIBRARY');
        expect(picker.probe).toHaveBeenCalled();
        expect(picker.openGrid).toHaveBeenCalledTimes(1);
    });

    it('dims the chips that are off by name, and offers to turn photos on without reading the library', async () => {
        mockPermission.status.mockResolvedValue('BLOCKED');
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: null };
        render(<Harness sendImages={jest.fn()} picker={picker} />);

        fireEvent.click(openButton());
        await flush();

        expect(screen.getByRole('button', { name: 'chat.attach.photo, chat.attach.off' })).toBeEnabled();
        expect(picker.probe).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.photosOff.turnOn' }));
        await flush();
        expect(guide()).toMatchObject({ kind: 'PHOTO_LIBRARY', opensBeneath: true });
    });

    it('offers to allow photos where they would be, before the phone was ever asked', async () => {
        mockPermission.status.mockResolvedValue('DENIED');
        mockPermission.request.mockImplementation(async () => {
            mockPermission.status.mockResolvedValue('GRANTED');
            return 'GRANTED';
        });
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: null };
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        await flush();

        expect(screen.getByText('chat.attach.photosAsk.title')).toBeInTheDocument();
        expect(mockPermission.request).not.toHaveBeenCalled();
        expect(picker.probe).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'permissions.actions.allow' }));
        await flush();

        expect(mockPermission.request).toHaveBeenCalledWith('PHOTO_LIBRARY');
        expect(picker.probe).toHaveBeenCalled();
        expect(screen.queryByText('chat.attach.photosAsk.title')).not.toBeInTheDocument();
    });

    it.each([
        ['granted', 'GRANTED', 'chat.attach.photosEmpty.title'],
        ['limited', 'LIMITED', 'chat.attach.photosNoneChosen.title'],
    ] as const)('says why there are no photos with %s access', async (access, status, title) => {
        mockPermission.status.mockResolvedValue(status);
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: true, access, recentLoaded: true };
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        await flush();

        expect(screen.getByText(title)).toBeInTheDocument();
        const choose = screen.queryByRole('button', { name: 'chat.attach.photosNoneChosen.choose' });
        if (access === 'granted') expect(choose).not.toBeInTheDocument();
        else {
            fireEvent.click(choose as HTMLElement);
            expect(picker.manageSelection).toHaveBeenCalled();
        }
        expect(screen.queryByRole('button', { name: 'chat.attach.addPhotos' })).not.toBeInTheDocument();
    });

    it.each([
        ['granted', 'GRANTED', 0],
        ['limited', 'LIMITED', 1],
    ] as const)(
        'with %s access and photos to show, asks for more only when the library is limited (%s)',
        async (access, status, tiles) => {
            mockPermission.status.mockResolvedValue(status);
            const picker: PhotoPicker = {
                ...unsupportedPicker(),
                supported: true,
                access,
                recentLoaded: true,
                recent: [{ id: 'p1', src: 'data:p1' }],
            };
            render(<Harness sendImages={jest.fn()} picker={picker} />);
            fireEvent.click(openButton());
            await flush();

            const add = screen.queryAllByRole('button', { name: 'chat.attach.addPhotos' });
            expect(add).toHaveLength(tiles);
            add.forEach(button => fireEvent.click(button));
            expect(picker.manageSelection).toHaveBeenCalledTimes(tiles);
        }
    );

    const sharing = (over: Partial<PhotoPicker> = {}): PhotoPicker => ({
        ...unsupportedPicker(),
        supported: true,
        access: 'limited',
        recentLoaded: true,
        recent: [{ id: 'p1', src: 'data:p1' }],
        ...over,
    });
    const systemPicker = (pick: AttachmentPicker['pick'], unsupported = false): AttachmentPicker => ({
        pick,
        readPhotos: jest.fn(async items => ({ items, refused: [] })),
        prepareVideo: jest.fn() as unknown as AttachmentPicker['prepareVideo'],
        isUnsupported: () => unsupported,
    });
    const ADD = { name: 'chat.attach.addPhotos' };
    const CHANGE = { name: 'chat.attach.changeVisiblePhotos' };

    it.each([
        [true, false, 'the system picker', 1],
        [true, true, 'the visible photos', 0],
        [false, false, 'the visible photos', 0],
    ] as const)(
        'with a selection sheet that starts ticked: %s, and the system picker missing: %s, the add tile opens %s',
        async (startsTicked, unsupported, opens, changeTiles) => {
            const width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
            const height = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
            mockStartsTicked = startsTicked;
            mockPermission.status.mockResolvedValue('LIMITED');
            const pick = jest.fn().mockResolvedValue(null);
            const picker = sharing({ gridOpen: true });
            render(<Harness sendImages={jest.fn()} picker={picker} shellPicker={systemPicker(pick, unsupported)} />);
            await flush();

            fireEvent.click(screen.getByRole('button', ADD));
            await flush();
            const usesSystemPicker = opens === 'the system picker';
            expect(pick).toHaveBeenCalledTimes(usesSystemPicker ? 1 : 0);
            expect(picker.manageSelection).toHaveBeenCalledTimes(usesSystemPicker ? 0 : 1);

            const change = screen.queryAllByRole('button', CHANGE);
            expect(change).toHaveLength(changeTiles);
            change.forEach(button => fireEvent.click(button));
            expect(picker.manageSelection).toHaveBeenCalledTimes(1);
            width.mockRestore();
            height.mockRestore();
        }
    );

    it('sends what the system picker gave, closes the grid and the panel, and leaves the in-app pick alone', async () => {
        mockStartsTicked = true;
        mockPermission.status.mockResolvedValue('LIMITED');
        const pick = jest.fn().mockResolvedValue({ items: [photo('new.jpg')], refused: [] });
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const picker = sharing({ picked: [{ id: 'p1', src: 'data:p1' }] });
        render(<Harness sendImages={sendImages} picker={picker} shellPicker={systemPicker(pick)} />);
        fireEvent.click(openButton());
        await flush();

        expect(screen.queryByRole('button', CHANGE)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', ADD));
        await flush();

        expect(pick).toHaveBeenCalledWith({ source: 'media', selectionLimit: 10 });
        expect(sendImages.mock.calls.map(([files]) => files.map((file: File) => file.name))).toEqual([['new.jpg']]);
        expect(picker.closeGrid).toHaveBeenCalledTimes(1);
        expect(state()).toHaveAttribute('data-panel-open', 'false');
        expect(picker.takePicked).not.toHaveBeenCalled();
        expect(picker.clearPicked).not.toHaveBeenCalled();
    });

    it('keeps the panel and the grid when the system picker is left without a pick', async () => {
        mockStartsTicked = true;
        mockPermission.status.mockResolvedValue('LIMITED');
        const pick = jest.fn().mockResolvedValue({ items: [], refused: [] });
        const sendImages = jest.fn();
        const picker = sharing();
        render(<Harness sendImages={sendImages} picker={picker} shellPicker={systemPicker(pick)} />);
        fireEvent.click(openButton());
        await flush();
        fireEvent.click(screen.getByRole('button', ADD));
        await flush();

        expect(pick).toHaveBeenCalledTimes(1);
        expect(sendImages).not.toHaveBeenCalled();
        expect(picker.closeGrid).not.toHaveBeenCalled();
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('does not close the panel of a room opened while the system picker was up', async () => {
        mockStartsTicked = true;
        mockPermission.status.mockResolvedValue('LIMITED');
        let answer: (pick: AttachmentPick) => void = () => undefined;
        const pick = jest.fn(() => new Promise<AttachmentPick>(resolve => (answer = resolve)));
        const picker = sharing();
        const shell = systemPicker(pick);
        const room = (scope: string) => (
            <Harness
                sendImages={jest.fn().mockResolvedValue(undefined)}
                picker={picker}
                shellPicker={shell}
                scope={scope}
            />
        );
        const { rerender } = render(room('a'));
        fireEvent.click(openButton());
        await flush();
        fireEvent.click(screen.getByRole('button', ADD));
        rerender(room('b'));
        fireEvent.click(openButton());
        await flush();
        expect(state()).toHaveAttribute('data-panel-open', 'true');

        await act(async () => answer({ items: [photo('new.jpg')], refused: [] }));
        expect(state()).toHaveAttribute('data-panel-open', 'true');
    });

    it('does not call the library empty when it could not be read', async () => {
        mockPermission.status.mockResolvedValue('GRANTED');
        const picker: PhotoPicker = { ...unsupportedPicker(), supported: true, access: 'granted', recentLoaded: false };
        render(<Harness sendImages={jest.fn()} picker={picker} />);
        fireEvent.click(openButton());
        await flush();

        expect(screen.queryByTestId('attach-photos-card')).not.toBeInTheDocument();
    });
});

describe('useChatImageAttach — audio picked from the files input', () => {
    const shellPicker = (): AttachmentPicker => ({
        pick: jest.fn(),
        readPhotos: jest.fn(async items => ({ items, refused: [] })),
        prepareVideo: jest.fn(),
        isUnsupported: () => false,
    });
    const audio = (name: string, lastModified = 1) => photo(name, 'audio/mp4', lastModified);
    const empty = (name: string, type = 'audio/mp4') => new File([], name, { type, lastModified: 1 });
    const sheetTitle = (count: number) => `chat.attach.audioSend.title:${JSON.stringify({ count })}`;
    const sheet = (count: number) => screen.queryByRole('dialog', { name: sheetTitle(count) });
    const strip = () => screen.queryByRole('group', { name: 'chat.attach.pickedFiles' });
    const removeButton = (name: string) =>
        screen.getByRole('button', { name: `chat.attach.removeFile:${JSON.stringify({ name })}` });
    const flush = () => act(async () => undefined);

    it('asks to confirm a pick of audio alone in the send sheet, rather than keeping it above the field', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} shellPicker={shellPicker()} />);

        pick('chat-attach-files', [audio('a.m4a', 1), audio('b.m4a', 2)]);

        expect(sheet(2)).toBeInTheDocument();
        expect(within(sheet(2) as HTMLElement).getByText('a.m4a')).toBeInTheDocument();
        expect(within(sheet(2) as HTMLElement).getByText('b.m4a')).toBeInTheDocument();
        expect(strip()).not.toBeInTheDocument();
        expect(sendImages).not.toHaveBeenCalled();
    });

    it('keeps the sheet open as rows are removed, and closes it with the last one', async () => {
        render(<Harness sendImages={jest.fn()} shellPicker={shellPicker()} />);
        pick('chat-attach-files', [audio('a.m4a', 1), audio('b.m4a', 2)]);

        fireEvent.click(removeButton('a.m4a'));
        expect(sheet(1)).toBeInTheDocument();
        expect(screen.queryByText('a.m4a')).not.toBeInTheDocument();

        fireEvent.click(removeButton('b.m4a'));
        await flush();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('sends what the sheet holds as one message through the shell read', async () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        const shell = shellPicker();
        render(<Harness sendImages={sendImages} shellPicker={shell} />);
        const a = audio('a.m4a', 1);
        const b = audio('b.m4a', 2);
        pick('chat-attach-files', [a, b]);

        fireEvent.click(
            within(sheet(2) as HTMLElement).getByRole('button', {
                name: `chat.attach.audioSend.send:${JSON.stringify({ count: 2 })}`,
            })
        );
        await flush();

        expect(shell.readPhotos).toHaveBeenCalledWith([a, b]);
        expect(sendImages).toHaveBeenCalledTimes(1);
        expect(sendImages.mock.calls[0][0]).toEqual([a, b]);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('logs audio it could not read, and says so', async () => {
        const shell = shellPicker();
        shell.readPhotos = jest.fn().mockRejectedValue(new Error('bridge'));
        render(<Harness sendImages={jest.fn()} shellPicker={shell} />);
        pick('chat-attach-files', [audio('private.m4a', 1)]);

        fireEvent.click(
            within(sheet(1) as HTMLElement).getByRole('button', {
                name: `chat.attach.audioSend.send:${JSON.stringify({ count: 1 })}`,
            })
        );
        await flush();

        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.sendFailed', variant: 'destructive' });
        expect(report.mock.calls).toEqual([attachFailure('audio')]);
        expect(JSON.stringify(report.mock.calls)).not.toContain('private.m4a');
    });

    it('keeps audio picked with a document above the field, as any file', () => {
        const sendImages = jest.fn().mockResolvedValue(undefined);
        render(<Harness sendImages={sendImages} shellPicker={shellPicker()} />);

        pick('chat-attach-files', [audio('a.m4a', 1), photo('b.pdf', 'application/pdf', 2)]);

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(within(strip() as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
        expect(sendImages).not.toHaveBeenCalled();
    });

    it('lists each refused file with its reason, and goes on with the rest when asked', async () => {
        render(<Harness sendImages={jest.fn()} shellPicker={shellPicker()} />);

        pick('chat-attach-files', [audio('a.m4a', 1), empty('blank.m4a'), photo('clip.aac', 'audio/aac', 3)]);

        const dialog = screen.getByRole('alertdialog');
        expect(within(dialog).getByText('chat.attach.unsendable.title')).toBeInTheDocument();
        expect(within(dialog).getByText('blank.m4a')).toBeInTheDocument();
        expect(within(dialog).getByText('chat.attach.rejected.empty')).toBeInTheDocument();
        expect(within(dialog).getByText('clip.aac')).toBeInTheDocument();
        expect(within(dialog).getByText(/^chat\.attach\.rejected\.unsupported/)).toBeInTheDocument();
        expect(within(dialog).queryByText('a.m4a')).not.toBeInTheDocument();
        expect(sheet(1)).not.toBeInTheDocument();
        expect(strip()).not.toBeInTheDocument();

        fireEvent.click(
            within(dialog).getByRole('button', {
                name: `chat.attach.unsendable.sendRest:${JSON.stringify({ count: 1 })}`,
            })
        );
        await flush();

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(sheet(1)).toBeInTheDocument();
        expect(within(sheet(1) as HTMLElement).getByText('a.m4a')).toBeInTheDocument();
    });

    it('keeps the rest above the field when it is more than audio', async () => {
        render(<Harness sendImages={jest.fn()} shellPicker={shellPicker()} />);

        pick('chat-attach-files', [audio('a.m4a', 1), photo('b.pdf', 'application/pdf', 2), empty('blank.m4a')]);
        fireEvent.click(
            within(screen.getByRole('alertdialog')).getByRole('button', {
                name: `chat.attach.unsendable.sendRest:${JSON.stringify({ count: 2 })}`,
            })
        );
        await flush();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(within(strip() as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
    });

    it('offers only OK when nothing in the pick can be sent', async () => {
        const sendImages = jest.fn();
        render(<Harness sendImages={sendImages} shellPicker={shellPicker()} />);

        pick('chat-attach-files', [empty('blank.m4a'), photo('clip.aac', 'audio/aac', 2)]);

        const dialog = screen.getByRole('alertdialog');
        expect(
            within(dialog)
                .getAllByRole('button')
                .map(button => button.textContent)
        ).toEqual(['chat.attach.unsendable.ok']);

        fireEvent.click(within(dialog).getByRole('button', { name: 'chat.attach.unsendable.ok' }));
        await flush();

        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(strip()).not.toBeInTheDocument();
        expect(sendImages).not.toHaveBeenCalled();
    });
});
