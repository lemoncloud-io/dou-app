import { deviceKindKey, deviceKindOf } from './deviceKind';

describe('deviceKindOf', () => {
    it.each([
        [{ kind: 'mobile', name: 'iPhone' }, 'phone'],
        [{ platform: 'ios', name: 'iPhone' }, 'phone'],
        [{ platform: 'android', name: 'Android' }, 'phone'],
        [{ platform: 'web', name: 'Safari · iPad' }, 'tablet'],
        [{ kind: 'web', name: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)' }, 'tablet'],
        [{ kind: 'desktop', name: 'macOS' }, 'desktop'],
        [{ platform: 'macos' }, 'desktop'],
        [{ platform: 'web', name: 'Chrome · macOS' }, 'web'],
        [{ kind: 'web' }, 'web'],
        [{ kind: 'cli' }, 'cli'],
        [{ platform: 'web', purpose: 'debug' }, 'cli'],
        [{ kind: '' }, 'unknown'],
        [{}, 'unknown'],
    ])('%j → %s', (device, kind) => {
        expect(deviceKindOf(device)).toBe(kind);
    });

    it('names the translation key, never the device itself', () => {
        expect(deviceKindKey({ platform: 'ios', name: 'iPhone15,2' })).toBe('pairing.devices.kind.phone');
    });
});
