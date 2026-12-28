import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import type { DomainChat } from '@chatic/runtime-react';

import { resetRoomAudioStore, useRoomAudioStore } from '../stores/roomAudioStore';
import { resetAudioTypeProbe } from '../utils/audioPlayback';
import { MessageImages } from './MessageImages';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, vars?: { position?: number }) => (vars?.position ? `${key}:${vars.position}` : key),
    }),
}));
let mockNative = false;
const mockDownload = jest.fn();
jest.mock('../lib/fileDownload', () => ({ downloadInBrowser: (...args: unknown[]) => mockDownload(...args) }));
const toast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast: (arg: unknown) => toast(arg) }));
const mockSendProgress = new Map<string, (number | undefined)[]>();
const mockSentPreviews = new Map<string, string[]>();
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useImageSendProgress: (pendingId?: string) => (pendingId ? mockSendProgress.get(pendingId) : undefined),
            useSentImagePreviews: (pendingId?: string) => (pendingId ? mockSentPreviews.get(pendingId) : undefined),
        },
        get files() {
            return { kind: mockNative ? 'shell' : 'browser' };
        },
    })
);
const mockNavigate = jest.fn();
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockNavigate,
}));
const refresh = jest.fn().mockResolvedValue(true);
jest.mock('../hooks/useImageAddressRefresh', () => ({ useImageAddressRefresh: () => refresh }));

type Request = { key: string; variant: string; url: string } | undefined;
const cachedKeys = new Map<string, string | 'pending'>();
const rejected: string[] = [];
const requested: Request[][] = [];
const leads: (number | undefined)[] = [];
jest.mock('../hooks/useCachedImages', () => ({
    useCachedImages: (requests: Request[], lead?: number) => {
        requested.push(requests);
        leads.push(lead);
        return {
            images: requests.map(request => {
                if (!request) return undefined;
                const kept = cachedKeys.get(request.key);
                if (kept === 'pending') return { status: 'pending' };
                return kept ? { status: 'cached', src: kept } : { status: 'direct', src: request.url };
            }),
            reject: (index: number) => {
                const request = requests[index];
                if (!request || !cachedKeys.has(request.key)) return false;
                rejected.push(request.key);
                return true;
            },
        };
    },
}));

type FrameRequest = { key: string; url: string } | undefined;
const frameAnswers = new Map<string, { status: 'image'; src: string } | { status: 'element'; url: string }>();
const frameCalls: { requests: FrameRequest[]; visible: boolean }[] = [];
jest.mock('../hooks/useVideoFrames', () => ({
    useVideoFrames: (requests: FrameRequest[], visible: boolean) => {
        frameCalls.push({ requests, visible });
        return requests.map(request =>
            request ? (frameAnswers.get(request.key) ?? { status: 'pending' }) : undefined
        );
    },
}));

type Uploads = NonNullable<DomainChat['upload$$']>;
const sent = (id: string, thumb: string) =>
    ({ id, status: 'stored', orgUrl: `https://s3/${id}`, thumbUrl: thumb }) as Uploads[number];

beforeEach(() => {
    mockNative = false;
    mockDownload.mockReset();
    toast.mockClear();
    refresh.mockClear();
    cachedKeys.clear();
    rejected.length = 0;
    requested.length = 0;
    leads.length = 0;
    frameAnswers.clear();
    frameCalls.length = 0;
    mockSendProgress.clear();
});

