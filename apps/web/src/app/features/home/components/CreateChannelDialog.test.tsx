import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { CreateChannelDialog } from './CreateChannelDialog';

const createChannelMock = jest.fn();
const updateChannelMock = jest.fn();
const toastMock = jest.fn();
const navigateMock = jest.fn();
const mockSelectedCloudAvatar = jest.fn();
const friendsFor = jest.fn();
let mockFriends: { id: string; name: string }[] = [];

jest.mock('../../channels/hooks', () => ({
    useCreateChannel: () => ({ createChannel: createChannelMock }),
    useChannelMutations: () => ({ updateChannel: updateChannelMock }),
}));
jest.mock('../../onboarding/hooks/useNewRoomFriends', () => ({
    useNewRoomFriends: (placeId: string | null) => {
        friendsFor(placeId);
        return { friends: placeId ? mockFriends : [], isLoading: false };
    },
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { useSessionSelection: () => ({ selectedSiteId: 'site-1' }) },
        avatar: { selectedCloudAvatar: (change: unknown) => mockSelectedCloudAvatar(change) },
    })
);
jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: toastMock }),
}));
jest.mock('../../../ui/hooks/useKeyboardOpen', () => ({ useKeyboardOpen: () => false }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigateMock }));
jest.mock('@chatic/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn() } }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: { count?: number; step?: number; total?: number }) =>
            o?.count ? `${k}:${o.count}` : o?.total ? `${o.step}/${o.total}` : k,
    }),
}));

const button = (name: string) => screen.getByRole('button', { name });
const next = () => button('stepFlow.next');
const typeName = (value: string) =>
    fireEvent.change(screen.getByLabelText(/createChannel.nameLabel/), { target: { value } });
const typeDesc = (value: string) =>
    fireEvent.change(screen.getByLabelText('updateChannel.descFieldLabel'), { target: { value } });

const toInviteStep = (name = '여름 여행') => {
    typeName(name);
    press(next());
    press(next());
};

const press = (element: Element) => {
    fireEvent.click(element);
    act(() => {
        jest.advanceTimersByTime(300);
    });
};

beforeAll(() => {
    jest.useFakeTimers();
});

afterAll(() => {
    jest.useRealTimers();
});

beforeEach(() => {
    jest.clearAllMocks();
    mockFriends = [];
});

