import { fireEvent, render, screen } from '@testing-library/react';

import { PhotoCropScreen, type PhotoCropScreenProps } from './PhotoCropScreen';

const photo = { src: 'blob:photo', width: 4000, height: 3000 };

const props = (overrides: Partial<PhotoCropScreenProps> = {}): PhotoCropScreenProps => ({
    photo,
    aspect: '1:1',
    title: 'Crop thumbnail',
    hint: 'Shown at 1:1',
    cancelLabel: 'Cancel',
    doneLabel: 'Done',
    onCancel: jest.fn(),
    onDone: jest.fn(),
    ...overrides,
});

describe('PhotoCropScreen', () => {
    it('is closed without a photo', () => {
        render(<PhotoCropScreen {...props({ photo: null })} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('starts on the widest centred crop of its ratio and hands it back', () => {
        const onDone = jest.fn();
        render(<PhotoCropScreen {...props({ onDone })} />);

        expect(screen.getByRole('dialog', { name: 'Crop thumbnail' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));

        expect(onDone).toHaveBeenCalledWith(
            expect.objectContaining({ aspect: '1:1', crop: { x: 0.125, y: 0, width: 0.75, height: 1 } })
        );
    });

    it('takes no press while busy', () => {
        const onCancel = jest.fn();
        render(<PhotoCropScreen {...props({ busy: true, onCancel })} />);
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

        expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
        expect(onCancel).not.toHaveBeenCalled();
    });
});
