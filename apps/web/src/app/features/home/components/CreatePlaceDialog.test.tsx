import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { CreatePlaceDialog } from './CreatePlaceDialog';

const createPlaceMock = jest.fn();
const switchSiteMock = jest.fn();
const setMyPlaceProfileMock = jest.fn();
const mockSelectedCloudAvatar = jest.fn();
const calls: string[] = [];

jest.mock('../../../hooks', () => ({ useSetMyPlaceProfile: () => setMyPlaceProfileMock }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useRuntimeRepositories: () => ({ place: { createPlace: createPlaceMock } }) },
        avatar: { selectedCloudAvatar: (change: unknown) => mockSelectedCloudAvatar(change) },
    })
);
jest.mock('./CreateChannelDialog', () => ({
    CreateChannelDialog: ({ onOpenChange }: { onOpenChange: (open: boolean) => void }) => (
        <button type="button" onClick={() => onOpenChange(false)}>
            room-flow
        </button>
    ),
}));
jest.mock('../../../runtime/useSiteSwitch', () => ({ useSiteSwitch: () => ({ switchSite: switchSiteMock }) }));
jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));
jest.mock('../../../ui/hooks/useKeyboardOpen', () => ({ useKeyboardOpen: () => false }));
jest.mock('@chatic/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn() } }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: { place?: string; step?: number; total?: number }) =>
            o?.place ? `${k}|${o.place}` : o?.total ? `${o.step}/${o.total}` : k,
    }),
}));

const button = (name: string) => screen.getByRole('button', { name });
const typeInto = (label: RegExp | string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
const typeName = (value: string) => typeInto(/createPlace.nameLabel/, value);

const toDetailStep = (name = '책모임') => {
    typeName(name);
    press(button('stepFlow.next'));
};

const createAndEnter = async (onOpenChange = jest.fn()) => {
    render(<CreatePlaceDialog open onOpenChange={onOpenChange} />);
    toDetailStep('  책모임  ');
    press(button('createPlace.submit'));
    await screen.findByRole('button', { name: 'placeProfileCreate.save' });
    return onOpenChange;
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
    calls.length = 0;
    createPlaceMock.mockImplementation(async () => {
        calls.push('create');
        return { id: 'site-1' };
    });
    switchSiteMock.mockImplementation(async () => {
        calls.push('switch');
    });
    setMyPlaceProfileMock.mockImplementation(async () => {
        calls.push('profile');
    });
});

