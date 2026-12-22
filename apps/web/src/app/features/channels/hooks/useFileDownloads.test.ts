import { act, renderHook } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { ChatFileSlot } from '@chatic/runtime-react';

import type { DownloadProgress, DownloadResult } from '../../../runtime/transfer';
import { fetchForResend, ResendFetchError, resetFileDownloads, useFileDownloads } from './useFileDownloads';

const toast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast: (arg: unknown) => toast(arg) }));
const mockTranslate = jest.fn((key: string, _vars?: Record<string, unknown>) => key);
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, vars?: Record<string, unknown>) => mockTranslate(key, vars) }),
}));

let native = true;
const request = jest.fn();
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn() },
}));
jest.mock('@chatic/bridge-client', () => ({
    webClient: { request: (message: unknown, options: unknown) => request(message, options) },
}));

const shareFile = jest.fn();
const openSettings = jest.fn();
jest.mock('../../../bridge/appBridge', () => ({
    appBridge: {
        shareFile: (uri: string, title?: string) => shareFile(uri, title),
    },
}));

interface Started {
    url: string;
    onProgress?: (progress: DownloadProgress) => void;
    finish: (result: DownloadResult) => void;
}
const started: Started[] = [];
const cancel = jest.fn();
const acknowledge = jest.fn(async (_ids: string[]) => undefined);
let autoResult: DownloadResult | null;
jest.mock('../../../bridge/shellDownload', () => ({
    getShellDownloads: () => ({
        start: (input: { url: string; onProgress?: (progress: DownloadProgress) => void }) => {
            let finish: (result: DownloadResult) => void = () => undefined;
            const result = new Promise<DownloadResult>(resolve => (finish = resolve));
            started.push({ url: input.url, onProgress: input.onProgress, finish });
            if (autoResult) finish(autoResult);
            return { transferId: `d-${started.length}`, result, cancel: () => cancel(finish) };
        },
        acknowledge: (ids: string[]) => acknowledge(ids),
    }),
}));

const getChat = jest.fn();
const mockAppTransfers = {
    openFile: async (uri: string) => {
        await request({ type: 'OpenFile', data: { uri } }, undefined);
    },
    saveFile: async (uri: string, name: string) =>
        ((await request({ type: 'SaveFile', data: { uri, name } }, undefined)) as { data?: unknown } | undefined)?.data,
};
jest.mock('@chatic/runtime-react', () => {
    const testing = require('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        data: { getCloudRepositories: () => ({ chat: { getChat: (input: unknown) => getChat(input) } }) },
        appShell: { ...testing.browserAppShell(), systemSettings: { open: () => openSettings() } },
        get files() {
            const files = testing.browserFiles();
            return native ? { ...files, kind: 'shell', transfers: mockAppTransfers } : files;
        },
    });
});

const downloadInBrowser = jest.fn();
const fetchInBrowser = jest.fn();
jest.mock('../lib/fileDownload', () => ({
    downloadInBrowser: (...args: unknown[]) => downloadInBrowser(...args),
    fetchInBrowser: (...args: unknown[]) => fetchInBrowser(...args),
}));

const shellFile = { uri: 'file:///cache/transfer-download/d-1/report.pdf', size: 3, contentType: 'application/pdf' };
const doc: ChatFileSlot = {
    key: 'c/u-1',
    uploadId: 'u-1',
    name: 'report.pdf',
    url: 'https://bucket/old',
    state: 'ready',
};
const other: ChatFileSlot = { ...doc, key: 'c/u-2', uploadId: 'u-2', name: 'b.pdf' };

const failure = (code: string) => Object.assign(new Error(code), { code });
const answer = (handlers: Partial<Record<'OpenFile' | 'SaveFile', () => Promise<unknown>>>) =>
    request.mockImplementation((message: { type: 'OpenFile' | 'SaveFile' }) =>
        (handlers[message.type] ?? (async () => ({ data: {} })))()
    );
const sent = (type: string) =>
    request.mock.calls.filter(([message]) => (message as { type: string }).type === type).map(([message]) => message);

const render = () => renderHook(() => useFileDownloads({ cid: 'c', chatId: 'm' }));

