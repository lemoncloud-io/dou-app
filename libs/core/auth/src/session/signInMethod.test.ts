import { MemoryStore } from '@chatic/storage-memory';
import { sessionStores } from '@chatic/session/store/ports';

import { signInMethod, toSignInMethod } from './signInMethod';

beforeEach(() => {
    sessionStores.configure({ secret: new MemoryStore(), plain: new MemoryStore() });
});

describe('signInMethod', () => {
    it.each(['google', 'apple', 'phone', 'email'] as const)('keeps %s until it is replaced or cleared', method => {
        signInMethod.record(method);
        expect(signInMethod.read()).toBe(method);

        signInMethod.clear();
        expect(signInMethod.read()).toBeNull();
    });

    it('tells its listeners only when the method changes', () => {
        const listener = jest.fn();
        const off = signInMethod.subscribe(listener);

        signInMethod.record('email');
        signInMethod.record('email');
        signInMethod.clear();
        off();
        signInMethod.record('phone');

        expect(listener.mock.calls).toEqual([['email'], [null]]);
    });

    it('reads a stored value it does not know as unknown', () => {
        sessionStores.of('plain').set('chatic-sign-in-method', 'kakao');
        expect(signInMethod.read()).toBeNull();
        expect(toSignInMethod('Google')).toBe('google');
        expect(toSignInMethod(undefined)).toBeNull();
    });
});
