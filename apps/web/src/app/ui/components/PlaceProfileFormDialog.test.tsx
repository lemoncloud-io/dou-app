import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { PlaceProfileForm } from './PlaceProfileForm';
import { PlaceProfileFormDialog, type PlaceProfileFormDialogProps } from './PlaceProfileFormDialog';

jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
jest.mock('@chatic/host-web-browser', () => ({ prepareImage: jest.fn(), AVATAR_IMAGE: {} }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k }),
}));

const mockToast = jest.fn();
const resizeMock = prepareImage as jest.Mock;

const noop = () => undefined;

const baseProps = (over: Partial<PlaceProfileFormDialogProps> = {}): PlaceProfileFormDialogProps => ({
    open: true,
    title: 'the-title',
    submitLabel: 'submit',
    successToast: 'saved-ok',
    saveError: 'save-failed',
    nameLabel: 'name',
    nameHint: 'hint',
    namePlaceholder: 'placeholder',
    photoLabel: 'photo',
    photoOptional: 'optional',
    exit: { title: 'exit-title', description: 'exit-desc', leaveLabel: 'leave', continueLabel: 'keep' },
    onSubmit: jest.fn().mockResolvedValue(undefined),
    onDone: noop,
    onExit: noop,
    ...over,
});

const submitBtn = () => screen.getByRole('button', { name: 'submit' });
const backBtn = () => screen.getByRole('button', { name: 'common.back' });
const photoBtn = () => screen.getByRole('button', { name: 'photo' });
const textbox = () => screen.getByRole('textbox');
const fileInput = () => screen.getByTestId('photo-album-input') as HTMLInputElement;

const bigFile = () => {
    const file = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: 11 * 1024 * 1024 });
    return file;
};
const smallFile = () => new File(['x'], 'small.png', { type: 'image/png' });

beforeEach(() => jest.clearAllMocks());