beforeEach(() => {
    native = true;
    autoResult = { kind: 'file', file: shellFile };
    started.length = 0;
    toast.mockClear();
    cancel.mockReset();
    acknowledge.mockClear();
    request.mockReset();
    answer({ SaveFile: async () => ({ data: { saved: true, location: 'Download/DoU/report.pdf' } }) });
    shareFile.mockReset().mockResolvedValue({ data: { completed: true } });
    openSettings.mockClear();
    getChat.mockReset();
    downloadInBrowser.mockReset().mockResolvedValue('saved');
    fetchInBrowser.mockReset();
    resetFileDownloads();
});

describe('useFileDownloads in a browser', () => {
    beforeEach(() => {
        native = false;
    });

    it('fetches and saves the file from the button and from the card body', async () => {
        const { result } = render();

        await act(() => result.current.download(doc));
        await act(() => result.current.open(doc));

        expect(downloadInBrowser).toHaveBeenCalledTimes(2);
        expect(downloadInBrowser).toHaveBeenCalledWith('https://bucket/old', 'report.pdf', expect.anything());
        expect(request).not.toHaveBeenCalled();
        expect(result.current.stateOf(doc)).toBe('idle');
    });

    it('shows downloading meanwhile and cancels through the fetch signal', async () => {
        let signal: AbortSignal | undefined;
        downloadInBrowser.mockImplementation(
            (_url: string, _name: string, options: { signal: AbortSignal }) =>
                new Promise(resolve => {
                    signal = options.signal;
                    options.signal.addEventListener('abort', () => resolve('cancelled'));
                })
        );
        const { result } = render();

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.download(doc);
        });
        expect(result.current.stateOf(doc)).toBe('downloading');
        expect(result.current.progressOf(doc)).toBeNull();

        await act(async () => {
            result.current.cancel(doc);
            await running;
        });
        expect(signal?.aborted).toBe(true);
        expect(result.current.stateOf(doc)).toBe('idle');
        expect(toast).not.toHaveBeenCalled();
    });

    it('re-reads the message on an expired address and says the download failed', async () => {
        downloadInBrowser.mockResolvedValue('expired');
        const { result } = render();

        await act(() => result.current.download(doc));

        expect(getChat).toHaveBeenCalledWith({ id: 'm' });
        expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'chat.attach.fileCard.downloadFailed' }));
    });

    it('never shares', async () => {
        const { result } = render();
        await act(() => result.current.share(doc));
        expect(shareFile).not.toHaveBeenCalled();
        expect(started).toHaveLength(0);
    });
});

