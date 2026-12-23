import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { useLayoutEffect } from 'react';

import { MOTION_DURATION_MS } from '@chatic/design-system-patterns-mobile';

import { fetchShareIntake, releaseShareIntake } from '../../../bridge/shareIntake';
import type { ShareDestination } from '../hooks/useShareDestinations';
import type { SendFiles } from '../hooks/useShareSend';
import { useShareSheetRequest } from '../../../stores/useShareSheetRequest';
import { ShareSheetHost } from '../components/ShareSheetHost';

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { sendChatInCloud: jest.fn().mockResolvedValue(undefined) },
    })
);
jest.mock('../../../bridge/shareIntake', () => ({
    fetchShareIntake: jest.fn(),
    releaseShareIntake: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../bridge/attachmentPicker', () => ({
    attachmentPicker: { readPhotos: (items: unknown[]) => Promise.resolve({ items, refused: [] }) },
}));
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: jest.fn() } }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
    toast: jest.fn(),
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) => (options ? `${key}|${JSON.stringify(options)}` : key),
        i18n: { language: 'ko' },
    }),
}));
jest.mock('../hooks/useCurrentScopeName', () => ({ useCurrentScopeName: () => 'Acme · Lobby' }));
jest.mock('../components/ShareScopeSheet', () => ({
    ShareScopeSheet: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="scope" /> : null),
}));
const mockDestinations = [
    { id: 'ch-1', cid: 'cloud-a', kind: 'group', title: 'General', channel: { id: 'ch-1' } },
    { id: 'ch-2', cid: 'cloud-a', kind: 'group', title: 'Design', channel: { id: 'ch-2' } },
];
jest.mock('../hooks/useShareDestinations', () => ({
    ...jest.requireActual('../hooks/useShareDestinations'),
    useShareDestinations: () => ({ destinations: mockDestinations, isLoading: false }),
}));
const mockSendFiles = jest.fn<Promise<void>, Parameters<SendFiles>>().mockResolvedValue(undefined);
jest.mock('../components/DestinationSender', () => ({
    DestinationSender: ({
        destination,
        register,
    }: {
        destination: ShareDestination;
        register: (channelId: string, send: SendFiles) => () => void;
    }) => {
        useLayoutEffect(() => register(destination.id, mockSendFiles), [destination.id, register]);
        return null;
    },
}));

const id = '3f2b8c1e-9a4d-4c7b-8e21-5d6f7a8b9c0d';
const otherId = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const pdf = (name: string) => ({
    uri: `file:///cache/attach-pick/${id}/${name}`,
    name,
    type: 'application/pdf',
    size: 1,
    kind: 'file',
});

const NextShare = () => {
    const navigate = useNavigate();
    return (
        <>
            <button onClick={() => useShareSheetRequest.getState().open(`?id=${otherId}`)}>next share</button>
            <button onClick={() => navigate('/channels/ch-9')}>leave elsewhere</button>
        </>
    );
};

const renderShare = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <MemoryRouter initialEntries={['/room']}>
                <Routes>
                    <Route path="/room" element={<p>room</p>} />
                    <Route path="/channels/*" element={<p>opened room</p>} />
                </Routes>
                <NextShare />
                <ShareSheetHost />
            </MemoryRouter>
        </QueryClientProvider>
    );

const discarded = () =>
    (releaseShareIntake as jest.Mock).mock.calls.filter(([shareId, options]) => shareId === id && options?.discard);

const sheetClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

beforeEach(() => {
    jest.clearAllMocks();
    useShareSheetRequest.setState({ search: `?id=${id}` });
    (fetchShareIntake as jest.Mock).mockResolvedValue({ items: [pdf('a.pdf')], refused: [] });
});

describe('SharePage — each way out of the sheet', () => {
    it('discards the share when closed with the close button', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('button', { name: 'share.close' }));

        await sheetClosed();
        expect(screen.getByText('room')).toBeTruthy();
        await waitFor(() => expect(discarded()).toHaveLength(1));
    });

    it('discards the share when the system back closes it', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        await sheetClosed();
        expect(screen.getByText('room')).toBeTruthy();
        await waitFor(() => expect(discarded()).toHaveLength(1));
    });

    it('discards the share when another share arrives', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByText('next share'));

        await waitFor(() => expect(fetchShareIntake).toHaveBeenCalledWith(otherId));
        await waitFor(() => expect(discarded()).toHaveLength(1));
    });

    it('stays where the person went when they left another way while the sheet was closing', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('button', { name: 'share.close' }));
        fireEvent.click(screen.getByText('leave elsewhere'));
        await screen.findByText('opened room');
        await act(() => new Promise(resolve => setTimeout(resolve, MOTION_DURATION_MS.slow + 50)));

        expect(screen.queryByText('opened room')).not.toBeNull();
        expect(screen.queryByText('room')).toBeNull();
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('leaves a newer share open when an older one finishes closing', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('button', { name: 'share.close' }));
        fireEvent.click(screen.getByText('next share'));
        await act(() => new Promise(resolve => setTimeout(resolve, MOTION_DURATION_MS.slow + 50)));

        expect(useShareSheetRequest.getState().search).toBe(`?id=${otherId}`);
    });

    it('lets go without discarding after a send to several rooms, and closes back to the screen it came from', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('checkbox', { name: /General/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Design/ }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /^share\.send/ }));
        });

        await sheetClosed();
        expect(screen.getByText('room')).toBeTruthy();
        expect(mockSendFiles).toHaveBeenCalledTimes(2);
        expect(releaseShareIntake).toHaveBeenCalledWith(id, { discard: false });
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(discarded()).toHaveLength(0);
    });

    it('lets go without discarding after a send to one room, and opens it', async () => {
        renderShare();
        await screen.findByText('a.pdf');

        fireEvent.click(screen.getByRole('checkbox', { name: /General/ }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /^share\.send/ }));
        });

        await screen.findByText('opened room');
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(discarded()).toHaveLength(0);
    });
});
