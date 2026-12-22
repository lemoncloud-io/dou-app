import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { UpdateChannelDialog } from './UpdateChannelDialog';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
jest.mock('@chatic/host-web-browser', () => ({ prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: jest.fn() }),
}));

let mockKeyboardOpen = false;
jest.mock('../../../ui/hooks/useKeyboardOpen', () => ({ useKeyboardOpen: () => mockKeyboardOpen }));

const updateChannel = jest.fn().mockResolvedValue({});

let mockChannel: Record<string, unknown> = {};
jest.mock('../hooks', () => ({
    useChannel: () => ({ channel: mockChannel }),
    useChannelMutations: () => ({ updateChannel, isPending: { update: false } }),
}));

const renderDialog = () => render(<UpdateChannelDialog open onOpenChange={() => undefined} channelId="c1" />);
const nameInput = () => screen.getByLabelText('updateChannel.nameFieldLabel');
const descInput = () => screen.getByLabelText('updateChannel.descFieldLabel');
const doneButton = () => screen.getByText('updateChannel.done').closest('button');
const saveButton = () => screen.getByText('updateChannel.save').closest('button');

beforeEach(() => {
    jest.clearAllMocks();
    mockKeyboardOpen = false;
});

describe('UpdateChannelDialog — owner only', () => {
    it('lets the owner change the photo and the name, and sends only the name', async () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        expect(screen.getByLabelText('updateChannel.selectPhoto')).toBeInTheDocument();
        expect(nameInput()).toHaveValue('방');

        fireEvent.change(nameInput(), { target: { value: '새 방 이름' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() => expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', name: '새 방 이름' }));
    });

    it('saves nothing for a member who reaches it anyway', () => {
        mockChannel = { name: '소유자방', thumbnail: 'data:img', isOwner: false, $join: { nick: '내닉' } };
        renderDialog();

        expect(screen.queryByLabelText('updateChannel.selectPhoto')).not.toBeInTheDocument();
        expect(nameInput()).toBeDisabled();
        expect(descInput()).toBeDisabled();

        fireEvent.change(nameInput(), { target: { value: '나만의 방 이름' } });
        expect(doneButton()).toBeDisabled();
        expect(saveButton()).toBeDisabled();
        fireEvent.click(doneButton() as HTMLButtonElement);
        expect(updateChannel).not.toHaveBeenCalled();
    });

    it('keeps save and done off while nothing changed', () => {
        mockChannel = { name: '방', desc: '소개', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        expect(doneButton()).toBeDisabled();
        expect(saveButton()).toBeDisabled();

        fireEvent.change(descInput(), { target: { value: '  소개  ' } });
        expect(doneButton()).toBeDisabled();
        expect(saveButton()).toBeDisabled();
    });

    it('keeps save off when the name is emptied', () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '새 소개' } });
        expect(saveButton()).toBeEnabled();

        fireEvent.change(nameInput(), { target: { value: '  ' } });
        expect(saveButton()).toBeDisabled();
    });
});

describe('UpdateChannelDialog — description', () => {
    it('seeds the current description and counts it', () => {
        mockChannel = { name: '방', desc: '첫 줄\n둘째 줄', thumbnail: '', isOwner: true };
        renderDialog();

        expect(descInput()).toHaveValue('첫 줄\n둘째 줄');
        expect(screen.getByText('8/250')).toBeInTheDocument();
        expect(descInput()).toHaveAttribute('maxLength', '250');
    });

    it('sends desc trimmed at the ends with its line breaks, from the header save', async () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '  우리 방은\n스터디 방  ' } });
        fireEvent.click(saveButton() as HTMLButtonElement);

        await waitFor(() =>
            expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', desc: '우리 방은\n스터디 방' })
        );
    });

    it('clears the description with an empty string', async () => {
        mockChannel = { name: '방', desc: '옛 소개', thumbnail: '', isOwner: true };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() => expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', desc: '' }));
    });
});

describe('UpdateChannelDialog — keyboard', () => {
    it('folds the photo into a summary and moves done to the keyboard bar while a field is focused', () => {
        mockKeyboardOpen = true;
        mockChannel = { name: '방', thumbnail: '', isOwner: true };
        renderDialog();

        expect(screen.queryByTestId('update-channel-keyboard-bar')).not.toBeInTheDocument();

        fireEvent.focus(descInput());

        expect(screen.getByTestId('update-channel-summary')).toBeInTheDocument();
        expect(screen.queryByLabelText('updateChannel.selectPhoto')).not.toBeInTheDocument();
        expect(screen.getByTestId('update-channel-keyboard-bar')).toHaveTextContent('updateChannel.keyboardHint');

        fireEvent.blur(descInput());

        expect(screen.queryByTestId('update-channel-keyboard-bar')).not.toBeInTheDocument();
        expect(screen.getByLabelText('updateChannel.selectPhoto')).toBeInTheDocument();
    });
});