describe('useFileDownloads inside the app', () => {
    it('downloads with progress, saves under the upload name, and turns the card done', async () => {
        autoResult = null;
        const { result } = render();
        expect(result.current.stateOf(doc)).toBe('idle');

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.download(doc);
        });
        expect(result.current.stateOf(doc)).toBe('downloading');
        act(() => started[0].onProgress?.({ transferredBytes: 50, totalBytes: 100 }));
        expect(result.current.progressOf(doc)).toBe(0.5);

        await act(async () => {
            started[0].finish({ kind: 'file', file: shellFile });
            await running;
        });

        expect(sent('SaveFile')).toEqual([{ type: 'SaveFile', data: { uri: shellFile.uri, name: 'report.pdf' } }]);
        expect(acknowledge).toHaveBeenCalledWith(['d-1']);
        expect(result.current.stateOf(doc)).toBe('done');
        expect(result.current.progressOf(doc)).toBeNull();
        expect(result.current.stateOf(other)).toBe('idle');
    });

    it('says where it was saved, with an Open action that opens the same file without downloading again', async () => {
        const { result } = render();
        await act(() => result.current.download(doc));

        expect(toast).toHaveBeenCalledTimes(1);
        const shown = toast.mock.calls[0][0] as { title: string; description: string; action: ReactElement };
        expect(shown.title).toBe('chat.attach.fileCard.saved');
        expect(shown.description).toBe('Download/DoU/report.pdf');

        await act(async () => {
            (shown.action.props as { onClick: () => void }).onClick();
            await Promise.resolve();
        });

        expect(sent('OpenFile')).toEqual([{ type: 'OpenFile', data: { uri: shellFile.uri } }]);
        expect(started).toHaveLength(1);
    });

    it('stays quiet when the iOS export sheet is dismissed, and the card is still done', async () => {
        answer({ SaveFile: async () => ({ data: { saved: false } }) });
        const { result } = render();

        await act(() => result.current.download(doc));

        expect(toast).not.toHaveBeenCalled();
        expect(result.current.stateOf(doc)).toBe('done');
    });

    it('opens the card body, and opens a done card from the kept file', async () => {
        const { result } = render();

        await act(() => result.current.open(doc));
        await act(() => result.current.open(doc));

        expect(started).toHaveLength(1);
        expect(sent('OpenFile')).toHaveLength(2);
        expect(sent('OpenFile')[1]).toEqual({ type: 'OpenFile', data: { uri: shellFile.uri } });
        expect(result.current.stateOf(doc)).toBe('done');
    });

    it('offers the share sheet when nothing on the device opens the format', async () => {
        answer({ OpenFile: async () => Promise.reject(failure('NO_HANDLER')) });
        const { result } = render();

        await act(() => result.current.open(doc));

        expect(shareFile).toHaveBeenCalledWith(shellFile.uri, 'report.pdf');
        expect(toast).not.toHaveBeenCalled();
    });

    it('shares from the action sheet, reusing a kept file', async () => {
        const { result } = render();
        await act(() => result.current.open(doc));

        await act(() => result.current.share(doc));

        expect(started).toHaveLength(1);
        expect(shareFile).toHaveBeenCalledWith(shellFile.uri, 'report.pdf');
    });

    it('downloads again once when the OS cleared the kept file', async () => {
        const { result } = render();
        await act(() => result.current.open(doc));
        answer({ OpenFile: jest.fn().mockRejectedValueOnce(failure('SOURCE')).mockResolvedValue({ data: {} }) });

        await act(() => result.current.open(doc));

        expect(started).toHaveLength(2);
        expect(toast).not.toHaveBeenCalled();
        expect(result.current.stateOf(doc)).toBe('done');
    });

    it('reads the message again for a fresh address after a 403, and retries once', async () => {
        autoResult = null;
        getChat.mockResolvedValue({ upload$$: [{ id: 'u-1', status: 'stored', orgUrl: 'https://bucket/fresh' }] });
        const { result } = render();

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.download(doc);
        });
        await act(async () => {
            started[0].finish({ kind: 'responded', httpStatus: 403 });
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        expect(getChat).toHaveBeenCalledWith({ id: 'm' });
        expect(started[1]?.url).toBe('https://bucket/fresh');

        await act(async () => {
            started[1].finish({ kind: 'file', file: shellFile });
            await running;
        });
        expect(result.current.stateOf(doc)).toBe('done');
    });

    it('says saving needs storage access when Android refused it, with the settings', async () => {
        answer({ SaveFile: async () => Promise.reject(failure('PERMISSION_DENIED')) });
        const { result } = render();

        await act(() => result.current.download(doc));

        const shown = toast.mock.calls[0][0] as { title: string; variant: string; action: ReactElement };
        expect(shown.title).toBe('chat.attach.fileCard.storagePermission');
        expect(shown.variant).toBe('destructive');
        (shown.action.props as { onClick: () => void }).onClick();
        expect(openSettings).toHaveBeenCalled();
    });

    it('says the download failed when the shell brought no file', async () => {
        autoResult = { kind: 'failed', reason: 'network' };
        const { result } = render();

        await act(() => result.current.download(doc));

        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.fileCard.downloadFailed', variant: 'destructive' });
        expect(result.current.stateOf(doc)).toBe('idle');
        expect(request).not.toHaveBeenCalled();
    });

    it('asks for an app update when an old app refuses to save an audio file, and leaves every other card alone', async () => {
        const archive: ChatFileSlot = { ...doc, key: 'c/u-3', uploadId: 'u-3', name: 'memo.m4a' };
        answer({
            SaveFile: async () => {
                const saving = sent('SaveFile').at(-1) as { data: { name: string } };
                return saving.data.name.endsWith('.m4a')
                    ? Promise.reject(failure('INVALID'))
                    : { data: { saved: true, location: 'Download/DoU/report.pdf' } };
            },
        });
        const { result } = render();

        await act(() => result.current.download(archive));

        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.fileCard.saveNeedsUpdate' });
        expect(result.current.stateOf(archive)).toBe('done');
        expect(result.current.stateOf(other)).toBe('idle');

        await act(() => result.current.download(other));
        expect(result.current.stateOf(other)).toBe('done');
        expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'chat.attach.fileCard.saved' }));
    });

    it('still says the download failed when the shell refuses to save a document', async () => {
        answer({ SaveFile: async () => Promise.reject(failure('INVALID')) });
        const { result } = render();

        await act(() => result.current.download(doc));

        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.fileCard.downloadFailed', variant: 'destructive' });
        expect(result.current.stateOf(other)).toBe('idle');
    });

    it('cancels a download in flight and goes back to idle, silently', async () => {
        autoResult = null;
        cancel.mockImplementation((finish: (result: DownloadResult) => void) => finish({ kind: 'cancelled' }));
        const { result } = render();

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.download(doc);
        });
        await act(async () => {
            result.current.cancel(doc);
            await running;
        });

        expect(cancel).toHaveBeenCalled();
        expect(result.current.stateOf(doc)).toBe('idle');
        expect(request).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
    });

    it('ignores a second press while the first is still running', async () => {
        autoResult = null;
        const { result } = render();

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.download(doc);
        });
        await act(() => result.current.open(doc));
        expect(started).toHaveLength(1);

        await act(async () => {
            started[0].finish({ kind: 'file', file: shellFile });
            await running;
        });
        expect(sent('OpenFile')).toHaveLength(0);
    });
});