describe('MessageImages', () => {
    it('re-reads the message from its cloud when an image fails, and shows a placeholder meanwhile', () => {
        const uploads = [sent('u1', 'https://s3/u1-thumb-old'), sent('u2', 'https://s3/u2-thumb')];
        const { container } = render(<MessageImages uploads={uploads} chatId="ch1:5" cid="cloud-b" align="start" />);

        act(() => {
            fireEvent.error(container.querySelectorAll('img')[0]);
        });

        expect(refresh).toHaveBeenCalledWith({ cid: 'cloud-b', chatId: 'ch1:5', src: 'https://s3/u1-thumb-old' });
        expect(container.querySelectorAll('img')).toHaveLength(1);
    });

    it('draws the fresh address once the re-read brings one', () => {
        const { container, rerender } = render(
            <MessageImages uploads={[sent('u1', 'https://s3/old')]} chatId="ch1:5" cid="c" align="start" />
        );
        act(() => {
            fireEvent.error(container.querySelector('img') as HTMLImageElement);
        });
        expect(container.querySelector('img')).toBeNull();

        rerender(<MessageImages uploads={[sent('u1', 'https://s3/new')]} chatId="ch1:5" cid="c" align="start" />);

        expect(container.querySelector('img')).toHaveAttribute('src', 'https://s3/new');
    });

    it('never re-reads for a local preview', () => {
        const uploads = [{ localStatus: 'sending', localThumbUrl: 'blob:1' }] as Uploads;
        const { container } = render(<MessageImages uploads={uploads} chatId="tmp-1" cid="c" align="end" />);

        fireEvent.error(container.querySelector('img') as HTMLImageElement);

        expect(refresh).not.toHaveBeenCalled();
    });

    it('draws each pending slot its own progress, by its place in the message', () => {
        const uploads = [
            { localStatus: 'sending', localThumbUrl: 'blob:1' },
            {
                localStatus: 'sending',
                localThumbUrl: '',
                localName: 'plan.pdf',
                localContentType: 'application/pdf',
                localSize: 2 * 1024 * 1024,
            },
            { localStatus: 'sending', localThumbUrl: 'blob:3' },
        ] as Uploads;
        mockSendProgress.set('tmp-1', [0.3, 0.5, undefined]);
        const { container } = render(<MessageImages uploads={uploads} chatId="tmp-1" cid="c" align="end" />);

        const bars = screen.getAllByRole('progressbar');
        expect(bars.map(bar => bar.getAttribute('aria-valuenow'))).toEqual(['30', '50']);
        expect(bars[0]).toHaveAccessibleName('chat.attach.sending');
        expect(screen.getByText('1 MB / 2 MB')).toBeInTheDocument();
        expect(container.querySelectorAll('.animate-spin')).toHaveLength(1);
    });

    it('shows no upload progress on a message that is not pending', () => {
        mockSendProgress.set('ch1:5', [0.5]);
        render(<MessageImages uploads={[sent('u1', 'https://s3/u1-thumb')]} chatId="ch1:5" cid="c" align="start" />);

        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });

    it('opens the original and re-reads when the open original fails', () => {
        const uploads = [sent('u1', 'https://s3/u1-thumb')];
        render(<MessageImages uploads={uploads} chatId="ch1:5" cid="c" align="start" />);

        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:1' }));
        const viewerImage = screen.getByRole('dialog').querySelector('img[data-current]') as HTMLImageElement;
        expect(viewerImage).toHaveAttribute('src', 'https://s3/u1');

        fireEvent.error(viewerImage);
        expect(refresh).toHaveBeenCalledWith({ cid: 'c', chatId: 'ch1:5', src: 'https://s3/u1' });
    });

    describe("stepping through a message's images", () => {
        const many = (count: number) =>
            Array.from({ length: count }, (_, i) => sent(`u${i}`, `https://s3/u${i}-thumb`));
        const viewerSrc = () =>
            (screen.getByRole('dialog').querySelector('img[data-current]') as HTMLImageElement).getAttribute('src');

        it('opens at the tapped image and steps to the next one', () => {
            render(<MessageImages uploads={many(3)} chatId="ch1:5" cid="c" align="start" />);

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:2' }));
            expect(viewerSrc()).toBe('https://s3/u1');
            expect(screen.getByText('2 / 3')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));
            expect(viewerSrc()).toBe('https://s3/u2');
        });

        it('reaches the images hidden behind the "+n" tile', () => {
            render(<MessageImages uploads={many(6)} chatId="ch1:5" cid="c" align="start" />);

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:4' }));
            expect(screen.getByText('4 / 6')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));

            expect(viewerSrc()).toBe('https://s3/u5');
        });

        it('skips a broken image instead of showing a blank page', () => {
            const uploads = [
                sent('u0', 'https://s3/t0'),
                { id: 'u1', status: 'failed' } as Uploads[number],
                sent('u2', 'https://s3/t2'),
            ];
            render(<MessageImages uploads={uploads} chatId="ch1:5" cid="c" align="start" />);

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:1' }));
            expect(screen.getByText('1 / 2')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));

            expect(viewerSrc()).toBe('https://s3/u2');
        });
    });
    describe('through the image cache', () => {
        const many = (count: number) =>
            Array.from({ length: count }, (_, i) => sent(`u${i}`, `https://s3/u${i}-thumb`));
        const viewer = () => screen.getByRole('dialog');

        it('draws a kept copy instead of the signed address', () => {
            cachedKeys.set('c/u1/thumb', 'blob:kept-u1');
            const { container } = render(
                <MessageImages uploads={[sent('u1', 'https://s3/u1-thumb')]} chatId="ch1:5" cid="c" align="start" />
            );

            expect(container.querySelector('img')).toHaveAttribute('src', 'blob:kept-u1');
        });

        it('draws nothing while the copy is looked up', () => {
            cachedKeys.set('c/u1/thumb', 'pending');
            const { container } = render(
                <MessageImages uploads={[sent('u1', 'https://s3/u1-thumb')]} chatId="ch1:5" cid="c" align="start" />
            );

            expect(container.querySelector('img')).toBeNull();
        });

        it('drops a kept copy that fails, without re-reading the message', () => {
            cachedKeys.set('c/u1/thumb', 'blob:bad');
            const { container } = render(
                <MessageImages uploads={[sent('u1', 'https://s3/u1-thumb')]} chatId="ch1:5" cid="c" align="start" />
            );

            fireEvent.error(container.querySelector('img') as HTMLImageElement);

            expect(rejected).toEqual(['c/u1/thumb']);
            expect(refresh).not.toHaveBeenCalled();
        });

        it('keys each image by its cloud and upload, and asks only for the tiles that are drawn', () => {
            render(<MessageImages uploads={many(6)} chatId="ch1:5" cid="cloud-b" align="start" />);

            const [thumbs, originals] = requested.slice(-2);
            expect(thumbs.map(request => request?.key)).toEqual([
                'cloud-b/u0/thumb',
                'cloud-b/u1/thumb',
                'cloud-b/u2/thumb',
                'cloud-b/u3/thumb',
                undefined,
                undefined,
            ]);
            expect(originals.every(request => request === undefined)).toBe(true);
        });

        it('asks for the open original and its neighbours, with their tiles as placeholders', () => {
            cachedKeys.set('c/u4/org', 'blob:o4');
            cachedKeys.set('c/u5/thumb', 'blob:t5');
            render(<MessageImages uploads={many(6)} chatId="ch1:5" cid="c" align="start" />);

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:4' }));
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));

            const [thumbs, originals] = requested.slice(-2);
            expect(originals.map(request => request?.key)).toEqual([
                undefined,
                undefined,
                undefined,
                'c/u3/org',
                'c/u4/org',
                'c/u5/org',
            ]);
            expect(thumbs[5]?.key).toBe('c/u5/thumb');
            expect(viewer().querySelector('img[data-current]')).toHaveAttribute('src', 'blob:o4');
            expect(viewer().querySelector('img[data-placeholder][src="blob:t5"]')).toBeInTheDocument();
        });

        it('leads with the open original, ahead of its neighbours', () => {
            render(<MessageImages uploads={many(6)} chatId="ch1:5" cid="c" align="start" />);
            expect(leads.at(-1)).toBeUndefined();

            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.tile:4' }));
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.viewerNext' }));

            const originals = requested.at(-1) ?? [];
            expect(originals[leads.at(-1) as number]?.key).toBe('c/u4/org');
            expect(leads.at(-2)).toBeUndefined();
        });

        it('never asks the cache for a local preview', () => {
            const uploads = [{ localStatus: 'sending', localThumbUrl: 'blob:local' }] as Uploads;
            const { container } = render(<MessageImages uploads={uploads} chatId="tmp-1" cid="c" align="end" />);

            expect(requested.at(-2)).toEqual([undefined]);
            expect(container.querySelector('img')).toHaveAttribute('src', 'blob:local');
        });
    });
});

