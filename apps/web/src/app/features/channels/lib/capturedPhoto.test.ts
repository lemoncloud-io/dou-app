import { capturePhotoInApp } from './capturedPhoto';

const mockCapture = jest.fn();
jest.mock('@chatic/runtime-react', () => ({
    runtime: { media: { camera: { capture: (request: unknown) => mockCapture(request) } } },
}));

const asset = (over: Record<string, unknown>) => ({ assets: [{ base64: btoa('photo'), fileName: 'a.jpg', ...over }] });

it.each([
    ['image/jpg', 'image/jpeg'],
    [undefined, 'image/jpeg'],
    ['image/png', 'image/png'],
])('names a %s photo %s, the type the chat takes', async (type, expected) => {
    mockCapture.mockResolvedValueOnce(asset({ type }));

    const photo = await capturePhotoInApp();

    expect(photo).toMatchObject({ name: 'a.jpg', type: expected, size: 5 });
});

it('gives nothing when the camera was closed', async () => {
    mockCapture.mockResolvedValueOnce({ didCancel: true });

    await expect(capturePhotoInApp()).resolves.toBeNull();
});