describe('useFileDownloads — several files at once', () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    const savedNames = () => sent('SaveFile').map(message => (message as { data: { name: string } }).data.name);

    beforeEach(() => {
        mockTranslate.mockClear();
    });

    it('saves each file in turn inside the app, and reports once with the count', async () => {
        const { result } = render();

        await act(() =>
            result.current.saveAll([
                { file: doc, chatId: 'm-1' },
                { file: other, chatId: 'm-2' },
            ])
        );

        expect(started.map(download => download.url)).toEqual(['https://bucket/old', 'https://bucket/old']);
        expect(savedNames()).toEqual(['report.pdf', 'b.pdf']);
        expect(toast).toHaveBeenCalledTimes(1);
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.files.savedMany' });
        expect(mockTranslate).toHaveBeenCalledWith('chat.attach.files.savedMany', { count: 2 });
    });

    it('signs an expired address again through each file’s own message', async () => {
        autoResult = null;
        getChat.mockImplementation(async ({ id }: { id: string }) => ({
            upload$$: [{ id: id === 'm-1' ? 'u-1' : 'u-2', status: 'stored', orgUrl: `https://bucket/fresh-${id}` }],
        }));
        const { result } = render();

        let running: Promise<void> = Promise.resolve();
        act(() => {
            running = result.current.saveAll([
                { file: doc, chatId: 'm-1' },
                { file: other, chatId: 'm-2' },
            ]);
        });
        await act(async () => {
            started[0].finish({ kind: 'responded', httpStatus: 403 });
            await tick();
        });
        expect(getChat).toHaveBeenLastCalledWith({ id: 'm-1' });
        expect(started[1]?.url).toBe('https://bucket/fresh-m-1');

        await act(async () => {
            started[1].finish({ kind: 'file', file: shellFile });
            await tick();
        });
        await act(async () => {
            started[2].finish({ kind: 'responded', httpStatus: 403 });
            await tick();
        });
        expect(getChat).toHaveBeenLastCalledWith({ id: 'm-2' });
        expect(started[3]?.url).toBe('https://bucket/fresh-m-2');

        await act(async () => {
            started[3].finish({ kind: 'file', file: shellFile });
            await running;
        });
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.files.savedMany' });
    });

    it('reports the files that failed with a retry that saves only those', async () => {
        answer({
            SaveFile: async () => {
                const saving = sent('SaveFile').at(-1) as { data: { name: string } };
                return saving.data.name === 'b.pdf'
                    ? Promise.reject(failure('INVALID'))
                    : { data: { saved: true, location: 'Download/DoU/report.pdf' } };
            },
        });
        const { result } = render();

        await act(() =>
            result.current.saveAll([
                { file: doc, chatId: 'm-1' },
                { file: other, chatId: 'm-2' },
            ])
        );

        expect(toast).toHaveBeenCalledTimes(1);
        const shown = toast.mock.calls[0][0] as { title: string; variant: string; action: ReactElement };
        expect(shown.title).toBe('chat.attach.files.saveFailedMany');
        expect(shown.variant).toBe('destructive');
        expect(mockTranslate).toHaveBeenCalledWith('chat.attach.files.saveFailedMany', { count: 1 });

        answer({ SaveFile: async () => ({ data: { saved: true, location: 'Download/DoU/b.pdf' } }) });
        await act(async () => {
            (shown.action.props as { onClick: () => void }).onClick();
            await tick();
        });

        expect(savedNames()).toEqual(['report.pdf', 'b.pdf', 'b.pdf']);
        expect(toast).toHaveBeenLastCalledWith({ title: 'chat.attach.files.savedMany' });
        expect(mockTranslate).toHaveBeenLastCalledWith('chat.attach.files.savedMany', { count: 1 });
    });

    it('downloads each file in a browser', async () => {
        native = false;
        const { result } = render();

        await act(() =>
            result.current.saveAll([
                { file: doc, chatId: 'm-1' },
                { file: other, chatId: 'm-2' },
            ])
        );

        expect(downloadInBrowser.mock.calls.map(([url, name]) => [url, name])).toEqual([
            ['https://bucket/old', 'report.pdf'],
            ['https://bucket/old', 'b.pdf'],
        ]);
        expect(request).not.toHaveBeenCalled();
    });
});

