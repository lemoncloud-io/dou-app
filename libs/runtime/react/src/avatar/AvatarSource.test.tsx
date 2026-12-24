import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { avatarOf } from '@chatic/data-model';
import { configureAvatars } from '@chatic/runtime/api/avatar';

import { AvatarSource } from './AvatarSource';

const mockReadUpload = jest.fn();
let mockVerified: string[] = [];
jest.mock('@chatic/runtime/api/data/dataCommands', () => ({
    ...jest.requireActual('@chatic/runtime/api/data/dataCommands'),
    getCloudRepositories: (cid: string) => ({
        chat: { readUpload: ({ id }: { id: string }) => mockReadUpload(cid, id) },
    }),
}));
jest.mock('../connection', () => ({ useVerifiedClouds: () => mockVerified }));

const LEGACY = 'data:image/jpeg;base64,OLD';
const picture = (uploadId: string) => avatarOf({ cid: 'cloud-a', uploadId, legacy: LEGACY });

const seen = new Map<Element, (isIntersecting: boolean) => void>();
class FakeObserver {
    private readonly targets: Element[] = [];
    constructor(private readonly tell: (entries: { isIntersecting: boolean }[]) => void) {}
    observe(target: Element) {
        this.targets.push(target);
        seen.set(target, isIntersecting => this.tell([{ isIntersecting }]));
    }
    disconnect() {
        this.targets.splice(0).forEach(target => seen.delete(target));
    }
}

const mockShown = new Map<string, string>();
const configure = () => {
    const shown = mockShown;
    shown.clear();
    configureAvatars({
        cache: {
            peek: key => shown.get(key),
            retain: () => undefined,
            release: () => undefined,
            subscribe: () => () => undefined,
            lookup: async () => null,
            put: async key => {
                shown.set(key, `blob:${key}`);
                return `blob:${key}`;
            },
            invalidate: key => void shown.delete(key),
        },
        fetch: async () =>
            ({
                ok: true,
                status: 200,
                headers: { get: () => 'image/jpeg' },
                blob: async () => new Blob(['x']),
            }) as never,
        isOnline: () => true,
        put: jest.fn(),
        fileOf: jest.fn(),
    });
};

beforeEach(() => {
    mockReadUpload.mockReset().mockResolvedValue({ status: 'stored', url: 'https://signed.example/x' });
    mockVerified = ['cloud-a'];
    configure();
});
afterEach(() => {
    configureAvatars(null);
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const Face = ({ id }: { id: string }) => (
    <AvatarSource avatar={picture(id)}>{src => <img alt={id} src={src} />}</AvatarSource>
);
const srcOf = (id: string) => screen.getByAltText(id).getAttribute('src');

describe('AvatarSource', () => {
    it('shows the old field until the uploaded image is ready', async () => {
        render(<Face id="7" />);

        expect(srcOf('7')).toBe(LEGACY);
        await waitFor(() => expect(srcOf('7')).toBe('blob:cloud-a/7/avatar'));
    });

    it('goes back to the old field when the uploaded image cannot be drawn', async () => {
        render(<Face id="7" />);
        await waitFor(() => expect(srcOf('7')).toMatch(/^blob:/));

        fireEvent.error(screen.getByAltText('7'));

        expect(srcOf('7')).toBe(LEGACY);
    });

    it('keeps the uploaded image when it was the old field that could not be drawn', async () => {
        render(<Face id="7" />);
        const image = screen.getByAltText('7');
        await waitFor(() => expect(srcOf('7')).toMatch(/^blob:/));
        image.setAttribute('src', LEGACY);

        fireEvent.error(image);

        expect(mockShown.get('cloud-a/7/avatar')).toBe('blob:cloud-a/7/avatar');
    });

    it('loads once the server connects', async () => {
        mockVerified = [];
        const { rerender } = render(<Face id="7" />);
        await act(async () => undefined);
        expect(mockReadUpload).not.toHaveBeenCalled();

        mockVerified = ['cloud-a'];
        rerender(<Face id="7" />);

        await waitFor(() => expect(srcOf('7')).toMatch(/^blob:/));
    });

    it('asks only for the members on screen, out of a hundred', async () => {
        (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
        render(
            <>
                {Array.from({ length: 100 }, (_, i) => (
                    <Face key={i} id={String(i + 1)} />
                ))}
            </>
        );
        await act(async () => undefined);
        expect(mockReadUpload).not.toHaveBeenCalled();

        act(() => seen.get(screen.getByAltText('3'))?.(true));

        await waitFor(() => expect(srcOf('3')).toMatch(/^blob:/));
        expect(mockReadUpload.mock.calls).toEqual([['cloud-a', '3']]);
    });

    it('keeps watching the element it draws after the picture replaces the placeholder', async () => {
        (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
        render(
            <AvatarSource avatar={avatarOf({ cid: 'cloud-a', uploadId: '7' })}>
                {src => (src ? <img alt="picture" src={src} /> : <i data-testid="initial" />)}
            </AvatarSource>
        );

        act(() => seen.get(screen.getByTestId('initial'))?.(true));

        const picture = await screen.findByAltText('picture');
        await waitFor(() => expect([...seen.keys()]).toEqual([picture]));
    });

    it('goes back to the old field when the caller says the image cannot be drawn', async () => {
        render(
            <AvatarSource avatar={picture('7')}>
                {(src, reject) => <button data-src={src} onClick={reject} />}
            </AvatarSource>
        );
        const drawn = () => screen.getByRole('button').getAttribute('data-src');
        await waitFor(() => expect(drawn()).toMatch(/^blob:/));

        fireEvent.click(screen.getByRole('button'));

        expect(drawn()).toBe(LEGACY);
    });
});
