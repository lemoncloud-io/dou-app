import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { JoinNickDialog } from './JoinNickDialog';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
const mockPrepareImage = jest.fn();
jest.mock('@chatic/host-web-browser', () => ({
    ...jest.requireActual('@chatic/host-web-browser'),
    AVATAR_IMAGE: {},
    prepareImage: (...args: unknown[]) => mockPrepareImage(...args),
}));
const mockToast = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'session-me' }),
        },
    })
);

const updateJoin = jest.fn().mockResolvedValue({ delivered: Promise.resolve() });
let mockChannelLoaded = true;
const mockChannel = { $join: { nick: '내 메모', userId: 'me-join' }, thumbnail: '' };
const updateChannel = jest.fn().mockResolvedValue({});
jest.mock('../hooks', () => ({
    useChannel: () => ({ channel: mockChannelLoaded ? mockChannel : undefined }),
    useJoinMutations: () => ({ updateJoin, isPending: { update: false } }),
    useChannelMutations: () => ({ updateChannel, isPending: { update: false } }),
}));
jest.mock('../../../hooks', () => ({ useMyProfile: () => ({ profile: { nick: '플레이스닉' } }) }));

describe('JoinNickDialog', () => {
    beforeEach(() => {
        updateJoin.mockClear();
        updateChannel.mockClear();
        mockToast.mockClear();
        mockPrepareImage.mockReset();
        mockChannelLoaded = true;
    });

    const doneButton = (copy = 'selfChat') => screen.getByText(`${copy}.name.done`).closest('button')!;
    const pickPhoto = (base64: string) => {
        const file = new File(['x'], 'photo.png', { type: 'image/png' });
        mockPrepareImage.mockResolvedValue({ avatar: base64, file: { file, width: 150, height: 150 } });
        fireEvent.change(screen.getByTestId('self-chat-photo-input'), { target: { files: [file] } });
    };

    describe('the done button', () => {
        it('is disabled while nothing has changed', () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

            expect(doneButton()).toBeDisabled();
        });

        it('turns on once the name differs and off again when it is put back', () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

            fireEvent.change(screen.getByRole('textbox'), { target: { value: '새이름' } });
            expect(doneButton()).toBeEnabled();
            fireEvent.change(screen.getByRole('textbox'), { target: { value: ' 내 메모 ' } });
            expect(doneButton()).toBeDisabled();
        });

        it('turns on once a photo is picked', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

            pickPhoto('data:image/png;base64,AAA');

            await waitFor(() => expect(doneButton()).toBeEnabled());
        });

        it('applies to the 1:1 variant too', () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" variant="dm" />);

            expect(doneButton('dmChat')).toBeDisabled();
            fireEvent.change(screen.getByRole('textbox'), { target: { value: '토끼' } });
            expect(doneButton('dmChat')).toBeEnabled();
        });
    });

    it('opens fresh after a close, not with what was typed last time', () => {
        const { rerender } = render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: '버린 이름' } });

        rerender(<JoinNickDialog open={false} onOpenChange={() => undefined} channelId="c1" />);
        mockChannelLoaded = false;
        rerender(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

        expect(screen.getByRole('textbox')).toHaveValue('');
    });

    describe("the self chat's photo", () => {
        it('tells a photo it could not read apart from one over the size limit', async () => {
            mockPrepareImage.mockRejectedValueOnce(new Error('decode'));
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);
            const pick = (file: File) =>
                act(async () => {
                    fireEvent.change(screen.getByTestId('self-chat-photo-input'), { target: { files: [file] } });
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

        it('saves a picked photo on the channel without touching the name', async () => {
            const onOpenChange = jest.fn();
            render(<JoinNickDialog open onOpenChange={onOpenChange} channelId="c1" />);

            pickPhoto('data:image/png;base64,AAA');
            await waitFor(() => expect(doneButton()).toBeEnabled());
            fireEvent.click(doneButton());

            await waitFor(() =>
                expect(updateChannel).toHaveBeenCalledWith(
                    { channelId: 'c1' },
                    expect.objectContaining({ dataUrl: 'data:image/png;base64,AAA' })
                )
            );
            expect(updateJoin).not.toHaveBeenCalled();
            expect(mockToast).toHaveBeenCalledWith({ title: 'selfChat.name.infoSuccess' });
            expect(onOpenChange).toHaveBeenCalledWith(false);
        });

        it('keeps the input until the photo has been read, then clears it', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);
            const input = screen.getByTestId('self-chat-photo-input');
            const cleared = jest.fn();
            Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: cleared });
            const file = new File(['x'], 'photo.png', { type: 'image/png' });
            let failRead: (error: Error) => void = () => undefined;
            mockPrepareImage.mockReturnValue(new Promise((_, reject) => (failRead = reject)));

            fireEvent.change(input, { target: { files: [file] } });
            expect(mockPrepareImage).toHaveBeenCalledTimes(1);
            expect(cleared).not.toHaveBeenCalled();

            await act(async () => failRead(new Error('decode')));
            expect(cleared).toHaveBeenCalledWith('');
        });

        it('stays quiet about a failed read once a newer photo was picked', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);
            let failRead: (error: Error) => void = () => undefined;
            mockPrepareImage.mockReturnValue(new Promise((_, reject) => (failRead = reject)));
            const pick = (file: File) =>
                fireEvent.change(screen.getByTestId('self-chat-photo-input'), { target: { files: [file] } });
            const big = new File(['x'], 'big.png', { type: 'image/png' });
            Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

            pick(new File(['x'], 'first.png', { type: 'image/png' }));
            pick(big);
            await act(async () => failRead(new Error('decode')));

            expect(screen.getByText('placeEdit.imageSizeError')).toBeInTheDocument();
            expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
        });

        it('leaves a newer pick in the input when an earlier read ends', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);
            const input = screen.getByTestId('self-chat-photo-input');
            const cleared = jest.fn();
            Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: cleared });
            const reads: (() => void)[] = [];
            mockPrepareImage.mockImplementation(
                (file: File) =>
                    new Promise(resolve =>
                        reads.push(() => resolve({ avatar: 'data:,', file: { file, width: 1, height: 1 } }))
                    )
            );
            const pick = (name: string) =>
                fireEvent.change(input, { target: { files: [new File(['x'], name, { type: 'image/png' })] } });

            pick('first.png');
            pick('second.png');
            await act(async () => reads[0]());
            expect(cleared).not.toHaveBeenCalled();

            await act(async () => reads[1]());
            expect(cleared).toHaveBeenCalledTimes(1);
        });

        it('saves the photo and then the name when both changed', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

            pickPhoto('data:image/png;base64,BBB');
            await waitFor(() => expect(document.querySelector('img[src$="BBB"]')).not.toBeNull());
            fireEvent.change(screen.getByRole('textbox'), { target: { value: '새이름' } });
            await waitFor(() => expect(doneButton()).toBeEnabled());
            fireEvent.click(doneButton());

            await waitFor(() =>
                expect(updateJoin).toHaveBeenCalledWith({ channelId: 'c1', userId: 'me-join', nick: '새이름' })
            );
            expect(updateChannel).toHaveBeenCalledWith(
                { channelId: 'c1' },
                expect.objectContaining({ dataUrl: 'data:image/png;base64,BBB' })
            );
            expect(mockToast).toHaveBeenCalledWith({ title: 'selfChat.name.infoSuccess' });
        });

        it('stays open and says so when the photo is refused, and does not write the name', async () => {
            updateChannel.mockRejectedValueOnce(new Error('403'));
            const onOpenChange = jest.fn();
            render(<JoinNickDialog open onOpenChange={onOpenChange} channelId="c1" />);

            pickPhoto('data:image/png;base64,CCC');
            await waitFor(() => expect(document.querySelector('img[src$="CCC"]')).not.toBeNull());
            fireEvent.change(screen.getByRole('textbox'), { target: { value: '새이름' } });
            await waitFor(() => expect(doneButton()).toBeEnabled());
            fireEvent.click(doneButton());

            await waitFor(() =>
                expect(mockToast).toHaveBeenCalledWith({ title: 'selfChat.name.infoError', variant: 'destructive' })
            );
            expect(updateJoin).not.toHaveBeenCalled();
            expect(onOpenChange).not.toHaveBeenCalled();
        });

        it('shows no photo picker in the 1:1 variant', () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" variant="dm" />);

            expect(screen.queryByTestId('self-chat-photo-input')).not.toBeInTheDocument();
        });
    });

    it('closes at once and says so later if the server refuses the name', async () => {
        updateJoin.mockImplementationOnce(async () => ({ delivered: Promise.reject(new Error('403 FORBIDDEN')) }));
        const onOpenChange = jest.fn();
        render(<JoinNickDialog open onOpenChange={onOpenChange} channelId="c1" />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '새이름' } });
        fireEvent.click(screen.getByText('selfChat.name.done'));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        await waitFor(() =>
            expect(mockToast).toHaveBeenCalledWith({ title: 'selfChat.name.error', variant: 'destructive' })
        );
    });

    it('현재 nick을 프리필하고 라벨/헬퍼/완료 버튼을 노출한다', () => {
        render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

        expect(screen.getByText('selfChat.name.title')).toBeInTheDocument();
        expect(screen.getByText('selfChat.name.label')).toBeInTheDocument();
        expect(screen.getByText('selfChat.name.helper')).toBeInTheDocument();
        expect(screen.getByText('selfChat.name.done')).toBeInTheDocument();
        expect(screen.getByRole('textbox')).toHaveValue('내 메모');
    });

    it('플레이스홀더로 내 플레이스 프로필 nick을 노출한다', () => {
        render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

        expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', '플레이스닉');
    });

    it('저장 시 join.userId와 트림된 nick으로 updateJoin을 호출하고 닫는다', async () => {
        const onOpenChange = jest.fn();
        render(<JoinNickDialog open onOpenChange={onOpenChange} channelId="c1" />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '  새이름  ' } });
        fireEvent.click(screen.getByText('selfChat.name.done'));

        await waitFor(() =>
            expect(updateJoin).toHaveBeenCalledWith({ channelId: 'c1', userId: 'me-join', nick: '새이름' })
        );
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    it('빈 값으로 저장하면 nick을 빈 문자열로 보낸다 (커스텀 이름 제거)', async () => {
        render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
        fireEvent.click(screen.getByText('selfChat.name.done'));

        await waitFor(() => expect(updateJoin).toHaveBeenCalledWith({ channelId: 'c1', userId: 'me-join', nick: '' }));
    });

    describe('dm 변형', () => {
        it('dmChat 카피를 쓴다', () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" variant="dm" />);

            expect(screen.getByText('dmChat.name.title')).toBeInTheDocument();
            expect(screen.getByText('dmChat.name.label')).toBeInTheDocument();
            expect(screen.getByText('dmChat.name.done')).toBeInTheDocument();
            expect(screen.queryByText('selfChat.name.title')).not.toBeInTheDocument();
        });

        it('플레이스홀더로 넘겨받은 폴백 이름을 쓴다 (내 프로필 닉이 아니다)', () => {
            render(
                <JoinNickDialog open onOpenChange={() => undefined} channelId="c1" variant="dm" fallbackName="토끼" />
            );

            expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', '토끼');
        });

        it('self와 같은 join.update를 호출한다', async () => {
            render(<JoinNickDialog open onOpenChange={() => undefined} channelId="c1" variant="dm" />);

            fireEvent.change(screen.getByRole('textbox'), { target: { value: '토끼친구' } });
            fireEvent.click(screen.getByText('dmChat.name.done'));

            await waitFor(() =>
                expect(updateJoin).toHaveBeenCalledWith({ channelId: 'c1', userId: 'me-join', nick: '토끼친구' })
            );
        });
    });
});