describe('useFileDownloads — a file from another message', () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    const expireOnce = async (run: () => Promise<unknown>) => {
        autoResult = null;
        getChat.mockResolvedValue({ upload$$: [{ id: 'u-1', status: 'stored', orgUrl: 'https://bucket/fresh' }] });
        let running: Promise<unknown> = Promise.resolve();
        act(() => {
            running = run();
        });
        await act(async () => {
            started[0].finish({ kind: 'responded', httpStatus: 403 });
            await tick();
        });
        await act(async () => {
            started[1]?.finish({ kind: 'file', file: shellFile });
            await running;
        });
    };

    it.each([
        ['download', 'SaveFile'],
        ['open', 'OpenFile'],
    ] as const)('re-signs through the given message on %s, not the hook’s', async (use, shellRequest) => {
        const { result } = render();

        await expireOnce(() => result.current[use](doc, 'm-9'));

        expect(getChat).toHaveBeenCalledWith({ id: 'm-9' });
        expect(getChat).not.toHaveBeenCalledWith({ id: 'm' });
        expect(started[1]?.url).toBe('https://bucket/fresh');
        expect(sent(shellRequest)).toHaveLength(1);
    });

    it('re-signs through the given message on share, not the hook’s', async () => {
        const { result } = render();

        await expireOnce(() => result.current.share(doc, 'm-9'));

        expect(getChat).toHaveBeenCalledWith({ id: 'm-9' });
        expect(getChat).not.toHaveBeenCalledWith({ id: 'm' });
        expect(shareFile).toHaveBeenCalledWith(shellFile.uri, 'report.pdf');
    });

    it('re-reads the given message for an expired address in a browser', async () => {
        native = false;
        downloadInBrowser.mockResolvedValue('expired');
        const { result } = render();

        await act(() => result.current.download(doc, 'm-9'));

        expect(getChat).toHaveBeenCalledWith({ id: 'm-9' });
        expect(getChat).not.toHaveBeenCalledWith({ id: 'm' });
    });
});

describe('useFileDownloads — a browser save the iOS share sheet refused', () => {
    it('says to press again, and the next press saves the bytes it already has', async () => {
        native = false;
        const held = new Blob(['%PDF']);
        downloadInBrowser.mockImplementationOnce(
            async (_url: string, _name: string, options: { onHeld: (blob: Blob) => void }) => {
                options.onHeld(held);
                return 'needs-gesture';
            }
        );
        const { result } = render();

        await act(() => result.current.download(doc));
        expect(toast).toHaveBeenCalledWith({ title: 'chat.attach.browserShare.again' });

        await act(() => result.current.download(doc));
        expect(downloadInBrowser).toHaveBeenLastCalledWith(
            'https://bucket/old',
            'report.pdf',
            expect.objectContaining({ held })
        );
    });
});

