import { IDENTITY_PHOTO_EDIT, setPhotoEditAspect } from '@chatic/design-system-patterns-mobile';

import { bakeMiniAppImage, MINI_APP_IMAGE_MAX_BYTES } from './bakeMiniAppImage';

const mockSize = { width: 4000, height: 3000 };
jest.mock('@chatic/host-web-browser', () => ({
    ...jest.requireActual('@chatic/host-web-browser'),
    decodeImage: async () => ({ image: {}, ...mockSize }),
}));

const source = new File(['x'], 'photo.png', { type: 'image/png' });
let sizes: number[] = [];
let drawn: { width: number; height: number }[] = [];
let qualities: (number | undefined)[] = [];

beforeEach(() => {
    sizes = [];
    drawn = [];
    qualities = [];
    Object.assign(mockSize, { width: 4000, height: 3000 });
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        drawn.push({ width: this.width, height: this.height });
        return { fillRect: jest.fn(), setTransform: jest.fn(), drawImage: jest.fn() } as never;
    });
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type, quality) => {
        qualities.push(quality as number);
        const blob = new Blob(['y'], { type });
        Object.defineProperty(blob, 'size', { value: sizes.shift() ?? 1000 });
        done(blob);
    });
});
afterEach(() => jest.restoreAllMocks());

const bake = (slot: 'thumbnail' | 'cover') =>
    bakeMiniAppImage(
        source,
        setPhotoEditAspect(IDENTITY_PHOTO_EDIT, slot === 'cover' ? '16:9' : '1:1', mockSize),
        slot
    );

describe('bakeMiniAppImage', () => {
    it('brings each image down to its size, as a JPEG', async () => {
        const thumbnail = await bake('thumbnail');
        await bake('cover');

        expect(drawn).toEqual([
            { width: 512, height: 512 },
            { width: 1280, height: 720 },
        ]);
        expect(thumbnail).toMatchObject({ name: 'photo-thumbnail.jpg', type: 'image/jpeg' });
    });

    it('never enlarges a small photo', async () => {
        Object.assign(mockSize, { width: 300, height: 200 });
        await bake('thumbnail');

        expect(drawn).toEqual([{ width: 200, height: 200 }]);
    });

    it('lowers the quality until the image is within the limit, and gives up past the last', async () => {
        sizes = [MINI_APP_IMAGE_MAX_BYTES + 1, MINI_APP_IMAGE_MAX_BYTES];
        await expect(bake('cover')).resolves.not.toBeNull();
        expect(qualities).toEqual([0.9, 0.8]);

        sizes = Array(10).fill(MINI_APP_IMAGE_MAX_BYTES + 1);
        await expect(bake('cover')).resolves.toBeNull();
    });
});
