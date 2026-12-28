import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { MySiteView } from '@lemoncloud/chatic-backend-api';

let mockPlace: Partial<MySiteView> | null = null;
const navigate = jest.fn();
const observeItem = jest.fn();
const mockLogger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
jest.mock('@chatic/logger', () => ({
    logger: mockLogger,
}));

const updatePlace = jest.fn();
const toast = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('@chatic/host-web-browser', () => ({
    ...jest.requireActual('@chatic/host-web-browser'),
    prepareImage: jest.fn(),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({ place: { observeItem } }),
            useUpdatePlace: () => ({ updatePlace, isPending: false }),
        },
    })
);
jest.mock('react-router-dom', () => ({
    useParams: () => ({ placeId: 'p1' }),
    unstable_useBlocker: () => ({ state: 'unblocked' }),
}));
jest.mock('../../../ui', () => ({ PageHeader: ({ title }: { title: string }) => <div>header:{title}</div> }));
jest.mock('../../../ui/layouts', () => ({
    fixedViewportScreen: '',
    KeyboardAwareLayout: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) => (
        <div>
            {children}
            {footer}
        </div>
    ),
}));
let mockKeyboardOpen = false;
jest.mock('../../../ui/hooks', () => ({ useKeyboardOpen: () => mockKeyboardOpen }));

import { prepareImage } from '@chatic/host-web-browser';

import { PlaceEditPage } from './PlaceEditPage';

const OWNED: Partial<MySiteView> = { id: 'p1', name: '우리 플레이스', isOwner: true };

beforeEach(() => {
    jest.clearAllMocks();
    mockPlace = OWNED;
    mockKeyboardOpen = false;
    updatePlace.mockResolvedValue(undefined);
    observeItem.mockImplementation((_id: string, cb: (item: unknown) => void) => {
        cb(mockPlace);
        return jest.fn();
    });
});

const descBox = () => screen.getByLabelText('placeEdit.descLabel');
const submit = () => screen.getByRole('button', { name: 'placeEdit.confirm' });

describe('PlaceEditPage — 소개 문구', () => {
    it('현재 소개 문구를 초기값으로 채운다', () => {
        mockPlace = { ...OWNED, desc: '개발자들이 모이는 곳' };
        render(<PlaceEditPage />);

        expect(descBox()).toHaveValue('개발자들이 모이는 곳');
    });

    it('소개가 없으면 빈 값으로 시작한다', () => {
        render(<PlaceEditPage />);

        expect(descBox()).toHaveValue('');
    });

    it('100자를 넘겨 입력할 수 없다', () => {
        render(<PlaceEditPage />);

        fireEvent.change(descBox(), { target: { value: 'ㄱ'.repeat(150) } });

        expect(descBox()).toHaveValue('ㄱ'.repeat(100));
    });

    it('소개만 고쳐도 저장 버튼이 켜진다', () => {
        render(<PlaceEditPage />);
        expect(submit()).toBeDisabled();

        fireEvent.change(descBox(), { target: { value: '새 소개' } });

        expect(submit()).toBeEnabled();
    });

    it('소개가 바뀌었을 때만 desc를 페이로드에 싣는다', async () => {
        mockPlace = { ...OWNED, desc: '기존 소개' };
        render(<PlaceEditPage />);

        fireEvent.change(descBox(), { target: { value: '바뀐 소개' } });
        fireEvent.click(submit());

        await waitFor(() => expect(updatePlace).toHaveBeenCalled());
        expect(updatePlace).toHaveBeenCalledWith({
            id: 'p1',
            name: '우리 플레이스',
            desc: '바뀐 소개',
        });
    });

    it('이름만 고치면 desc를 보내지 않는다', async () => {
        mockPlace = { ...OWNED, desc: '기존 소개' };
        render(<PlaceEditPage />);

        fireEvent.change(screen.getByLabelText(/placeEdit\.nameLabel/), { target: { value: '새 이름' } });
        fireEvent.click(submit());

        await waitFor(() => expect(updatePlace).toHaveBeenCalled());
        expect(updatePlace.mock.calls[0][0]).not.toHaveProperty('desc');
    });

    it('소개를 비우면 빈 문자열을 보낸다', async () => {
        mockPlace = { ...OWNED, desc: '기존 소개' };
        render(<PlaceEditPage />);

        fireEvent.change(descBox(), { target: { value: '' } });
        fireEvent.click(submit());

        await waitFor(() => expect(updatePlace).toHaveBeenCalled());
        expect(updatePlace.mock.calls[0][0]).toMatchObject({ desc: '' });
    });

    it('배경 재방출이 편집 중인 소개를 덮지 않는다', () => {
        mockPlace = { ...OWNED, desc: '기존 소개' };
        const { rerender } = render(<PlaceEditPage />);

        fireEvent.change(descBox(), { target: { value: '작성 중' } });
        rerender(<PlaceEditPage />);

        expect(descBox()).toHaveValue('작성 중');
    });
});

