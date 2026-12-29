import type { LinkedAccounts } from '../../../hooks/useLinkedAccounts';
import { attachRowState, attachedMethods, currentSignInMethod, primaryMethod, socialMethodOf } from './signInMethods';

const linked = (over: Partial<LinkedAccounts> = {}): LinkedAccounts => ({ phone: 'absent', social: 'absent', ...over });

describe('sign-in methods', () => {
    it('lists the social method first, then the phone', () => {
        expect(attachedMethods(linked({ social: 'linked', socialProvider: 'google', phone: 'linked' }))).toEqual([
            'google',
            'phone',
        ]);
        expect(attachedMethods(linked({ phone: 'linked' }))).toEqual(['phone']);
        expect(attachedMethods(linked())).toEqual([]);
    });

    it('reads the provider case-insensitively and ignores unknown ones', () => {
        expect(socialMethodOf(linked({ social: 'linked', socialProvider: 'Apple' }))).toBe('apple');
        expect(socialMethodOf(linked({ social: 'linked', socialProvider: 'kakao' }))).toBeNull();
        expect(primaryMethod(linked({ social: 'linked', socialProvider: 'kakao', phone: 'linked' }))).toBe('phone');
    });

    it('marks the attached phone with its last digits', () => {
        expect(attachRowState('phone', linked({ phone: 'linked', phoneHint: '1234' }), true)).toEqual({
            kind: 'attached',
            hint: '1234',
        });
        expect(attachRowState('phone', linked(), false)).toEqual({ kind: 'attachable' });
    });

    it('A3: offers no second social method next to the attached one', () => {
        const google = linked({ social: 'linked', socialProvider: 'google' });
        expect(attachRowState('google', google, true)).toEqual({ kind: 'attached' });
        expect(attachRowState('apple', google, true)).toEqual({ kind: 'otherSocial', provider: 'google' });
    });

    it('A4: says a social method is added in the phone app when this host cannot sign in with it', () => {
        expect(attachRowState('google', linked(), false)).toEqual({ kind: 'mobileOnly' });
        expect(attachRowState('google', linked(), true)).toEqual({ kind: 'attachable' });
    });
});

describe('attachedMethods', () => {
    it('counts the phone an account was registered with, even when no link state names it', () => {
        expect(
            attachedMethods({ phone: 'unknown', social: 'linked', socialProvider: 'google', registeredWith: 'phone' })
        ).toEqual(['google', 'phone']);
    });
});

describe('currentSignInMethod', () => {
    const phoneOnly = { phone: 'linked', social: 'absent' } as const;

    it.each(['google', 'apple', 'phone', 'email'] as const)(
        'keeps the recorded %s over the attached methods',
        method => {
            expect(currentSignInMethod(method, phoneOnly)).toBe(method);
        }
    );

    it('falls back to the first attached method when nothing was recorded', () => {
        expect(currentSignInMethod(null, phoneOnly)).toBe('phone');
        expect(currentSignInMethod(null, { phone: 'linked', social: 'linked', socialProvider: 'apple' })).toBe('apple');
    });

    it('knows nothing when nothing was recorded or attached', () => {
        expect(currentSignInMethod(null, { phone: 'absent', social: 'absent' })).toBeNull();
    });
});
