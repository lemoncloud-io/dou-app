import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useLayoutEffect } from 'react';

import type { MessageShareDeps } from '../hooks/useMessageShare';
import type { ShareDestination } from '../hooks/useShareDestinations';
import type { SendFiles } from '../hooks/useShareSend';
import { MessageShareSheet, type SharedMessage } from './MessageShareSheet';

jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule({}));
const mockHaptic = jest.fn();
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));
jest.mock('../../channels/hooks/useFileDownloads', () => ({ fetchForResend: jest.fn() }));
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
jest.mock('../hooks/useCurrentCloudName', () => ({ useCurrentCloudName: () => 'Acme' }));
const mockDestinations = [
    { id: 'self', cid: 'cloud-a', kind: 'self', title: 'Notes', channel: { id: 'self' } },
    { id: 'origin', cid: 'cloud-a', kind: 'group', title: 'General', channel: { id: 'origin' } },
    { id: 'ch-2', cid: 'cloud-a', kind: 'group', title: 'Design', channel: { id: 'ch-2' } },
];
jest.mock('../hooks/useShareDestinations', () => ({
    ...jest.requireActual('../hooks/useShareDestinations'),
    useShareDestinations: () => ({ destinations: mockDestinations, isLoading: false }),
}));
const mockSendFiles = jest.fn<Promise<void>, Parameters<SendFiles>>();
jest.mock('./DestinationSender', () => ({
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

const photoSlot = {
    id: 'u1',
    status: 'stored',
    orgUrl: 'https://s3/u1',
    thumbUrl: 'https://s3/u1-thumb',
    contentType: 'image/jpeg',
    name: 'a.jpg',
    contentSize: 10,
};
const htmlSlot = { id: 'u2', status: 'stored', orgUrl: 'https://s3/u2', contentType: 'text/html', name: 'a.html' };

const textMessage = {
    id: 'm1',
    cid: 'cloud-a',
    chatNo: 7,
    content: '@Alice see the plan',
    ownerName: 'Bora',
    timestamp: new Date(2026, 11, 22, 9, 30),
} as SharedMessage;

const photoMessage = {
    ...textMessage,
    id: 'm2',
    content: 'with photo',
    upload$$: [photoSlot, htmlSlot],
} as SharedMessage;

const deps = (overrides: Partial<MessageShareDeps> = {}): MessageShareDeps => ({
    fetchAttachment: jest.fn().mockResolvedValue(new File(['a'], 'a.jpg', { type: 'image/jpeg' })),
    sendText: jest.fn().mockResolvedValue(undefined),
    ...overrides,
});

const renderSheet = (message: SharedMessage, shareDeps: MessageShareDeps, onOpenChange = jest.fn()) =>
    render(
        <MemoryRouter>
            <MessageShareSheet
                open
                onOpenChange={onOpenChange}
                message={message}
                roomTitle="General"
                formatTime={() => 'AM 9:30'}
                deps={shareDeps}
            />
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    mockSendFiles.mockResolvedValue(undefined);
});

describe('MessageShareSheet', () => {
    it('previews the author, the room, the time and the text, under the current cloud', () => {
        renderSheet(textMessage, deps());

        expect(screen.getByText('Bora')).toBeTruthy();
        expect(screen.getAllByText('General').length).toBeGreaterThan(0);
        expect(screen.getByText('AM 9:30')).toBeTruthy();
        expect(screen.getByText('@Alice see the plan')).toBeTruthy();
        expect(screen.getByText('Acme')).toBeTruthy();
    });

    it('offers the room the message came from as a place to share to', () => {
        renderSheet(textMessage, deps());
        expect(screen.getByRole('checkbox', { name: /General/ })).toBeTruthy();
    });

    it('sends the note and then the original to each room picked, says how many, and closes', async () => {
        const shareDeps = deps();
        const onOpenChange = jest.fn();
        renderSheet(textMessage, shareDeps, onOpenChange);

        fireEvent.click(screen.getByRole('checkbox', { name: /Notes/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Design/ }));
        fireEvent.change(screen.getByRole('textbox', { name: 'share.message.notePlaceholder' }), {
            target: { value: 'fyi' },
        });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'share.message.shareTo|{"count":2}' }));
        });

        await waitFor(() => expect(shareDeps.sendText).toHaveBeenCalledTimes(4));
        expect((shareDeps.sendText as jest.Mock).mock.calls.map(([room, content]) => `${room.id}:${content}`)).toEqual([
            'self:fyi',
            'ch-2:fyi',
            'self:@Alice see the plan',
            'ch-2:@Alice see the plan',
        ]);
        expect(mockToast).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'share.message.sent|{"count":2}', action: expect.anything() })
        );
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(mockHaptic).toHaveBeenCalledWith('success');
    });

    it('names how many attachments are left out, then fetches the rest and uploads them again in each room', async () => {
        const shareDeps = deps();
        renderSheet(photoMessage, shareDeps);

        expect(screen.getByText('share.message.leftOut|{"count":1}')).toBeTruthy();
        expect(screen.getByText('share.message.attachments|{"count":1}')).toBeTruthy();

        fireEvent.click(screen.getByRole('checkbox', { name: /Notes/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Design/ }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'share.message.shareTo|{"count":2}' }));
        });

        expect(shareDeps.fetchAttachment).toHaveBeenCalledTimes(1);
        expect(shareDeps.fetchAttachment).toHaveBeenCalledWith(
            'cloud-a',
            'm2',
            expect.objectContaining({ url: 'https://s3/u1' }),
            expect.anything()
        );
        await waitFor(() => expect(mockSendFiles).toHaveBeenCalledTimes(2));
        expect(mockSendFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'a.jpg' })], {
            content: 'with photo',
        });
    });

    it('sends nothing, not even the text, when an attachment cannot be fetched, and offers to try again', async () => {
        const shareDeps = deps({ fetchAttachment: jest.fn().mockRejectedValue(new Error('offline')) });
        const onOpenChange = jest.fn();
        renderSheet(photoMessage, shareDeps, onOpenChange);

        fireEvent.click(screen.getByRole('checkbox', { name: /Notes/ }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'share.message.shareTo|{"count":1}' }));
        });

        expect(shareDeps.sendText).not.toHaveBeenCalled();
        expect(mockSendFiles).not.toHaveBeenCalled();
        expect(mockToast).toHaveBeenCalledWith({ title: 'share.message.fetchFailed' });
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'share.message.retry' })).toBeTruthy();
    });

    it('shows the fetch progress on the send button while attachments come down', async () => {
        let finish: (value: unknown) => void = () => undefined;
        const shareDeps = deps({ fetchAttachment: jest.fn(() => new Promise(resolve => (finish = resolve))) as never });
        renderSheet(photoMessage, shareDeps);

        fireEvent.click(screen.getByRole('checkbox', { name: /Notes/ }));
        fireEvent.click(screen.getByRole('button', { name: 'share.message.shareTo|{"count":1}' }));

        expect(await screen.findByRole('button', { name: 'share.message.fetching|{"done":0,"total":1}' })).toBeTruthy();
        await act(async () => finish(new File(['a'], 'a.jpg', { type: 'image/jpeg' })));
    });

    it('keeps one room failing from stopping the others, and says some failed', async () => {
        const shareDeps = deps({
            sendText: jest.fn(async (room: ShareDestination) => {
                if (room.id === 'self') throw new Error('refused');
            }),
        });
        renderSheet(textMessage, shareDeps);

        fireEvent.click(screen.getByRole('checkbox', { name: /Notes/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Design/ }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'share.message.shareTo|{"count":2}' }));
        });

        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'share.sendFailedSome' }));
        expect(shareDeps.sendText).toHaveBeenCalledWith(expect.objectContaining({ id: 'ch-2' }), '@Alice see the plan');
    });
});
