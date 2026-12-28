import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { usePickImage } from './usePickImage';

const mockPrepareAvatar = jest.fn();
jest.mock('../utils/prepareAvatar', () => ({
    prepareAvatar: (...args: unknown[]) => mockPrepareAvatar(...args),
}));
jest.mock('@chatic/logger', () => ({ logger: { warn: jest.fn() } }));
jest.mock('../features/permissions/hooks/usePermissionGate', () => ({
    usePermissionGate: () => ({ start: jest.fn() }),
}));

const onPicked = jest.fn();
const onError = jest.fn();

const Picker = () => {
    const { inputProps } = usePickImage({ onPicked, onError });
    return <input data-testid="album" {...inputProps} />;
};

const photo = (name = 'photo.png') => new File(['x'], name, { type: 'image/png' });

const renderPicker = () => {
    render(<Picker />);
    const input = screen.getByTestId('album') as HTMLInputElement;
    const cleared = jest.fn();
    Object.defineProperty(input, 'value', { configurable: true, get: () => '', set: cleared });
    const pick = (file: File) => fireEvent.change(input, { target: { files: [file] } });
    return { input, cleared, pick };
};

describe('usePickImage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrepareAvatar.mockReset();
    });

    it('keeps the input until the picked file has been read, then clears it', async () => {
        const avatar = { file: photo(), dataUrl: 'data:image/png;base64,AAA' };
        let finishRead: (value: typeof avatar) => void = () => undefined;
        mockPrepareAvatar.mockReturnValue(new Promise(resolve => (finishRead = resolve)));
        const { cleared, pick } = renderPicker();

        pick(photo());
        expect(mockPrepareAvatar).toHaveBeenCalledTimes(1);
        expect(cleared).not.toHaveBeenCalled();

        await act(async () => finishRead(avatar));
        expect(onPicked).toHaveBeenCalledWith(avatar);
        expect(cleared).toHaveBeenCalledWith('');
    });

    it('clears the input after a failed read, so the same file can be picked again', async () => {
        let failRead: (error: Error) => void = () => undefined;
        mockPrepareAvatar.mockReturnValue(new Promise((_, reject) => (failRead = reject)));
        const { cleared, pick } = renderPicker();

        pick(photo());
        expect(cleared).not.toHaveBeenCalled();

        await act(async () => failRead(new Error('decode')));
        expect(onError.mock.calls).toEqual([['unreadable']]);
        expect(cleared).toHaveBeenCalledWith('');
    });

    it('clears the input when the file is over the size limit', async () => {
        const { cleared, pick } = renderPicker();
        const big = photo();
        Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });

        pick(big);

        await waitFor(() => expect(cleared).toHaveBeenCalledWith(''));
        expect(onError.mock.calls).toEqual([['tooLarge']]);
        expect(mockPrepareAvatar).not.toHaveBeenCalled();
    });

    it('clears the input when the same file is picked again during the read, which fires no change', async () => {
        let failRead: (error: Error) => void = () => undefined;
        mockPrepareAvatar.mockReturnValue(new Promise((_, reject) => (failRead = reject)));
        const { input, cleared, pick } = renderPicker();

        pick(photo());
        Object.defineProperty(input, 'files', { configurable: true, value: [photo()] });
        await act(async () => failRead(new Error('decode')));

        expect(cleared).toHaveBeenCalledWith('');
    });

    it('stays quiet about a failed read once a newer photo was picked', async () => {
        let failRead: (error: Error) => void = () => undefined;
        mockPrepareAvatar.mockReturnValue(new Promise((_, reject) => (failRead = reject)));
        const { pick } = renderPicker();
        const big = photo('big.png');
        Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });

        pick(photo('first.png'));
        pick(big);
        await act(async () => failRead(new Error('decode')));

        expect(onError.mock.calls).toEqual([['tooLarge']]);
    });

    it('leaves a newer pick in the input when an earlier read ends', async () => {
        const reads: (() => void)[] = [];
        mockPrepareAvatar.mockImplementation(
            (file: File) => new Promise(resolve => reads.push(() => resolve({ file, dataUrl: 'data:,' })))
        );
        const { cleared, pick } = renderPicker();

        pick(photo('first.png'));
        pick(photo('second.png'));

        await act(async () => reads[0]());
        expect(cleared).not.toHaveBeenCalled();

        await act(async () => reads[1]());
        expect(cleared).toHaveBeenCalledTimes(1);
    });
});
