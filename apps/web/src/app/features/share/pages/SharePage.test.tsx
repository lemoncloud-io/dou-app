import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { fetchShareIntake } from '../../../bridge/shareIntake';
import { useShareSheetRequest } from '../../../stores/useShareSheetRequest';
import { ShareSheetHost } from '../components/ShareSheetHost';
import { searchOfPath } from '../../../bridge/navigation/sharePath';
import { ShareRoutes } from '../routes';

jest.mock('../../../bridge/shareIntake', () => ({
    fetchShareIntake: jest.fn(),
    releaseShareIntake: jest.fn().mockResolvedValue(undefined),
}));
const mockToast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
    toast: (...args: unknown[]) => mockToast(...args),
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
        i18n: { language: 'ko' },
    }),
}));

const mockSend = jest.fn();
jest.mock('../hooks/useShareSend', () => ({
    useShareSend: () => ({ register: jest.fn(), send: mockSend, isSending: false }),
}));
jest.mock('../hooks/useCurrentScopeName', () => ({ useCurrentScopeName: () => 'Acme · Lobby' }));
jest.mock('../components/ShareScopeSheet', () => ({
    ShareScopeSheet: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="scope" /> : null),
}));
const mockHaptic = jest.fn();
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));
let mockDestinations: Array<Record<string, unknown>>;
jest.mock('../hooks/useShareDestinations', () => ({
    ...jest.requireActual('../hooks/useShareDestinations'),
    useShareDestinations: () => ({ destinations: mockDestinations, isLoading: false }),
}));
jest.mock('../components/DestinationSender', () => ({ DestinationSender: () => null }));

const id = '3f2b8c1e-9a4d-4c7b-8e21-5d6f7a8b9c0d';
const dir = `file:///cache/attach-pick/${id}`;

const renderAt = (path: string, behind = '/') => {
    useShareSheetRequest.setState({ search: searchOfPath(path) });
    return render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <MemoryRouter initialEntries={[behind]}>
                <Routes>
                    <Route path="/" element={<p>home</p>} />
                    <Route path="/room" element={<p>room</p>} />
                    <Route path="/share/*" element={<ShareRoutes />} />
                </Routes>
                <ShareSheetHost />
            </MemoryRouter>
        </QueryClientProvider>
    );
};

const sheetClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

beforeEach(() => {
    jest.clearAllMocks();
    mockDestinations = [
        { id: 'self', cid: 'cloud-a', kind: 'self', title: 'Notes' },
        { id: 'dm-1', cid: 'cloud-a', kind: 'dm', title: 'Alice' },
        { id: 'ch-1', cid: 'cloud-a', kind: 'group', title: 'General' },
        { id: 'ch-2', cid: 'cloud-a', kind: 'group', title: 'Design' },
        { id: 'ch-3', cid: 'cloud-a', kind: 'group', title: 'Random' },
        { id: 'ch-4', cid: 'cloud-a', kind: 'group', title: 'Support' },
    ];
});

const pdf = (name: string) => ({ uri: `${dir}/${name}`, name, type: 'application/pdf', size: 1, kind: 'file' });

const pick = (...titles: string[]) => {
    for (const title of titles) fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(title) }));
};

const sendButton = () => screen.getByRole('button', { name: /^share\.send/ });

describe('SharePage — what was shared', () => {
    it('lists the shared items and the shared text', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({
            items: [
                { uri: `${dir}/IMG_1.jpg`, name: 'IMG_1.jpg', type: 'image/jpeg', size: 2048, kind: 'file' },
                { uri: `${dir}/report.pdf`, name: 'report.pdf', type: 'application/pdf', size: 4096, kind: 'file' },
            ],
            refused: [],
            text: 'https://example.com/a',
        });

        renderAt(`/share?id=${id}`);

        expect(await screen.findByText('IMG_1.jpg')).toBeTruthy();
        expect(screen.getByText('report.pdf')).toBeTruthy();
        expect(screen.getByText('https://example.com/a')).toBeTruthy();
        expect(fetchShareIntake).toHaveBeenCalledWith(id);
    });

    it('drops an item the person removes, and leaves the rest', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({
            items: [
                { uri: `${dir}/a.pdf`, name: 'a.pdf', type: 'application/pdf', size: 1, kind: 'file' },
                { uri: `${dir}/b.pdf`, name: 'b.pdf', type: 'application/pdf', size: 1, kind: 'file' },
            ],
            refused: [],
        });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('button', { name: /chat\.attach\.removeFile.*a\.pdf/ }));

        expect(screen.queryByText('a.pdf')).toBeNull();
        expect(screen.getByText('b.pdf')).toBeTruthy();
    });

    it('names what the app would not copy', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({
            items: [{ uri: `${dir}/a.pdf`, name: 'a.pdf', type: 'application/pdf', size: 1, kind: 'file' }],
            refused: [{ name: 'setup.exe', kind: 'file', reason: 'unsupported' }],
        });

        renderAt(`/share?id=${id}`);

        expect(await screen.findByText(/share\.notSent.*setup\.exe/)).toBeTruthy();
    });

    it('shows a preparing state while the app is still copying', async () => {
        (fetchShareIntake as jest.Mock).mockReturnValue(new Promise(() => undefined));

        renderAt(`/share?id=${id}`);

        expect(await screen.findByText('share.preparing')).toBeTruthy();
    });
});

