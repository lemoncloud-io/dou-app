import '@testing-library/jest-dom';

import type { ReactNode } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { PhotoField, type PhotoFieldProps } from './PhotoField';

const toast = jest.fn();
type Start = { onReady?: (answer: string) => void; alternative?: { label: string; run?: () => void } };
const mockStart = jest.fn<Promise<void>, [Start]>();

jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../../features/permissions/hooks/usePermissionGate', () => ({
    usePermissionGate: (kind: string) => ({ start: (options: Start) => mockStart(kind === 'CAMERA' ? options : {}) }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    ...jest.requireActual('@chatic/runtime'),
    runtime: {
        avatar: {
            AvatarSource: ({
                avatar,
                children,
            }: {
                avatar?: { kind: string; src?: string };
                children: (src?: string) => ReactNode;
            }) => children(avatar?.src),
        },
    },
}));

const prepare = prepareImage as jest.Mock;

const renderField = (over: Partial<PhotoFieldProps> = {}) => {
    const props: PhotoFieldProps = {
        change: undefined,
        onChange: jest.fn(),
        onError: jest.fn(),
        selectLabel: 'photo',
        ...over,
    };
    render(<PhotoField {...props} />);
    return props;
};

const openSheet = () => fireEvent.click(screen.getByRole('button', { name: 'photo' }));
const albumInput = () => screen.getByTestId('photo-album-input') as HTMLInputElement;
const cameraInput = () => screen.getByTestId('photo-camera-input') as HTMLInputElement;

beforeEach(() => {
    jest.clearAllMocks();
    mockStart.mockImplementation(async ({ onReady }) => onReady?.('granted'));
});

describe('PhotoField', () => {
    it('opens a sheet with album and camera, and no remove while there is no photo', async () => {
        renderField();

        openSheet();

        expect(await screen.findByRole('button', { name: 'photoSheet.album' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'photoSheet.camera' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'photoSheet.remove' })).not.toBeInTheDocument();
    });

    it('offers remove for the saved photo, and asks for it to be cleared', async () => {
        const { onChange } = renderField({ current: { kind: 'inline', src: 'data:img' } });

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.remove' }));

        expect(onChange).toHaveBeenCalledWith(null);
    });

    it('drops a photo that was only picked, leaving nothing to save', async () => {
        const { onChange } = renderField({ change: { file: new File(['x'], 'a.jpg'), dataUrl: 'data:new' } });

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.remove' }));

        expect(onChange).toHaveBeenCalledWith(undefined);
    });

    it('offers no remove once the saved photo is marked for clearing', async () => {
        renderField({ change: null, current: { kind: 'inline', src: 'data:img' } });

        openSheet();

        expect(await screen.findByRole('button', { name: 'photoSheet.album' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'photoSheet.remove' })).not.toBeInTheDocument();
        expect(document.querySelector('img')).toBeNull();
    });

    it('opens the album input from the album row and the capturing input from the camera row', async () => {
        renderField();
        const albumClick = jest.spyOn(albumInput(), 'click');
        const cameraClick = jest.spyOn(cameraInput(), 'click');

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.album' }));
        expect(albumClick).toHaveBeenCalledTimes(1);

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.camera' }));
        expect(cameraClick).toHaveBeenCalledTimes(1);
        expect(cameraInput()).toHaveAttribute('capture', 'environment');
    });

    const tapCamera = async () => {
        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.camera' }));
        return mockStart.mock.calls[0][0];
    };

    it('leaves the camera shut while the permission is explained, and offers the album there instead', async () => {
        mockStart.mockResolvedValue(undefined);
        renderField();
        const cameraClick = jest.spyOn(cameraInput(), 'click');
        const albumClick = jest.spyOn(albumInput(), 'click');

        const { alternative } = await tapCamera();

        expect(cameraClick).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
        expect(alternative?.label).toBe('photoSheet.album');
        alternative?.run?.();
        expect(albumClick).toHaveBeenCalledTimes(1);
    });

    it('asks for another tap when the permission came after the tap had worn off', async () => {
        mockStart.mockResolvedValue(undefined);
        renderField();
        const cameraClick = jest.spyOn(cameraInput(), 'click');
        const { onReady } = await tapCamera();

        const later = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
        onReady?.('granted');
        later.mockRestore();

        expect(cameraClick).not.toHaveBeenCalled();
        expect(toast).toHaveBeenCalledWith({ title: 'photoSheet.tapAgain' });
    });

    it('hands over the resized picture, and reports a picture over 10 MB without resizing it', async () => {
        const file = new File(['y'], 'small.jpg', { type: 'image/jpeg' });
        prepare.mockResolvedValue({ avatar: 'data:small', file: { file, width: 150, height: 150 } });
        const onError = jest.fn();
        const { onChange } = renderField({ onError });

        await act(async () => {
            fireEvent.change(albumInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
        });
        expect(onChange).toHaveBeenCalledWith({ file, dataUrl: 'data:small' });

        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
        fireEvent.change(albumInput(), { target: { files: [big] } });
        expect(onError.mock.calls).toEqual([['tooLarge']]);
        expect(prepare).toHaveBeenCalledTimes(1);
    });

    it('is a plain picture when read-only', () => {
        renderField({ readOnly: true });

        expect(screen.queryByRole('button', { name: 'photo' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('photo-album-input')).not.toBeInTheDocument();
    });
});