describe('MessageImages — videos and documents', () => {
    const video = (id: string, poster?: string) =>
        ({
            id,
            status: 'stored',
            stereo: 'video',
            orgUrl: `https://s3/${id}`,
            ...(poster ? { thumbUrl: poster } : {}),
        }) as Uploads[number];
    const pdf = (id: string, name?: string) =>
        ({
            id,
            status: 'stored',
            stereo: 'file',
            contentSize: 2048,
            orgUrl: `https://s3/${id}`,
            ...(name ? { name } : {}),
        }) as Uploads[number];

    it('draws photos and videos as tiles in sent order and documents as cards below them', () => {
        const uploads = [
            sent('p1', 'https://s3/p1-t'),
            pdf('d1', 'quote.pdf'),
            sent('p2', 'https://s3/p2-t'),
            video('v1'),
        ];
        const { container } = render(<MessageImages uploads={uploads} chatId="c:1" cid="c" align="start" />);

        expect(
            screen
                .getAllByRole('button', { name: /chat\.attach\.tile(Video)?:/ })
                .map(b => b.getAttribute('aria-label'))
        ).toEqual(['chat.attach.tile:1', 'chat.attach.tile:2', 'chat.attach.tileVideo:3']);
        expect(container.querySelector('video')).toBeNull();
        expect(container.querySelector('[data-video-panel]')).not.toBeNull();
        expect(screen.getByText('quote')).toBeInTheDocument();
    });

    it('asks for the first frame of a sent video without a poster, on screen, keyed by its upload', () => {
        render(
            <MessageImages
                uploads={[sent('p1', 'https://s3/p1-t'), video('v1'), video('v2', 'https://s3/v2-poster')]}
                chatId="c:1"
                cid="cloud-a"
                align="start"
            />
        );

        const last = frameCalls[frameCalls.length - 1];
        expect(last.visible).toBe(true);
        expect(last.requests).toEqual([undefined, { key: 'cloud-a/v1/frame', url: 'https://s3/v1' }, undefined]);
    });

    it('asks for no frame behind the "+n" tile', () => {
        const uploads = ['a', 'b', 'c', 'd', 'e'].map(id => video(id));
        render(<MessageImages uploads={uploads} chatId="c:1" cid="c" align="start" />);

        const last = frameCalls[frameCalls.length - 1];
        expect(last.requests.map(request => request?.key)).toEqual([
            'c/a/frame',
            'c/b/frame',
            'c/c/frame',
            'c/d/frame',
            undefined,
        ]);
    });

    it('draws a made frame in the tile, under the play mark', () => {
        frameAnswers.set('c/v1/frame', { status: 'image', src: 'blob:frame' });
        const { container } = render(<MessageImages uploads={[video('v1')]} chatId="c:1" cid="c" align="start" />);

        expect(container.querySelector('img')).toHaveAttribute('src', 'blob:frame');
        expect(container.querySelector('[data-play-mark]')).not.toBeNull();
    });

    it('lets the tile draw the frame from the video itself where no image could be made', () => {
        frameAnswers.set('c/v1/frame', { status: 'element', url: 'https://s3/v1' });
        const { container } = render(<MessageImages uploads={[video('v1')]} chatId="c:1" cid="c" align="start" />);

        expect(container.querySelector('video')).toHaveAttribute('src', 'https://s3/v1#t=0.5');
    });

    it('downloads a document under its own name from the card’s button in a browser', async () => {
        mockDownload.mockResolvedValue('saved');
        render(<MessageImages uploads={[pdf('d1', 'quote.pdf')]} chatId="c:1" cid="c" align="start" />);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.fileCard.download' }));
        });

        expect(mockDownload).toHaveBeenCalledWith(
            'https://s3/d1',
            'quote.pdf',
            expect.objectContaining({ signal: expect.any(AbortSignal) })
        );
        expect(toast).not.toHaveBeenCalled();
    });

    it('reads the message again when the document’s address has expired, and says it failed', async () => {
        mockDownload.mockResolvedValue('expired');
        render(<MessageImages uploads={[pdf('d1', 'quote.pdf')]} chatId="c:1" cid="c" align="start" />);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'chat.attach.fileCard.download' }));
        });

        expect(refresh).toHaveBeenCalledWith({ cid: 'c', chatId: 'c:1', src: 'https://s3/d1', kind: 'file' });
        expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'chat.attach.fileCard.downloadFailed' }));
    });

    it('names an unnamed document with the generic label', () => {
        render(<MessageImages uploads={[pdf('d1')]} chatId="c:1" cid="c" align="start" />);

        expect(screen.getAllByText('chat.attach.fileCard.fallbackName').length).toBeGreaterThan(0);
    });

    const voice = (id: string) =>
        ({
            id,
            status: 'stored',
            stereo: 'audio',
            name: 'voice-20261102-101500.m4a',
            contentType: 'audio/mp4',
            contentSize: 64_000,
            orgUrl: `https://s3/${id}`,
        }) as Uploads[number];

    const audioContext = {
        channelId: 'ch',
        chatNo: 7,
        senderName: 'Sunny',
        mine: false,
    };

    beforeEach(() => {
        jest.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
        resetRoomAudioStore();
        useRoomAudioStore.getState().attach({
            src: '',
            currentTime: 0,
            playbackRate: 1,
            defaultPlaybackRate: 1,
            play: jest.fn(() => Promise.resolve()),
            pause: jest.fn(),
        } as unknown as HTMLMediaElement);
    });

    it('draws a sent audio upload as an audio bubble in place among the documents, played by the room player', () => {
        render(
            <MessageImages
                uploads={[pdf('d1', 'quote.pdf'), voice('a1')]}
                chatId="ch:7"
                cid="c"
                align="start"
                audio={audioContext}
            />
        );

        expect(screen.getByText('quote')).toBeInTheDocument();
        expect(document.querySelector('audio')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.audio.play' }));
        expect(useRoomAudioStore.getState().current).toMatchObject({
            key: 'c/a1',
            channelId: 'ch',
            chatNo: 7,
            idx: 1,
            url: 'https://s3/a1',
            senderName: 'Sunny',
        });
    });

    it('opens the audio detail from the bubble body', () => {
        render(<MessageImages uploads={[voice('a1')]} chatId="ch:7" cid="c" align="start" audio={audioContext} />);
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.audio.open' }));
        expect(mockNavigate).toHaveBeenCalledWith('/channels/ch/audio/7/0');
    });

    it("draws an audio slot still on its way as the bubble's upload, whose cancel deletes the unsent row", () => {
        const onDelete = jest.fn();
        const pending = {
            localStatus: 'sending',
            localThumbUrl: '',
            localName: 'voice-20261102-101500.m4a',
            localContentType: 'audio/mp4',
            localSize: 64_000,
        } as unknown as Uploads[number];
        render(
            <MessageImages
                uploads={[pending]}
                chatId="c:1"
                cid="c"
                align="end"
                audio={{ ...audioContext, mine: true, onDelete }}
            />
        );

        expect(screen.queryByRole('button', { name: 'chat.attach.audio.play' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.audio.cancelSend' }));
        expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it('offers retry and delete under a failed audio message of mine', () => {
        const onRetry = jest.fn();
        const onDelete = jest.fn();
        const failed = {
            localStatus: 'failed',
            localThumbUrl: '',
            localName: 'take.m4a',
            localContentType: 'audio/mp4',
            localSize: 64_000,
        } as unknown as Uploads[number];
        render(
            <MessageImages
                uploads={[failed]}
                chatId="c:1"
                cid="c"
                align="end"
                audio={{ ...audioContext, mine: true, failed: true, onRetry, onDelete }}
            />
        );

        expect(screen.getByText('chat.attach.audio.failed')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.audio.retry' }));
        fireEvent.click(screen.getByRole('button', { name: 'chat.attach.audio.delete' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(onDelete).toHaveBeenCalledTimes(1);
    });

    it('draws an audio file this system cannot play with a download instead of play', () => {
        jest.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
        resetAudioTypeProbe();
        render(<MessageImages uploads={[voice('a1')]} chatId="ch:7" cid="c" align="start" audio={audioContext} />);
        expect(screen.queryByRole('button', { name: 'chat.attach.audio.play' })).toBeNull();
        expect(screen.getByRole('button', { name: 'chat.attach.fileCard.download' })).toBeInTheDocument();
        resetAudioTypeProbe();
    });

    it('leaves out slots hidden on this device and keeps the rest in place', () => {
        render(
            <MessageImages
                uploads={[pdf('d1', 'quote.pdf'), voice('a1'), pdf('d2', 'notes.pdf')]}
                chatId="ch:7"
                cid="c"
                align="start"
                audio={audioContext}
                hiddenSlots={new Set([0, 1])}
            />
        );
        expect(screen.queryByText('quote')).toBeNull();
        expect(screen.queryByRole('button', { name: 'chat.attach.audio.play' })).toBeNull();
        expect(screen.getByText('notes')).toBeInTheDocument();
    });
});

describe('MessageImages — between the send and the server image', () => {
    const slots = (over: object[]) => over as DomainChat['upload$$'];
    const draw = (uploads: DomainChat['upload$$']) => (
        <MessageImages uploads={uploads} chatId="c1" pendingId="row-1" cid="cloud-a" align="end" />
    );

    beforeEach(() => {
        cachedKeys.clear();
        mockSentPreviews.clear();
    });

    it('keeps the photo on screen, still sending, until the sent slot has an address', () => {
        mockSentPreviews.set('row-1', ['blob:sent']);
        const { container } = render(draw(slots([{ id: 'u1', status: 'stored', stereo: 'image' }])));

        expect(container.querySelector('img[src="blob:sent"]')).not.toBeNull();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    });

    it('keeps the photo under the server image while that one loads', () => {
        mockSentPreviews.set('row-1', ['blob:sent']);
        const { container } = render(
            draw(
                slots([{ id: 'u1', status: 'stored', stereo: 'image', orgUrl: 'https://s/o', thumbUrl: 'https://s/t' }])
            )
        );

        expect(Array.from(container.querySelectorAll('img')).map(img => img.getAttribute('src'))).toEqual([
            'blob:sent',
            'https://s/t',
        ]);
        expect(screen.queryByRole('progressbar')).toBeNull();
    });

    it('never calls a file that was sent unopenable while its address is on the way', () => {
        const file = slots([{ id: 'u1', status: 'stored', stereo: 'file', name: 'a.pdf' }]);
        mockSentPreviews.set('row-1', ['']);
        const { rerender } = render(draw(file));
        expect(screen.queryByText('chat.attach.fileCard.broken')).toBeNull();

        mockSentPreviews.clear();
        rerender(<MessageImages uploads={file} chatId="c1" pendingId="row-2" cid="cloud-a" align="end" />);
        expect(screen.getByText('chat.attach.fileCard.broken')).toBeInTheDocument();
    });

    it('says at once that the server refused a slot', () => {
        mockSentPreviews.set('row-1', ['']);
        render(draw(slots([{ id: 'u1', status: 'failed', stereo: 'file', name: 'a.pdf' }])));

        expect(screen.getByText('chat.attach.fileCard.broken')).toBeInTheDocument();
    });

    it('shows a partly sent message at its own progress, and a slot left without an address as broken', () => {
        mockSentPreviews.set('row-1', []);
        mockSendProgress.set('c1', [1, 0.5]);
        const pending = { localStatus: 'sending', localThumbUrl: 'blob:p' };
        const { rerender } = render(draw(slots([pending, pending])));
        expect(screen.getAllByRole('progressbar').map(bar => bar.getAttribute('aria-valuenow'))).toEqual(['100', '50']);

        mockSendProgress.clear();
        rerender(
            draw(
                slots([
                    { id: 'u1', status: 'stored', stereo: 'image', orgUrl: 'https://s/o' },
                    { id: 'u2', status: 'stored', stereo: 'file', name: 'a.pdf' },
                ])
            )
        );
        expect(screen.getByText('chat.attach.fileCard.broken')).toBeInTheDocument();
    });
});
