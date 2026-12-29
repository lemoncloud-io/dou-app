import '@testing-library/jest-dom';
import { readFileSync } from 'fs';
import { join } from 'path';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { UpdateChannelDialog } from './UpdateChannelDialog';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, o?: { length?: number; max?: number }) => (o?.max ? `${k} ${o.length}/${o.max}` : k),
    }),
}));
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

beforeEach(() => {
    jest.clearAllMocks();
    mockKeyboardOpen = false;
});

describe('UpdateChannelDialog — owner only', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        mockChannel = { id: 'c1', name: '방', isOwner: true };
        renderDialog();
        const pick = (file: File) =>
            act(async () => {
                fireEvent.change(screen.getByTestId('photo-album-input'), { target: { files: [file] } });
            });
        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

        await pick(new File(['x'], 'small.png', { type: 'image/png' }));
        expect(screen.getByText('photoSheet.readError')).toBeInTheDocument();
        expect(screen.queryByText('placeEdit.imageSizeError')).not.toBeInTheDocument();

        await pick(big);
        expect(screen.getByText('placeEdit.imageSizeError')).toBeInTheDocument();
        expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
    });

    it('lets the owner change the photo and the name, and sends only the name', async () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        expect(screen.getByLabelText('updateChannel.selectPhoto')).toBeInTheDocument();
        expect(nameInput()).toHaveValue('방');

        fireEvent.change(nameInput(), { target: { value: '새 방 이름' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() =>
            expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', name: '새 방 이름' }, undefined)
        );
    });

    it('stays open with the picked photo and the typed name when the photo cannot be uploaded', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        updateChannel.mockRejectedValueOnce(new Error('not uploaded'));
        const onOpenChange = jest.fn();
        mockChannel = { name: '방', thumbnail: '', isOwner: true, $join: undefined };
        render(<UpdateChannelDialog open onOpenChange={onOpenChange} channelId="c1" />);

        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        fireEvent.change(nameInput(), { target: { value: '새 방 이름' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() =>
            expect(updateChannel).toHaveBeenCalledWith(
                { channelId: 'c1', name: '새 방 이름' },
                { file, dataUrl: 'data:new' }
            )
        );
        await waitFor(() => expect(doneButton()).toBeEnabled());
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(nameInput()).toHaveValue('새 방 이름');
        expect(document.querySelector('img')).toHaveAttribute('src', 'data:new');
    });

    it('saves nothing for a member who reaches it anyway', () => {
        mockChannel = { name: '소유자방', thumbnail: 'data:img', isOwner: false, $join: { nick: '내닉' } };
        renderDialog();

        expect(screen.queryByLabelText('updateChannel.selectPhoto')).not.toBeInTheDocument();
        expect(nameInput()).toBeDisabled();
        expect(descInput()).toBeDisabled();

        fireEvent.change(nameInput(), { target: { value: '나만의 방 이름' } });
        expect(doneButton()).toBeDisabled();
        fireEvent.click(doneButton() as HTMLButtonElement);
        expect(updateChannel).not.toHaveBeenCalled();
    });

    it('keeps done off while nothing changed', () => {
        mockChannel = { name: '방', desc: '소개', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        expect(doneButton()).toBeDisabled();

        fireEvent.change(descInput(), { target: { value: '  소개  ' } });
        expect(doneButton()).toBeDisabled();
    });

    it('keeps done off when the name is emptied', () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '새 소개' } });
        expect(doneButton()).toBeEnabled();

        fireEvent.change(nameInput(), { target: { value: '  ' } });
        expect(doneButton()).toBeDisabled();
    });
});

describe('UpdateChannelDialog — what a screen reader hears', () => {
    it('describes the dialog without the counter, before and while typing', () => {
        mockChannel = { name: '방', desc: '소개', thumbnail: '', isOwner: true, $join: undefined };
        renderDialog();

        const dialog = screen.getByRole('dialog', { name: 'updateChannel.readOnlyTitle' });
        expect(dialog).toHaveAccessibleDescription('updateChannel.dialogDescription');

        fireEvent.change(descInput(), { target: { value: '새 소개' } });
        expect(dialog).toHaveAccessibleDescription('updateChannel.dialogDescription');
    });

    it.each(['en', 'ko'])('has a %s description with no value to fill in', lang => {
        const { updateChannel: copy } = JSON.parse(
            readFileSync(join(__dirname, '../../../../../public/locales', lang, 'translation.json'), 'utf-8')
        );
        expect(copy.dialogDescription).toBeTruthy();
        expect(copy.dialogDescription).not.toContain('{{');
    });
});

describe('UpdateChannelDialog — description', () => {
    it('seeds the current description and counts it', () => {
        mockChannel = { name: '방', desc: '첫 줄\n둘째 줄', thumbnail: '', isOwner: true };
        renderDialog();

        expect(descInput()).toHaveValue('첫 줄\n둘째 줄');
        expect(screen.getByText('updateChannel.descHint 8/250')).toBeInTheDocument();
        expect(descInput()).toHaveAttribute('maxLength', '250');
    });

    it('sends desc trimmed at the ends with its line breaks', async () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '  우리 방은\n스터디 방  ' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() =>
            expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', desc: '우리 방은\n스터디 방' }, undefined)
        );
    });

    it('clears the description with an empty string', async () => {
        mockChannel = { name: '방', desc: '옛 소개', thumbnail: '', isOwner: true };
        renderDialog();

        fireEvent.change(descInput(), { target: { value: '' } });
        fireEvent.click(doneButton() as HTMLButtonElement);

        await waitFor(() => expect(updateChannel).toHaveBeenCalledWith({ channelId: 'c1', desc: '' }, undefined));
    });
});

describe('UpdateChannelDialog — keyboard', () => {
    it('hides the photo hint while typing and keeps done reachable', () => {
        mockKeyboardOpen = true;
        mockChannel = { name: '방', thumbnail: '', isOwner: true };
        renderDialog();

        expect(screen.getByText('updateChannel.photoHint').closest('[aria-hidden]')).toHaveAttribute(
            'aria-hidden',
            'true'
        );
        fireEvent.change(descInput(), { target: { value: '새 소개' } });
        expect(doneButton()).toBeEnabled();
    });

    it('shows the photo hint when the keyboard is down', () => {
        mockChannel = { name: '방', thumbnail: '', isOwner: true };
        renderDialog();

        expect(screen.getByText('updateChannel.photoHint').closest('[aria-hidden]')).toHaveAttribute(
            'aria-hidden',
            'false'
        );
    });
});