describe('PlaceProfileFormDialog', () => {
    it('names the screen with the title in the top bar when no header is given', () => {
        render(<PlaceProfileFormDialog {...baseProps()} />);
        expect(screen.getByRole('banner')).toHaveTextContent('the-title');
    });

    it('puts the header in the top bar and the title in the body when a header is given', () => {
        render(<PlaceProfileFormDialog {...baseProps({ header: 'the-header' })} />);
        expect(screen.getByRole('banner')).toHaveTextContent('the-header');
        expect(screen.getByRole('banner')).not.toHaveTextContent('the-title');
        expect(screen.getAllByText('the-title').some(el => !el.className.includes('sr-only'))).toBe(true);
    });

    describe('생성형(초기값 없음)', () => {
        it('유효한 이름 입력 전에는 비활성, 입력하면 활성화된다', () => {
            render(<PlaceProfileFormDialog {...baseProps()} />);
            expect(submitBtn()).toBeDisabled();
            fireEvent.change(textbox(), { target: { value: 'sunny' } });
            expect(submitBtn()).toBeEnabled();
        });

        it('완료 시 trim된 nick과 아바타 없이 onSubmit을 호출한다', async () => {
            const onSubmit = jest.fn().mockResolvedValue(undefined);
            render(<PlaceProfileFormDialog {...baseProps({ onSubmit })} />);
            fireEvent.change(textbox(), { target: { value: '  sunny  ' } });
            fireEvent.click(submitBtn());
            await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ nick: 'sunny', avatar: undefined }));
        });
    });

    describe('수정형(초기값 있음)', () => {
        it('변경 전에는 비활성(dirty 아님), 변경하면 활성, 되돌리면 다시 비활성', () => {
            render(<PlaceProfileFormDialog {...baseProps({ initialNick: 'sunny' })} />);
            expect(submitBtn()).toBeDisabled();
            fireEvent.change(textbox(), { target: { value: 'rainy' } });
            expect(submitBtn()).toBeEnabled();
            fireEvent.change(textbox(), { target: { value: 'sunny' } });
            expect(submitBtn()).toBeDisabled();
        });

        it('sends no image when only the name changed', async () => {
            const onSubmit = jest.fn().mockResolvedValue(undefined);
            render(
                <PlaceProfileFormDialog
                    {...baseProps({
                        initialNick: 'sunny',
                        initialAvatar: { kind: 'inline', src: 'data:img' },
                        onSubmit,
                    })}
                />
            );
            fireEvent.change(textbox(), { target: { value: 'rainy' } });
            fireEvent.click(submitBtn());
            await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
            expect(onSubmit.mock.calls[0][0]).toStrictEqual({ nick: 'rainy' });
        });

        it('sends the picked image when it changed', async () => {
            const file = new File(['y'], 'small-face.jpg', { type: 'image/jpeg' });
            resizeMock.mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
            const onSubmit = jest.fn().mockResolvedValue(undefined);
            render(<PlaceProfileFormDialog {...baseProps({ initialNick: 'sunny', onSubmit })} />);

            await act(async () => {
                fireEvent.change(fileInput(), { target: { files: [smallFile()] } });
            });
            fireEvent.click(submitBtn());

            await waitFor(() =>
                expect(onSubmit).toHaveBeenCalledWith({ nick: 'sunny', avatar: { file, dataUrl: 'data:new' } })
            );
        });

        it('열려 있는 동안 초기값이 바뀌어도 사용자 입력을 덮어쓰지 않는다', () => {
            const { rerender } = render(<PlaceProfileFormDialog {...baseProps({ initialNick: 'old' })} />);
            expect(textbox()).toHaveValue('old');
            fireEvent.change(textbox(), { target: { value: 'typed-by-user' } });
            rerender(<PlaceProfileFormDialog {...baseProps({ initialNick: 'server-updated' })} />);
            expect(textbox()).toHaveValue('typed-by-user');
        });

        it('닫았다가 다시 열면 최신 초기값으로 다시 seed한다', () => {
            const { rerender } = render(<PlaceProfileFormDialog {...baseProps({ open: true, initialNick: 'a' })} />);
            fireEvent.change(textbox(), { target: { value: 'edited' } });
            rerender(<PlaceProfileFormDialog {...baseProps({ open: false, initialNick: 'a' })} />);
            rerender(<PlaceProfileFormDialog {...baseProps({ open: true, initialNick: 'b' })} />);
            expect(textbox()).toHaveValue('b');
        });
    });

    it('20자를 넘으면 21/20 카운터를 노출하고 완료가 비활성된다', () => {
        render(<PlaceProfileFormDialog {...baseProps()} />);
        fireEvent.change(textbox(), { target: { value: 'a'.repeat(21) } });
        expect(screen.getByText('21/20')).toBeInTheDocument();
        expect(submitBtn()).toBeDisabled();
    });

    it('shows the success toast and calls onDone right away when the save succeeds', async () => {
        const onDone = jest.fn();
        const onSubmit = jest.fn().mockResolvedValue(undefined);
        render(<PlaceProfileFormDialog {...baseProps({ onSubmit, onDone })} />);

        fireEvent.change(textbox(), { target: { value: 'sunny' } });
        await act(async () => {
            fireEvent.click(submitBtn());
        });

        expect(mockToast).toHaveBeenCalledTimes(1);
        expect(mockToast).toHaveBeenCalledWith({ title: 'saved-ok' });
        expect(onDone).toHaveBeenCalledTimes(1);
        expect(mockToast.mock.invocationCallOrder[0]).toBeLessThan(onDone.mock.invocationCallOrder[0]);
    });

    it('shows a destructive toast, stays open and re-enables submit when the save fails', async () => {
        const onDone = jest.fn();
        const onSubmit = jest.fn().mockRejectedValue(new Error('boom'));
        render(<PlaceProfileFormDialog {...baseProps({ onSubmit, onDone })} />);

        fireEvent.change(textbox(), { target: { value: 'sunny' } });
        await act(async () => {
            fireEvent.click(submitBtn());
        });

        expect(mockToast).toHaveBeenCalledWith({ title: 'save-failed', variant: 'destructive' });
        expect(onDone).not.toHaveBeenCalled();
        expect(submitBtn()).toBeEnabled();
        expect(textbox()).toHaveValue('sunny');
    });

    it('prefers the message the failure carries over the default save error', async () => {
        const onSubmit = jest.fn().mockRejectedValue(Object.assign(new Error('boom'), { userMessage: 'name-taken' }));
        render(<PlaceProfileFormDialog {...baseProps({ onSubmit })} />);

        fireEvent.change(textbox(), { target: { value: 'sunny' } });
        await act(async () => {
            fireEvent.click(submitBtn());
        });

        expect(mockToast).toHaveBeenCalledWith({ title: 'name-taken', variant: 'destructive' });
    });

    it('변경사항이 없으면 뒤로가기 시 바로 onExit을 호출한다', () => {
        const onExit = jest.fn();
        render(<PlaceProfileFormDialog {...baseProps({ initialNick: 'sunny', onExit })} />);
        fireEvent.click(backBtn());
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('변경사항이 있으면 뒤로가기 시 이탈 확인 모달을 띄우고, 나가기를 누르면 onExit', async () => {
        const onExit = jest.fn();
        render(<PlaceProfileFormDialog {...baseProps({ onExit })} />);

        fireEvent.change(textbox(), { target: { value: 'x' } });
        fireEvent.click(backBtn());

        const leave = await screen.findByRole('button', { name: 'leave' });
        expect(onExit).not.toHaveBeenCalled();
        fireEvent.click(leave);
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('keeps editing when the exit guard is answered with continue', async () => {
        const onExit = jest.fn();
        render(<PlaceProfileFormDialog {...baseProps({ onExit })} />);

        fireEvent.change(textbox(), { target: { value: 'x' } });
        fireEvent.click(backBtn());
        fireEvent.click(await screen.findByRole('button', { name: 'keep' }));

        expect(onExit).not.toHaveBeenCalled();
        expect(textbox()).toHaveValue('x');
    });

    it('10MB 초과 이미지는 에러 토스트를 띄우고 리사이즈를 시도하지 않는다', () => {
        render(<PlaceProfileFormDialog {...baseProps()} />);
        fireEvent.change(fileInput(), { target: { files: [bigFile()] } });
        expect(mockToast).toHaveBeenCalledWith({ title: 'placeProfileEdit.imageSizeError', variant: 'destructive' });
        expect(resizeMock).not.toHaveBeenCalled();
    });

    it('says the photo could not be read, not that it is too big, when decoding fails', async () => {
        resizeMock.mockRejectedValueOnce(new Error('decode'));
        render(<PlaceProfileFormDialog {...baseProps()} />);

        await act(async () => {
            fireEvent.change(fileInput(), { target: { files: [smallFile()] } });
        });

        expect(mockToast.mock.calls).toEqual([[{ title: 'photoSheet.readError', variant: 'destructive' }]]);
    });

    it('허용 이미지는 리사이즈 후 미리보기로 반영된다', async () => {
        resizeMock.mockResolvedValue({
            avatar: 'data:image/png;base64,abc',
            file: { file: smallFile(), width: 150, height: 150 },
        });
        render(<PlaceProfileFormDialog {...baseProps()} />);

        await act(async () => {
            fireEvent.change(fileInput(), { target: { files: [smallFile()] } });
        });

        await waitFor(() => expect(document.querySelector('img')).not.toBeNull());
        expect(document.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,abc');
    });

    it('offers album and camera in the photo sheet, and remove only when a photo is set', async () => {
        const { unmount } = render(<PlaceProfileFormDialog {...baseProps()} />);
        fireEvent.click(photoBtn());
        expect(await screen.findByRole('button', { name: 'photoSheet.album' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'photoSheet.camera' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'photoSheet.remove' })).not.toBeInTheDocument();
        unmount();

        render(
            <PlaceProfileFormDialog
                {...baseProps({ initialNick: 'sunny', initialAvatar: { kind: 'inline', src: 'data:img' } })}
            />
        );
        fireEvent.click(photoBtn());
        expect(await screen.findByRole('button', { name: 'photoSheet.remove' })).toBeInTheDocument();
    });

    it('submits a cleared image when the existing photo is removed through the sheet', async () => {
        const onSubmit = jest.fn().mockResolvedValue(undefined);
        render(
            <PlaceProfileFormDialog
                {...baseProps({ initialNick: 'sunny', initialAvatar: { kind: 'inline', src: 'data:img' }, onSubmit })}
            />
        );

        fireEvent.click(photoBtn());
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.remove' }));

        await waitFor(() => expect(submitBtn()).toBeEnabled());
        fireEvent.click(submitBtn());
        await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ nick: 'sunny', avatar: null }));
    });
});