describe('PlaceEditPage — 저장 실패 기록 (ADR-0099)', () => {
    it('저장 실패를 어떤 필드가 실렸는지와 함께 error로 남긴다', async () => {
        updatePlace.mockRejectedValue(new Error('save boom'));
        render(<PlaceEditPage />);

        fireEvent.change(screen.getByLabelText(/placeEdit\.nameLabel/), { target: { value: '새 이름' } });
        fireEvent.click(submit());

        await waitFor(() => expect(mockLogger.error).toHaveBeenCalled());
        expect(mockLogger.error.mock.calls[0][0]).toBe('PLACE');
        expect(mockLogger.error.mock.calls[0][1]).toBe('place save failed');
        expect(mockLogger.error.mock.calls[0][2].data).toEqual({
            placeId: 'p1',
            descChanged: false,
            imageChanged: false,
        });
    });

    it('stays with the picked photo and the typed name when the photo cannot be uploaded', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        (prepareImage as jest.Mock).mockResolvedValue({ avatar: 'data:new', file: { file, width: 150, height: 150 } });
        updatePlace.mockRejectedValue(new Error('not uploaded'));
        render(<PlaceEditPage />);

        await act(async () => {
            fireEvent.change(screen.getByTestId('photo-album-input'), {
                target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
            });
        });
        fireEvent.change(screen.getByLabelText(/placeEdit\.nameLabel/), { target: { value: '새 이름' } });
        fireEvent.click(submit());

        await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
        expect(updatePlace).toHaveBeenCalledWith(expect.objectContaining({ avatar: { file, dataUrl: 'data:new' } }));
        expect(navigate).not.toHaveBeenCalled();
        expect(screen.getByLabelText(/placeEdit\.nameLabel/)).toHaveValue('새 이름');
        expect(document.querySelector('img')).toHaveAttribute('src', 'data:new');
    });

    it('저장이 성공하면 아무것도 남기지 않는다', async () => {
        updatePlace.mockResolvedValue(undefined);
        render(<PlaceEditPage />);

        fireEvent.change(screen.getByLabelText(/placeEdit\.nameLabel/), { target: { value: '새 이름' } });
        fireEvent.click(submit());

        await waitFor(() => expect(updatePlace).toHaveBeenCalled());
        expect(mockLogger.error).not.toHaveBeenCalled();
    });
});

describe('PlaceEditPage — photo while typing', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        render(<PlaceEditPage />);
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

    it('keeps the photo at full size and folds only its caption while the keyboard is up', () => {
        mockKeyboardOpen = true;
        render(<PlaceEditPage />);

        expect(screen.getByRole('button', { name: 'placeEdit.changeImage' })).toHaveStyle({
            width: '86px',
            height: '86px',
        });
        expect(screen.getByText('placeEdit.photoLabel').closest('[aria-hidden]')).toHaveClass('grid-rows-[0fr]');
    });
});