describe('useFileDownloads — the document viewer', () => {
    const onPreview = jest.fn();
    const withViewer = () => renderHook(() => useFileDownloads({ cid: 'c', chatId: 'm', onPreview }));

    beforeEach(() => onPreview.mockReset());

    it('opens a sent PDF in the viewer in a browser, and the button still downloads', async () => {
        native = false;
        const { result } = withViewer();

        await act(() => result.current.open(doc));
        expect(onPreview).toHaveBeenCalledWith(doc, 'm');
        expect(downloadInBrowser).not.toHaveBeenCalled();

        await act(() => result.current.download(doc));
        expect(downloadInBrowser).toHaveBeenCalledTimes(1);
    });

    it('passes the file’s own message from a list that mixes messages', async () => {
        native = false;
        const { result } = withViewer();

        await act(() => result.current.open(doc, 'other'));

        expect(onPreview).toHaveBeenCalledWith(doc, 'other');
    });

    it('knows a PDF by its type when its name has no extension', async () => {
        native = false;
        const { result } = withViewer();

        await act(() => result.current.open({ ...doc, name: 'scan', contentType: 'application/pdf' }));

        expect(onPreview).toHaveBeenCalled();
    });

    it('downloads anything else, a PDF still on its way, and a PDF where no viewer is drawn', async () => {
        native = false;
        const { result } = withViewer();

        await act(() => result.current.open({ ...doc, name: 'notes.docx' }));
        await act(() => result.current.open({ ...doc, state: 'sending' }));
        expect(onPreview).not.toHaveBeenCalled();
        expect(downloadInBrowser).toHaveBeenCalledTimes(2);

        const { result: plain } = render();
        await act(() => plain.current.open(doc));
        expect(downloadInBrowser).toHaveBeenCalledTimes(3);
    });

    it('leaves the app opening a PDF with the OS', async () => {
        const { result } = withViewer();

        await act(() => result.current.open(doc));

        expect(onPreview).not.toHaveBeenCalled();
        expect(sent('OpenFile')).toHaveLength(1);
    });
});

describe('fetchForResend', () => {
    const blob = new Blob(['pdf'], { type: 'application/pdf' });

    it('fetches through the page inside the app too, never the shell download', async () => {
        fetchInBrowser.mockResolvedValue({ kind: 'blob', blob });

        const file = await fetchForResend('c', 'm', { ...doc, contentType: 'application/pdf' });

        expect(file).toBeInstanceOf(File);
        expect(file.name).toBe('report.pdf');
        expect(file.type).toBe('application/pdf');
        expect(fetchInBrowser).toHaveBeenCalledWith('https://bucket/old', expect.anything());
        expect(started).toHaveLength(0);
    });

    it('signs an expired address again through the message once, then gives up', async () => {
        fetchInBrowser.mockResolvedValueOnce({ kind: 'expired' }).mockResolvedValueOnce({ kind: 'blob', blob });
        getChat.mockResolvedValue({ upload$$: [{ id: 'u-1', orgUrl: 'https://bucket/new' }] });

        await fetchForResend('c', 'm', doc);

        expect(getChat).toHaveBeenCalledWith({ id: 'm' });
        expect(fetchInBrowser).toHaveBeenLastCalledWith('https://bucket/new', expect.anything());

        fetchInBrowser.mockReset().mockResolvedValue({ kind: 'expired' });
        await expect(fetchForResend('c', 'm', doc)).rejects.toBeInstanceOf(ResendFetchError);
        expect(fetchInBrowser).toHaveBeenCalledTimes(2);
    });

    it('refuses a slot with no address and a cancelled fetch', async () => {
        await expect(fetchForResend('c', 'm', { ...doc, url: undefined })).rejects.toMatchObject({ reason: 'no-url' });
        const controller = new AbortController();
        controller.abort();
        await expect(fetchForResend('c', 'm', doc, { signal: controller.signal })).rejects.toMatchObject({
            reason: 'cancelled',
        });
        expect(fetchInBrowser).not.toHaveBeenCalled();
    });
});
