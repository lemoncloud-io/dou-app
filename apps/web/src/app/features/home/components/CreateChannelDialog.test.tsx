import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { CreateChannelDialog } from './CreateChannelDialog';

const createChannelMock = jest.fn();
const navigateMock = jest.fn();

jest.mock('../../channels/hooks', () => ({ useCreateChannel: () => ({ createChannel: createChannelMock }) }));
jest.mock('@chatic/host-web-browser', () => ({ prepareImage: jest.fn() }));
let keyboardOpenMock = false;
jest.mock('../../../ui/hooks/useKeyboardOpen', () => ({ useKeyboardOpen: () => keyboardOpenMock }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigateMock }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn() },
}));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k }),
}));

const done = () => screen.getByRole('button', { name: 'createChannel.done' });
const close = () => screen.getByRole('button', { name: 'createChannel.close' });
const type = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const nameField = () => screen.getByRole('textbox');
const header = () => screen.queryByRole('heading', { name: 'createChannel.title', level: 1 });

beforeEach(() => {
    jest.clearAllMocks();
    keyboardOpenMock = false;
});

describe('CreateChannelDialog', () => {
    it('완료 버튼은 유효한 이름 전에는 비활성, 입력하면 활성화된다', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        expect(done()).toBeDisabled();
        type('여름 여행');
        expect(done()).toBeEnabled();
    });

    it('20자를 넘으면 초과 카운터를 노출하고 완료가 비활성된다', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        type('a'.repeat(21));

        expect(screen.getByText('21/20')).toBeInTheDocument();
        expect(done()).toBeDisabled();
    });

    it('완료 시 private 방을 만들고 그 방으로 이동한 뒤 닫는다', async () => {
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        type('  여름 여행  ');
        fireEvent.click(done());

        await waitFor(() =>
            expect(createChannelMock).toHaveBeenCalledWith({
                stereo: 'private',
                name: '여름 여행',
                thumbnail: undefined,
            })
        );
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(navigateMock).toHaveBeenCalledWith('/channels/ch-1/room');
    });

    it('has the dialog closed, not still open, by the time it navigates to the new room', async () => {
        createChannelMock.mockResolvedValue({ id: 'ch-1' });
        const stateAtNavigate: (string | null)[] = [];
        navigateMock.mockImplementation(() => {
            stateAtNavigate.push(document.querySelector('[role="dialog"]')?.getAttribute('data-state') ?? null);
        });
        const Host = () => {
            const [open, setOpen] = useState(true);
            return <CreateChannelDialog open={open} onOpenChange={setOpen} />;
        };
        render(<Host />);

        type('Weekend Hike');
        fireEvent.click(done());

        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/channels/ch-1/room'));
        expect(stateAtNavigate).toHaveLength(1);
        expect(stateAtNavigate[0]).not.toBe('open');
    });

    it('createChannel이 실패하면 에러를 노출하고 이동/닫기를 하지 않는다', async () => {
        createChannelMock.mockRejectedValue(new Error('nope'));
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        type('여름 여행');
        fireEvent.click(done());

        await waitFor(() => expect(screen.getByText('createChannel.saveError')).toBeInTheDocument());
        expect(navigateMock).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(done()).toBeEnabled();
    });

    it('floats the done button over the content, with no panel, while the keyboard is up', () => {
        const { rerender } = render(<CreateChannelDialog open onOpenChange={jest.fn()} />);
        const panel = () => done().parentElement as HTMLElement;

        expect(panel()).toHaveClass('bg-background');
        expect(panel().parentElement).not.toHaveClass('absolute');

        keyboardOpenMock = true;
        rerender(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        expect(panel()).toHaveClass('bg-transparent', 'before:hidden');
        expect(panel()).not.toHaveClass('bg-background');
        expect(panel().parentElement).toHaveClass('absolute');
    });

    it('keeps the header and the photo label in place while the name field has focus', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        fireEvent.focus(nameField());

        expect(header()).toBeInTheDocument();
        expect(screen.getByText('createChannel.photoOptional')).toBeVisible();
        expect(screen.getByRole('button', { name: 'createChannel.photoLabel' })).toHaveStyle({
            width: '86px',
            height: '86px',
        });
    });

    it('leaves the keyboard done key to close the keyboard — only the button creates the room', () => {
        render(<CreateChannelDialog open onOpenChange={jest.fn()} />);

        type('여름 여행');
        fireEvent.keyDown(nameField(), { key: 'Enter' });

        expect(createChannelMock).not.toHaveBeenCalled();
    });

    it('입력이 있으면 닫기 시 이탈 확인 모달을 띄우고, 나가기를 누르면 닫는다', async () => {
        const onOpenChange = jest.fn();
        render(<CreateChannelDialog open onOpenChange={onOpenChange} />);

        type('x');
        fireEvent.click(close());

        const leave = await screen.findByRole('button', { name: 'createChannel.exitLeave' });
        expect(onOpenChange).not.toHaveBeenCalled();

        fireEvent.click(leave);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});