describe('SharePage — leaving', () => {
    it('cancel goes home', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({
            items: [{ uri: `${dir}/a.pdf`, name: 'a.pdf', type: 'application/pdf', size: 1, kind: 'file' }],
            refused: [],
        });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('button', { name: 'share.close' }));

        await sheetClosed();
        expect(screen.getByText('home')).toBeTruthy();
        await waitFor(() => expect(useShareSheetRequest.getState().search).toBeNull());
    });

    it('starts a fresh page when another share arrives while one is open', async () => {
        const otherId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
        (fetchShareIntake as jest.Mock).mockImplementation(async (shareId: string) => ({
            items: [
                {
                    uri: `${dir}/${shareId}.pdf`,
                    name: `${shareId}.pdf`,
                    type: 'application/pdf',
                    size: 1,
                    kind: 'file',
                },
            ],
            refused: [],
        }));
        renderAt(`/share?id=${id}`);
        await screen.findByText(`${id}.pdf`);
        fireEvent.change(screen.getByRole('textbox', { name: 'share.messagePlaceholder' }), {
            target: { value: 'for the first share' },
        });

        act(() => useShareSheetRequest.getState().open(`?id=${otherId}`));

        await screen.findByText(`${otherId}.pdf`);
        expect((screen.getByRole('textbox', { name: 'share.messagePlaceholder' }) as HTMLTextAreaElement).value).toBe(
            ''
        );
    });

    it('goes home with a notice when there is nothing to share', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue(null);

        renderAt(`/share?id=${id}`);

        await sheetClosed();
        expect(screen.getByText('home')).toBeTruthy();
        expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'share.nothingToShare' }));
    });

    it('goes home without asking the app when the URL carries no id', async () => {
        renderAt('/share');

        await sheetClosed();
        expect(screen.getByText('home')).toBeTruthy();
        expect(fetchShareIntake).not.toHaveBeenCalled();
    });

    it('offers a retry when loading failed, and asks again', async () => {
        (fetchShareIntake as jest.Mock)
            .mockRejectedValueOnce(Object.assign(new Error('slow'), { code: 'TIMEOUT' }))
            .mockResolvedValueOnce({
                items: [{ uri: `${dir}/a.pdf`, name: 'a.pdf', type: 'application/pdf', size: 1, kind: 'file' }],
                refused: [],
            });
        renderAt(`/share?id=${id}`);

        fireEvent.click(await screen.findByRole('button', { name: 'share.retry' }));

        await waitFor(() => expect(screen.getByText('a.pdf')).toBeTruthy());
    });
});

describe('SharePage — sending', () => {
    it('sends the files, with the message and the shared text as the caption, to the rooms picked', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({
            items: [pdf('a.pdf')],
            refused: [],
            text: 'https://example.com/a',
        });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        pick('Alice', 'General');
        fireEvent.change(screen.getByRole('textbox', { name: 'share.messagePlaceholder' }), {
            target: { value: ' look ' },
        });
        fireEvent.click(sendButton());

        expect(mockSend).toHaveBeenCalledWith({
            destinations: [mockDestinations[1], mockDestinations[2]],
            files: [pdf('a.pdf')],
            content: 'look\nhttps://example.com/a',
        });
    });

    it('cannot send before a room is picked', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        expect(sendButton()).toHaveProperty('disabled', true);
    });

    it('sends the first ten files and names the rest, and what the server refuses, as not sent', async () => {
        const many = Array.from({ length: 12 }, (_, index) => pdf(`f${index + 1}.pdf`));
        const exe = {
            uri: `${dir}/setup.exe`,
            name: 'setup.exe',
            type: 'application/x-msdownload',
            size: 1,
            kind: 'file',
        };
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [...many, exe], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('f1.pdf');

        expect(screen.getByText(/share\.notSent/).textContent).toMatch(
            /f11\.pdf, f12\.pdf, setup\.exe|setup\.exe.*f11\.pdf/
        );
        pick('General');
        fireEvent.click(sendButton());

        expect(mockSend.mock.calls[0][0].files).toEqual(many.slice(0, 10));
    });

    it('sends a shared audio file and names one the server would refuse as not sent', async () => {
        const memo = { uri: `${dir}/memo.m4a`, name: 'memo.m4a', type: 'audio/x-m4a', size: 1, kind: 'file' };
        const clip = { uri: `${dir}/clip.aac`, name: 'clip.aac', type: 'audio/aac', size: 1, kind: 'file' };
        const doc = pdf('a.pdf');
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [memo, clip, doc], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        expect(screen.getByText(/share\.notSent/).textContent).toMatch(/clip\.aac/);
        expect(screen.getByText(/share\.notSent/).textContent).not.toMatch(/memo\.m4a/);
        pick('General');
        fireEvent.click(sendButton());

        expect(mockSend.mock.calls[0][0].files).toEqual([memo, doc]);
    });

    it('stops at five rooms', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        pick('Notes', 'Alice', 'General', 'Design', 'Random', 'Support');

        expect(mockToast).toHaveBeenCalledWith({ title: 'share.limit|{"max":5}' });
        expect(mockHaptic).toHaveBeenCalledWith('warning');
        expect(screen.getByRole('checkbox', { name: /Support/ })).toHaveProperty('ariaChecked', 'false');
        expect(screen.getByText('share.count|{"count":5,"max":5}')).toBeTruthy();
    });

    it('finds a room by name', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        fireEvent.change(screen.getByRole('searchbox', { name: 'share.searchPlaceholder' }), {
            target: { value: 'des' },
        });

        expect(screen.getAllByRole('checkbox').map(row => row.textContent)).toEqual(['Design']);
    });
});

