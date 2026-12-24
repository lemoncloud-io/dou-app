import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { PhotoField, type PhotoFieldProps } from './PhotoField';

const toast = jest.fn();
let mockCameraPermission: { request: jest.Mock } | null = null;

jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        media: {
            get cameraPermission() {
                return mockCameraPermission;
            },
        },
    },
}));

const prepare = prepareImage as jest.Mock;

const renderField = (over: Partial<PhotoFieldProps> = {}) => {
    const props: PhotoFieldProps = {
        value: '',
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
    mockCameraPermission = null;
});

describe('PhotoField', () => {
    it('opens a sheet with album and camera, and no remove while there is no photo', async () => {
        renderField();

        openSheet();

        expect(await screen.findByRole('button', { name: 'photoSheet.album' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'photoSheet.camera' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'photoSheet.remove' })).not.toBeInTheDocument();
    });

    it('offers remove once there is a photo, and clears it with an empty string', async () => {
        const { onChange } = renderField({ value: 'data:img' });

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.remove' }));

        expect(onChange).toHaveBeenCalledWith('');
    });

    it('keeps remove out when the screen cannot clear the photo', async () => {
        renderField({ value: 'data:img', removable: false });

        openSheet();

        expect(await screen.findByRole('button', { name: 'photoSheet.album' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'photoSheet.remove' })).not.toBeInTheDocument();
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

    it('says so instead of opening the camera when the permission is refused', async () => {
        mockCameraPermission = { request: jest.fn().mockResolvedValue('DENIED') };
        renderField();
        const cameraClick = jest.spyOn(cameraInput(), 'click');

        openSheet();
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.camera' }));

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'photoSheet.cameraRefused', variant: 'destructive' })
        );
        expect(cameraClick).not.toHaveBeenCalled();
    });

    it('hands over the resized picture, and reports a picture over 10 MB without resizing it', async () => {
        prepare.mockResolvedValue({ avatar: 'data:small' });
        const { onChange, onError } = renderField();

        await act(async () => {
            fireEvent.change(albumInput(), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
        });
        expect(onChange).toHaveBeenCalledWith('data:small');

        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
        fireEvent.change(albumInput(), { target: { files: [big] } });
        expect(onError).toHaveBeenCalledTimes(1);
        expect(prepare).toHaveBeenCalledTimes(1);
    });

    it('is a plain picture when read-only', () => {
        renderField({ readOnly: true });

        expect(screen.queryByRole('button', { name: 'photo' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('photo-album-input')).not.toBeInTheDocument();
    });
});