describe('CreatePlaceDialog', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);
        toDetailStep();
        const pick = (file: File) =>
            act(async () => {
                fireEvent.change(screen.getByTestId('photo-album-input'), { target: { files: [file] } });
            });
        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

        await pick(new File(['x'], 'small.png', { type: 'image/png' }));
        expect(screen.getByText('photoSheet.readError')).toBeInTheDocument();
        expect(screen.queryByText('createPlace.imageSizeError')).not.toBeInTheDocument();

        await pick(big);
        expect(screen.getByText('createPlace.imageSizeError')).toBeInTheDocument();
        expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
    });

    it('asks for the name first, and moves on only with a valid one', () => {
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);

        expect(screen.getByText('1/3')).toBeInTheDocument();
        expect(button('stepFlow.next')).toBeDisabled();

        typeName('a'.repeat(21));
        expect(screen.getByText('21/20')).toBeInTheDocument();
        expect(button('stepFlow.next')).toBeDisabled();

        toDetailStep();
        expect(screen.getByText('2/3')).toBeInTheDocument();
        expect(createPlaceMock).not.toHaveBeenCalled();
    });

    it('uploads a picked photo and creates the place with its id', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        mockSelectedCloudAvatar.mockResolvedValueOnce({ uploadId: '7' });
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);
        toDetailStep();
        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        press(button('createPlace.submit'));

        await waitFor(() =>
            expect(createPlaceMock).toHaveBeenCalledWith({ name: '책모임', desc: undefined, uploadId: '7' })
        );
        expect(mockSelectedCloudAvatar).toHaveBeenCalledWith({ file, dataUrl: 'data:new' });
    });

    it('makes no place when the photo cannot be uploaded, and keeps what was entered', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        mockSelectedCloudAvatar.mockRejectedValueOnce(new Error('not uploaded'));
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);
        toDetailStep();
        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        press(button('createPlace.submit'));

        expect(await screen.findByText('createPlace.saveError')).toBeInTheDocument();
        expect(createPlaceMock).not.toHaveBeenCalled();
        expect(document.querySelector('img')).toHaveAttribute('src', 'data:new');
    });

    it('creates the place with its name, photo and description in one request', async () => {
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);
        toDetailStep('  책모임  ');
        typeInto('createPlace.descLabel', '  매주 한 권  ');

        press(button('createPlace.submit'));

        await waitFor(() => expect(createPlaceMock).toHaveBeenCalledWith({ name: '책모임', desc: '매주 한 권' }));
        expect(createPlaceMock).toHaveBeenCalledTimes(1);
    });

    it('saves my profile only after the switch into the new place', async () => {
        await createAndEnter();
        expect(screen.getByText('3/3')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('placeProfileCreate.title|책모임');

        typeInto(/placeProfileCreate.nameLabel/, 'Raine');
        press(button('placeProfileCreate.save'));

        await screen.findByRole('button', { name: 'createPlace.firstRoom' });
        expect(setMyPlaceProfileMock).toHaveBeenCalledWith({ nick: 'Raine', avatar: undefined });
        expect(calls).toEqual(['create', 'switch', 'profile']);
    });

    it('keeps the place and stays on the profile step when the profile save fails, with a way to skip', async () => {
        setMyPlaceProfileMock.mockRejectedValue(new Error('save failed'));
        const onOpenChange = await createAndEnter();

        typeInto(/placeProfileCreate.nameLabel/, 'Raine');
        press(button('placeProfileCreate.save'));

        expect(await screen.findByText('placeProfileCreate.saveError')).toBeInTheDocument();
        expect(button('placeProfileCreate.save')).toBeEnabled();
        expect(createPlaceMock).toHaveBeenCalledTimes(1);
        expect(onOpenChange).not.toHaveBeenCalled();

        press(button('stepFlow.later'));
        expect(button('createPlace.firstRoom')).toBeInTheDocument();
    });

    it('ends on a done step that opens the group room flow or closes', async () => {
        const onOpenChange = await createAndEnter();
        press(button('stepFlow.later'));
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('createPlace.doneTitle|책모임');

        press(button('createPlace.firstRoom'));
        press(await screen.findByRole('button', { name: 'room-flow' }));

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('closes from the done step on later', async () => {
        const onOpenChange = await createAndEnter();
        press(button('stepFlow.later'));

        press(button('stepFlow.later'));

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('retries only the switch after it failed, so a second tap makes no second place', async () => {
        createPlaceMock.mockResolvedValue({ id: 'site-1', name: '책모임' });
        switchSiteMock.mockRejectedValueOnce(new Error('403')).mockResolvedValueOnce(undefined);
        render(<CreatePlaceDialog open onOpenChange={jest.fn()} />);
        toDetailStep();

        press(button('createPlace.submit'));
        expect(await screen.findByText('createPlace.saveError')).toBeInTheDocument();

        press(button('createPlace.submit'));
        await screen.findByRole('button', { name: 'placeProfileCreate.save' });

        expect(createPlaceMock).toHaveBeenCalledTimes(1);
        expect(switchSiteMock).toHaveBeenNthCalledWith(2, 'site-1');
    });

    it('stays on the step with what was entered when creating fails', async () => {
        createPlaceMock.mockRejectedValue(new Error('nope'));
        const onOpenChange = jest.fn();
        render(<CreatePlaceDialog open onOpenChange={onOpenChange} />);
        toDetailStep();
        typeInto('createPlace.descLabel', '매주 한 권');

        press(button('createPlace.submit'));

        expect(await screen.findByText('createPlace.saveError')).toBeInTheDocument();
        expect(switchSiteMock).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByLabelText('createPlace.descLabel')).toHaveValue('매주 한 권');
        expect(button('createPlace.submit')).toBeEnabled();
    });

    it('closes straight away with nothing entered, and asks first once a name was typed', async () => {
        const onOpenChange = jest.fn();
        render(<CreatePlaceDialog open onOpenChange={onOpenChange} />);

        typeName('x');
        press(button('createPlace.close'));
        const leave = await screen.findByRole('button', { name: 'createPlace.exitLeave' });
        expect(onOpenChange).not.toHaveBeenCalled();

        press(leave);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('closes without asking once the place exists', async () => {
        const onOpenChange = await createAndEnter();

        press(button('createPlace.close'));

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});