describe('PlaceProfileForm — an extra field saved on its own', () => {
    const extraOf = (over = {}) => ({
        field: (saving: boolean) => <span>{saving ? 'extra-locked' : 'extra-field'}</span>,
        dirty: true,
        valid: true,
        save: jest.fn().mockResolvedValue(undefined),
        ...over,
    });

    it('saves only the extra when the profile did not change, even without a name', async () => {
        const onSubmit = jest.fn();
        const extra = extraOf();
        render(<PlaceProfileForm {...baseProps({ onSubmit })} extra={extra} />);
        expect(screen.getByText('extra-field')).toBeInTheDocument();
        fireEvent.click(submitBtn());

        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'saved-ok' }));
        expect(extra.save).toHaveBeenCalledTimes(1);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('does not send a name nobody touched when a newer one arrives while the form is open', async () => {
        const onSubmit = jest.fn();
        const extra = extraOf();
        const { rerender } = render(
            <PlaceProfileForm {...baseProps({ onSubmit, initialNick: 'Old' })} extra={extra} />
        );
        rerender(<PlaceProfileForm {...baseProps({ onSubmit, initialNick: 'New' })} extra={extra} />);
        fireEvent.click(submitBtn());

        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'saved-ok' }));
        expect(screen.getByText('extra-locked')).toBeInTheDocument();
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('saves the extra before the profile, and stops there when the extra fails', async () => {
        const onSubmit = jest.fn();
        const extra = extraOf({
            save: jest.fn().mockRejectedValue(Object.assign(new Error('x'), { userMessage: 'extra-failed' })),
        });
        render(<PlaceProfileForm {...baseProps({ onSubmit })} extra={extra} />);
        fireEvent.change(textbox(), { target: { value: 'sunny' } });
        fireEvent.click(submitBtn());

        await waitFor(() => expect(mockToast).toHaveBeenCalledWith({ title: 'extra-failed', variant: 'destructive' }));
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('cannot be submitted while the extra is invalid', () => {
        render(<PlaceProfileForm {...baseProps()} extra={extraOf({ valid: false })} />);
        fireEvent.change(textbox(), { target: { value: 'sunny' } });
        expect(submitBtn()).toBeDisabled();
    });
});