describe('SharePage — the sheet', () => {
    it('names the current cloud and place, and opens the switcher from it', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        expect(screen.queryByRole('dialog', { name: 'scope', hidden: true })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'share.scope.change|{"scope":"Acme · Lobby"}' }));
        expect(screen.getByRole('dialog', { name: 'scope', hidden: true })).toBeTruthy();
    });

    it('lists notes to self first, then 1:1s, then channels, and counts the picks', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        expect(screen.getAllByRole('checkbox').map(row => row.textContent)).toEqual([
            'Notes',
            'Alice',
            'General',
            'Design',
            'Random',
            'Support',
        ]);
        pick('Alice', 'General');
        expect(screen.getByText('share.count|{"count":2,"max":5}')).toBeTruthy();
        expect(sendButton().textContent).toBe('share.sendTo|{"count":2}');
        expect(mockHaptic).toHaveBeenCalledWith('selection');
    });

    it('opens over the screen the person was on, and leaves it there when closed', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`, '/room');
        await screen.findByText('a.pdf');
        expect(screen.getByText('room')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'share.close' }));

        await sheetClosed();
        expect(screen.getByText('room')).toBeTruthy();
    });

    it('opens over home when a share URL is loaded directly', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        useShareSheetRequest.setState({ search: null });
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <MemoryRouter initialEntries={[`/share?id=${id}&why=video`]}>
                    <Routes>
                        <Route path="/" element={<p>home</p>} />
                        <Route path="/share/*" element={<ShareRoutes />} />
                    </Routes>
                    <ShareSheetHost />
                </MemoryRouter>
            </QueryClientProvider>
        );

        await screen.findByText('a.pdf');
        expect(screen.getByText('home')).toBeTruthy();
        expect(screen.getByText('share.handoff.video')).toBeTruthy();
    });
});

describe('SharePage — handed over by the share sheet', () => {
    it('says why the share sheet handed over', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}&why=auth`);

        expect(await screen.findByText('share.handoff.auth')).toBeTruthy();
    });

    it('shows no note when the app was opened as before', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}`);
        await screen.findByText('a.pdf');

        expect(screen.queryByText(/share\.handoff/)).toBeNull();
    });

    it('picks the rooms left, marks the rooms already sent to and will not pick them', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}&why=partial&to=dm-1,ch-1&sent=self`);
        await screen.findByText('a.pdf');

        expect(screen.getByText('share.handoff.partial')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: /Alice/ })).toHaveProperty('ariaChecked', 'true');
        expect(screen.getByRole('checkbox', { name: /General/ })).toHaveProperty('ariaChecked', 'true');
        const sent = screen.getByRole('checkbox', { name: /Notes/ });
        expect(sent).toHaveProperty('disabled', true);
        expect(sent.textContent).toContain('share.alreadySent');
        expect(sendButton().textContent).toBe('share.sendTo|{"count":2}');

        fireEvent.click(sendButton());

        expect(mockSend.mock.calls[0][0].destinations.map((room: { id: string }) => room.id)).toEqual(['dm-1', 'ch-1']);
    });

    it('ignores rooms it does not list', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}&to=gone,ch-2`);
        await screen.findByText('a.pdf');

        expect(screen.getByText('share.count|{"count":1,"max":5}')).toBeTruthy();
    });

    it('lets the person change the picks it made', async () => {
        (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
        renderAt(`/share?id=${id}&to=ch-1`);
        await screen.findByText('a.pdf');

        pick('General', 'Design');

        expect(screen.getByRole('checkbox', { name: /General/ })).toHaveProperty('ariaChecked', 'false');
        expect(screen.getByRole('checkbox', { name: /Design/ })).toHaveProperty('ariaChecked', 'true');
    });

    it('lists the rooms while the shared items are still being prepared, and cannot send yet', async () => {
        (fetchShareIntake as jest.Mock).mockReturnValue(new Promise(() => undefined));
        renderAt(`/share?id=${id}&to=ch-1`);

        expect(await screen.findByText('share.preparing')).toBeTruthy();
        expect(screen.getByRole('checkbox', { name: /General/ })).toHaveProperty('ariaChecked', 'true');
        expect(sendButton()).toHaveProperty('disabled', true);
    });
});
