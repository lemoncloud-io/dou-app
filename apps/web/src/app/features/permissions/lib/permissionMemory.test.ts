import { readRefused, readResume, rememberResume, RESUME_WINDOW_MS, takeResume } from './permissionMemory';

const mockSaved = new Map<string, unknown>();
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        settings: {
            get: (key: string) => mockSaved.get(key),
            set: (key: string, value: unknown) => {
                mockSaved.set(key, value);
                return { ok: true };
            },
        },
    })
);
beforeEach(() => mockSaved.clear());

it('hands the kept place back once, within its window', () => {
    rememberResume('CAMERA', '/channels/c1/room', 1_000);
    expect(takeResume(1_000 + RESUME_WINDOW_MS)).toEqual({ kind: 'CAMERA', path: '/channels/c1/room', at: 1_000 });
    expect(takeResume(1_000 + RESUME_WINDOW_MS)).toBeNull();

    rememberResume('CAMERA', '/channels/c1/room', 1_000);
    expect(takeResume(1_001 + RESUME_WINDOW_MS)).toBeNull();
});

it('reads nothing from a value it did not write', () => {
    expect(readResume({ kind: 'CAMERA', path: 'https://elsewhere.example', at: 1 })).toBeNull();
    expect(readResume({ kind: 'BLUETOOTH', path: '/', at: 1 })).toBeNull();
    expect(readResume(undefined)).toBeNull();
    expect(readRefused({ CAMERA: true, MICROPHONE: 'yes', other: true })).toEqual({ CAMERA: true });
    expect(readRefused(null)).toEqual({});
});
