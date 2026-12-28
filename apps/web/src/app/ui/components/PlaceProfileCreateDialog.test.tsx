import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { PlaceProfileCreateDialog } from './PlaceProfileCreateDialog';

const onSubmitMock = jest.fn();

jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
jest.mock('@chatic/host-web-browser', () => ({ prepareImage: jest.fn(), AVATAR_IMAGE: {} }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: { place?: string }) => (o?.place ? `${k}|${o.place}` : k) }),
}));

const noop = () => undefined;
const save = () => screen.getByRole('button', { name: 'placeProfileCreate.save' });
const later = () => screen.getByRole('button', { name: 'stepFlow.later' });
const close = () => screen.getByRole('button', { name: 'placeProfileCreate.close' });

const exitCopy = {
    title: 'placeProfileCreate.exitTitle',
    description: 'placeProfileCreate.exitDescription',
    leaveLabel: 'placeProfileCreate.exitLeave',
    continueLabel: 'placeProfileCreate.exitContinue',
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

beforeEach(() => jest.clearAllMocks());

describe('PlaceProfileCreateDialog', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={noop} onExit={noop} />);
        const pick = (file: File) =>
            act(async () => {
                fireEvent.change(screen.getByTestId('photo-album-input'), { target: { files: [file] } });
            });
        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

        await pick(new File(['x'], 'small.png', { type: 'image/png' }));
        expect(screen.getByText('photoSheet.readError')).toBeInTheDocument();
        expect(screen.queryByText('placeProfileCreate.imageSizeError')).not.toBeInTheDocument();

        await pick(big);
        expect(screen.getByText('placeProfileCreate.imageSizeError')).toBeInTheDocument();
        expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
    });

    it('저장 버튼은 유효한 이름 전에는 비활성, 입력하면 활성화된다', () => {
        render(
            <PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="북클럽" onDone={noop} onExit={noop} />
        );

        expect(save()).toBeDisabled();
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
        expect(save()).toBeEnabled();
    });

    it('20자를 넘으면 초과 카운터를 노출하고 저장이 비활성된다', () => {
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={noop} onExit={noop} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'a'.repeat(21) } });

        expect(screen.getByText('21/20')).toBeInTheDocument();
        expect(save()).toBeDisabled();
    });

    it('저장 시 onSubmit을 trim된 nick과 함께 호출한다', async () => {
        onSubmitMock.mockResolvedValue({});
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={noop} onExit={noop} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '  sunny  ' } });
        press(save());

        await waitFor(() => expect(onSubmitMock).toHaveBeenCalledWith({ nick: 'sunny', avatar: undefined }));
    });

    it('제목에 전달받은 플레이스 이름을 끼운다 (호출자가 해석한 값)', () => {
        render(
            <PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="두유 홈" onDone={noop} onExit={noop} />
        );

        expect(screen.getAllByText('placeProfileCreate.title|두유 홈').length).toBeGreaterThan(0);
    });

    it('입력이 없으면 닫기 시 바로 onExit을 호출한다', () => {
        const onExit = jest.fn();
        render(
            <PlaceProfileCreateDialog
                open
                onSubmit={onSubmitMock}
                placeName="p"
                onDone={noop}
                onExit={onExit}
                exit={exitCopy}
            />
        );

        press(close());

        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('exit 카피를 넘기면 입력이 있을 때 이탈 확인 모달을 띄우고, 나가기를 누르면 onExit', async () => {
        const onExit = jest.fn();
        render(
            <PlaceProfileCreateDialog
                open
                onSubmit={onSubmitMock}
                placeName="p"
                onDone={noop}
                onExit={onExit}
                exit={exitCopy}
            />
        );

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
        press(close());

        const leave = await screen.findByRole('button', { name: 'placeProfileCreate.exitLeave' });
        expect(onExit).not.toHaveBeenCalled();

        press(leave);
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('exit 카피를 생략하면 입력이 있어도 가드 없이 바로 이탈한다', () => {
        const onExit = jest.fn();
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={noop} onExit={onExit} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
        press(close());

        expect(screen.queryByRole('button', { name: 'placeProfileCreate.exitLeave' })).not.toBeInTheDocument();
        expect(onExit).toHaveBeenCalledTimes(1);
    });

    it('dismissible=false면 닫기(X) 버튼이 없다 — 생성 플로우의 필수 스텝 (ADR-0094)', () => {
        render(
            <PlaceProfileCreateDialog
                open
                onSubmit={onSubmitMock}
                placeName="p"
                onDone={noop}
                onExit={noop}
                dismissible={false}
            />
        );

        expect(screen.queryByRole('button', { name: 'placeProfileCreate.close' })).not.toBeInTheDocument();
    });

    it('has no later button when dismissible is false', () => {
        render(
            <PlaceProfileCreateDialog
                open
                onSubmit={onSubmitMock}
                placeName="p"
                onDone={noop}
                onExit={noop}
                dismissible={false}
            />
        );

        expect(screen.queryByRole('button', { name: 'stepFlow.later' })).not.toBeInTheDocument();
        expect(save()).toBeInTheDocument();
    });

    it('calls onExit from the later button', () => {
        const onExit = jest.fn();
        const onDone = jest.fn();
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={onDone} onExit={onExit} />);

        press(later());

        expect(onExit).toHaveBeenCalledTimes(1);
        expect(onDone).not.toHaveBeenCalled();
        expect(onSubmitMock).not.toHaveBeenCalled();
    });

    it('shows the done step after a successful save, and its button calls onDone', async () => {
        onSubmitMock.mockResolvedValue(undefined);
        const onDone = jest.fn();
        const onExit = jest.fn();
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={onDone} onExit={onExit} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
        press(save());

        expect(
            await screen.findByRole('heading', { level: 1, name: 'placeProfileCreate.doneTitle' })
        ).toBeInTheDocument();
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'stepFlow.later' })).not.toBeInTheDocument();
        expect(onDone).not.toHaveBeenCalled();

        press(screen.getByRole('button', { name: 'placeProfileCreate.enter' }));

        expect(onDone).toHaveBeenCalledTimes(1);
        expect(onExit).not.toHaveBeenCalled();
    });

    it('closing the done step calls onDone, not onExit', async () => {
        onSubmitMock.mockResolvedValue(undefined);
        const onDone = jest.fn();
        const onExit = jest.fn();
        render(
            <PlaceProfileCreateDialog
                open
                onSubmit={onSubmitMock}
                placeName="p"
                onDone={onDone}
                onExit={onExit}
                exit={exitCopy}
                dismissible={false}
            />
        );

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
        press(save());
        await screen.findByRole('heading', { level: 1, name: 'placeProfileCreate.doneTitle' });

        press(close());

        expect(onDone).toHaveBeenCalledTimes(1);
        expect(onExit).not.toHaveBeenCalled();
    });

    it('stays on the input step and shows the save error when the save fails', async () => {
        onSubmitMock.mockRejectedValue(new Error('boom'));
        const onDone = jest.fn();
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={onDone} onExit={noop} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
        press(save());

        expect(await screen.findByText('placeProfileCreate.saveError')).toBeInTheDocument();
        expect(screen.getByRole('textbox')).toHaveValue('sunny');
        expect(screen.queryByText('placeProfileCreate.doneTitle')).not.toBeInTheDocument();
        expect(onDone).not.toHaveBeenCalled();
        expect(save()).toBeEnabled();
    });

    it('shows the message the failure carries in place of the default save error', async () => {
        onSubmitMock.mockRejectedValue(Object.assign(new Error('boom'), { userMessage: 'name-taken' }));
        render(<PlaceProfileCreateDialog open onSubmit={onSubmitMock} placeName="p" onDone={noop} onExit={noop} />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
        press(save());

        expect(await screen.findByText('name-taken')).toBeInTheDocument();
        expect(screen.queryByText('placeProfileCreate.saveError')).not.toBeInTheDocument();
    });

    describe('with an entry to make after the save', () => {
        const saveProfile = async (request: () => Promise<boolean>, over: { onExit?: () => void } = {}) => {
            onSubmitMock.mockResolvedValue(undefined);
            const onDone = jest.fn();
            const view = render(
                <PlaceProfileCreateDialog
                    open
                    onSubmit={onSubmitMock}
                    placeName="p"
                    dismissible={false}
                    entry={{ request, failedMessage: 'entry-failed' }}
                    onDone={onDone}
                    onExit={over.onExit ?? noop}
                />
            );
            fireEvent.change(screen.getByRole('textbox'), { target: { value: 'sunny' } });
            await act(async () => void fireEvent.click(save()));
            expect(screen.getByRole('heading', { level: 1, name: 'placeProfileCreate.doneTitle' })).toBeInTheDocument();
            return { onDone, view };
        };
        const enter = () => screen.getByRole('button', { name: 'placeProfileCreate.enter' });
        const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

        it('sends the request at once, and enters by itself after a moment on the done step', async () => {
            const request = jest.fn().mockResolvedValue(true);
            const { onDone } = await saveProfile(request);

            expect(request).toHaveBeenCalledTimes(1);
            await wait(1299);
            expect(onDone).not.toHaveBeenCalled();
            await wait(1);
            expect(onDone).toHaveBeenCalledTimes(1);
        });

        it('enters straight away from the button, and only once when the timer runs out later', async () => {
            const request = jest.fn().mockResolvedValue(true);
            const { onDone } = await saveProfile(request);
            await wait(300);

            fireEvent.click(enter());
            expect(onDone).toHaveBeenCalledTimes(1);

            await wait(2000);
            expect(onDone).toHaveBeenCalledTimes(1);
            expect(request).toHaveBeenCalledTimes(1);
        });

        it('sends one request when the button is pressed while it is still on its way', async () => {
            let answer: (accepted: boolean) => void = () => undefined;
            const request = jest.fn(() => new Promise<boolean>(resolve => (answer = resolve)));
            const { onDone } = await saveProfile(request);
            await wait(300);

            fireEvent.click(enter());
            await wait(5000);
            expect(request).toHaveBeenCalledTimes(1);
            expect(onDone).not.toHaveBeenCalled();

            await act(async () => answer(true));
            expect(onDone).toHaveBeenCalledTimes(1);
        });

        it('shows the button busy once the moment is up and the answer has not come', async () => {
            await saveProfile(() => new Promise<boolean>(() => undefined));
            const heading = screen.getByRole('heading', { level: 1, name: 'placeProfileCreate.doneTitle' });

            await wait(1000);
            expect(enter()).toBeEnabled();
            await wait(300);

            expect(heading).toBeInTheDocument();
            expect(close()).toBeDisabled();
        });

        it('stays with an error when the request fails, and the button sends it again', async () => {
            const request = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
            const { onDone } = await saveProfile(request);

            expect(screen.getByText('entry-failed')).toBeInTheDocument();
            await wait(3000);
            expect(onDone).not.toHaveBeenCalled();
            expect(request).toHaveBeenCalledTimes(1);

            await act(async () => void fireEvent.click(enter()));
            expect(request).toHaveBeenCalledTimes(2);
            expect(onDone).toHaveBeenCalledTimes(1);
            expect(screen.queryByText('entry-failed')).not.toBeInTheDocument();
        });

        it('can be closed after a failed request', async () => {
            const onExit = jest.fn();
            const { onDone } = await saveProfile(jest.fn().mockRejectedValue(new Error('down')), { onExit });

            press(close());

            expect(onExit).toHaveBeenCalledTimes(1);
            expect(onDone).not.toHaveBeenCalled();
        });

        it('does not enter once the dialog is gone', async () => {
            const { onDone, view } = await saveProfile(jest.fn().mockResolvedValue(true));

            view.unmount();
            await wait(2000);

            expect(onDone).not.toHaveBeenCalled();
        });
    });
});
