import { resetRuntimeInstance } from '../runtimeInstance';
import { foregroundPlatform } from './foreground';

describe('foregroundPlatform', () => {
    const load = () => {
        resetRuntimeInstance();
        return { foregroundPlatform };
    };

    it('throws when read before the entry point configured it — there is no default', () => {
        expect(() => load().foregroundPlatform.ports()).toThrow(/createRuntime/);
    });

    it('hands back the signal it was last configured with', () => {
        const { foregroundPlatform } = load();
        const first = { read: () => true, subscribe: () => () => undefined };
        const second = { read: () => false, subscribe: () => () => undefined };

        foregroundPlatform.configure(first);
        foregroundPlatform.configure(second);

        expect(foregroundPlatform.ports()).toBe(second);
    });
});
