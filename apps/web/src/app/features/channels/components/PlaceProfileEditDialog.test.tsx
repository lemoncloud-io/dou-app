import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { PlaceProfileEditDialog } from './PlaceProfileEditDialog';

const setMyProfileMock = jest.fn();
const mockToast = jest.fn();
let mockProfile: { nick?: string; thumbnail?: string } | null = null;

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({ profile: { setMyProfile: setMyProfileMock } }),
        },
    })
);
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn() },
}));
jest.mock('@chatic/host-web-browser', () => ({ prepareImage: jest.fn(), AVATAR_IMAGE: {} }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('../../../hooks', () => ({
    useMyProfile: () => ({ profile: mockProfile }),
    useSetMyPlaceProfile: () => setMyProfileMock,
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: { place?: string }) => (o?.place ? `${k}|${o.place}` : k) }),
}));

const noop = () => undefined;
const done = () => screen.getByRole('button', { name: 'placeProfileEdit.done' });

beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = { nick: 'old-nick', thumbnail: 'data:img' };
});

describe('PlaceProfileEditDialog', () => {
    it('현재 프로필로 이름을 프리필하고, 변경 전에는 완료가 비활성이다', () => {
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);
        expect(screen.getByRole('textbox')).toHaveValue('old-nick');
        expect(done()).toBeDisabled();
    });

    it('saves the new name with the existing thumbnail, toasts and closes right away', async () => {
        setMyProfileMock.mockResolvedValue({});
        const onClose = jest.fn();
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={onClose} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new-nick' } });
        await act(async () => {
            fireEvent.click(done());
        });

        expect(setMyProfileMock).toHaveBeenCalledWith({ nick: 'new-nick', thumbnail: 'data:img' });
        expect(mockToast).toHaveBeenCalledWith({ title: 'placeProfileEdit.successToast' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays open with a destructive toast when the save fails', async () => {
        setMyProfileMock.mockRejectedValue(new Error('boom'));
        const onClose = jest.fn();
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={onClose} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new-nick' } });
        await act(async () => {
            fireEvent.click(done());
        });

        expect(mockToast).toHaveBeenCalledWith({ title: 'placeProfileEdit.saveError', variant: 'destructive' });
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByRole('textbox')).toHaveValue('new-nick');
    });

    it('asks before leaving with unsaved changes, and leaves through the back button otherwise', async () => {
        const onClose = jest.fn();
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={onClose} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new-nick' } });
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));

        const leave = await screen.findByRole('button', { name: 'placeProfileEdit.exitLeave' });
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(leave);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('프로필이 없으면 빈 값으로 시작한다', () => {
        mockProfile = null;
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} profileAbsent />);
        expect(screen.getByRole('textbox')).toHaveValue('');
        expect(done()).toBeDisabled();
    });

    it('제목에 placeName을 보간한다', () => {
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);
        expect(screen.getAllByText('placeProfileEdit.title|북클럽').some(el => !el.className.includes('sr-only'))).toBe(
            true
        );
    });

    it('names the screen in the top bar, apart from the place title under it', () => {
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);

        expect(screen.getByRole('banner')).toHaveTextContent('placeProfileEdit.header');
        expect(screen.getByRole('banner')).not.toHaveTextContent('placeProfileEdit.title|북클럽');
    });

    it('keeps the top-bar title on the loading screen, so the swap to the form does not jump', () => {
        mockProfile = null;
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);

        expect(screen.getByRole('banner')).toHaveTextContent('placeProfileEdit.header');
    });

    it('shows a loading screen, not a blank form, while my profile has not arrived', () => {
        mockProfile = null;
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);

        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.getByRole('status', { name: 'placeProfileEdit.loading' })).toBeInTheDocument();
    });

    it('opens seeded with my profile once it arrives', () => {
        mockProfile = null;
        const { rerender } = render(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);

        mockProfile = { nick: 'old-nick', thumbnail: 'data:img' };
        rerender(<PlaceProfileEditDialog open placeName="북클럽" onClose={noop} />);

        expect(screen.getByRole('textbox')).toHaveValue('old-nick');
    });

    it('can be closed from the loading screen', () => {
        mockProfile = null;
        const onClose = jest.fn();
        render(<PlaceProfileEditDialog open placeName="북클럽" onClose={onClose} />);

        fireEvent.click(screen.getByRole('button', { name: 'placeProfileEdit.close' }));

        expect(onClose).toHaveBeenCalled();
    });
});