describe('CreateChannelDialog', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);
        typeName('여름 여행');
        press(next());
        const pick = (file: File) =>
            act(async () => {
                fireEvent.change(screen.getByTestId('photo-album-input'), { target: { files: [file] } });
            });
        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

        await pick(new File(['x'], 'small.png', { type: 'image/png' }));
        expect(screen.getByText('photoSheet.readError')).toBeInTheDocument();
        expect(screen.queryByText('createChannel.imageSizeError')).not.toBeInTheDocument();

        await pick(big);
        expect(screen.getByText('createChannel.imageSizeError')).toBeInTheDocument();
        expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
    });

    it('asks for the name first, and moves on only with a valid one', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        expect(screen.getByText('1/3')).toBeInTheDocument();
        expect(next()).toBeDisabled();

        typeName('a'.repeat(21));
        expect(screen.getByText('21/20')).toBeInTheDocument();
        expect(next()).toBeDisabled();

        typeName('여름 여행');
        press(next());
        expect(screen.getByText('2/3')).toBeInTheDocument();
        expect(createChannelMock).not.toHaveBeenCalled();
    });

    it('lists friends only once the invite step is reached', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);
        expect(friendsFor).not.toHaveBeenCalledWith('site-1');

        toInviteStep();

        expect(friendsFor).toHaveBeenLastCalledWith('site-1');
    });

    it('creates the room without friends, under a button that says so', async () => {
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        toInviteStep('  여름 여행  ');
        press(button('createChannel.submit'));

        await waitFor(() =>
            expect(createChannelMock).toHaveBeenCalledWith({
                stereo: 'private',
                name: '여름 여행',
            })
        );
        expect(updateChannelMock).not.toHaveBeenCalled();
    });

    it('creates with the name and friends, then saves the description on the new room', async () => {
        mockFriends = [
            { id: 'u1', name: 'Mina' },
            { id: 'u2', name: 'Joon' },
        ];
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        typeName('여름 여행');
        press(next());
        typeDesc('  바다로\n갑니다  ');
        press(next());
        press(screen.getByText('Mina'));
        press(screen.getByText('Joon'));
        press(button('createChannel.submitWithFriends:2'));

        await waitFor(() => expect(createChannelMock).toHaveBeenCalledTimes(1));
        expect(createChannelMock).toHaveBeenCalledWith({
            stereo: 'private',
            name: '여름 여행',
            userIds: ['u1', 'u2'],
        });
        await waitFor(() =>
            expect(updateChannelMock).toHaveBeenCalledWith({ channelId: 'ch-1', desc: '바다로\n갑니다' }, undefined)
        );
        expect(await screen.findByRole('button', { name: 'createChannel.start' })).toBeInTheDocument();
    });

    it('saves a picked photo on the new room, apart from the create', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        typeName('여름 여행');
        press(next());
        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        press(next());
        press(button('createChannel.submit'));

        await waitFor(() =>
            expect(updateChannelMock).toHaveBeenCalledWith({ channelId: 'ch-1' }, { file, dataUrl: 'data:new' })
        );
        expect(createChannelMock).toHaveBeenCalledWith({ stereo: 'private', name: '여름 여행' });
    });

    it('makes no room when the photo cannot be uploaded, and keeps the photo for another try', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        mockSelectedCloudAvatar.mockRejectedValueOnce(new Error('not uploaded'));
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        typeName('여름 여행');
        press(next());
        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        press(next());
        press(button('createChannel.submit'));

        expect(await screen.findByText('createChannel.saveError')).toBeInTheDocument();
        expect(createChannelMock).not.toHaveBeenCalled();
        expect(navigateMock).not.toHaveBeenCalled();

        press(button('common.back'));
        expect(document.querySelector('img')).toHaveAttribute('src', 'data:new');
    });

    it('enters the room with a failure toast when the description cannot be saved', async () => {
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        updateChannelMock.mockRejectedValue(new Error('nope'));
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        typeName('여름 여행');
        press(next());
        typeDesc('바다로 갑니다');
        press(next());
        press(button('createChannel.submit'));

        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/channels/ch-1/room'));
        expect(toastMock).toHaveBeenCalledWith({ title: 'createChannel.detailSaveError', variant: 'destructive' });
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(screen.queryByRole('button', { name: 'createChannel.start' })).not.toBeInTheDocument();
    });

    it('caps the description at 250 characters', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);
        typeName('여름 여행');
        press(next());

        typeDesc('a'.repeat(300));

        expect(screen.getByLabelText('updateChannel.descFieldLabel')).toHaveValue('a'.repeat(250));
    });

    it('shows the done step after creating, and enters the room from it after closing', async () => {
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        const order: string[] = [];
        const onOpenChange = jest.fn(() => order.push('close'));
        navigateMock.mockImplementation(() => order.push('navigate'));
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        toInviteStep();
        press(button('createChannel.submit'));
        press(await screen.findByRole('button', { name: 'createChannel.start' }));

        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(navigateMock).toHaveBeenCalledWith('/channels/ch-1/room');
        expect(order).toEqual(['close', 'navigate']);
    });

    it('stays on the invite step with what was entered when creating fails', async () => {
        mockFriends = [{ id: 'u1', name: 'Mina' }];
        createChannelMock.mockRejectedValue(new Error('nope'));
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        toInviteStep();
        press(screen.getByText('Mina'));
        press(button('createChannel.submitWithFriends:1'));

        expect(await screen.findByText('createChannel.saveError')).toBeInTheDocument();
        expect(button('createChannel.submitWithFriends:1')).toBeEnabled();
        expect(navigateMock).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();

        press(button('common.back'));
        press(button('common.back'));
        expect(screen.getByLabelText(/createChannel.nameLabel/)).toHaveValue('여름 여행');
    });

    it('asks before closing once a name was typed, and closes on leave', async () => {
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        typeName('x');
        press(button('createChannel.close'));

        const leave = await screen.findByRole('button', { name: 'createChannel.exitLeave' });
        expect(onOpenChange).not.toHaveBeenCalled();
        press(leave);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('leaves the keyboard done key to close the keyboard', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        typeName('여름 여행');
        fireEvent.keyDown(screen.getByLabelText(/createChannel.nameLabel/), { key: 'Enter' });

        expect(screen.getByText('1/3')).toBeInTheDocument();
    });
});
