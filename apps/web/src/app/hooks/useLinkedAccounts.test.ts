import { renderHook } from '@testing-library/react';

import { useLinkedAccounts } from './useLinkedAccounts';

let mockMe: Record<string, unknown> | null = null;
const refresh = jest.fn();

jest.mock('./useMyUser', () => ({ useAccountProfile: () => ({ me: mockMe, isLoaded: true, refresh }) }));

const read = (me: Record<string, unknown> | null) => {
    mockMe = me;
    return renderHook(() => useLinkedAccounts()).result.current;
};

describe('useLinkedAccounts', () => {
    it('reads a profile without link$ as unknown, loaded or not', () => {
        expect(read({ id: 'u' })).toMatchObject({ phone: 'unknown', social: 'unknown', isProfileLoaded: true });
    });

    it('reads the filled slot as linked and the empty one as absent', () => {
        expect(read({ id: 'u', account$: { stereo: 'email' }, link$: { phone: { hint: '1234' } } })).toMatchObject({
            phone: 'linked',
            phoneHint: '1234',
            social: 'absent',
        });
    });

    it.each([
        ['social', { phone: {} }, { phone: 'linked', social: 'unknown', registeredWith: 'social' }],
        ['hash', { social: { provider: 'google' } }, { phone: 'unknown', social: 'linked', registeredWith: 'phone' }],
        ['phone', { social: { provider: 'google' } }, { phone: 'unknown', social: 'linked', registeredWith: 'phone' }],
    ])('never calls the method an account was registered with (%s) absent', (stereo, link$, expected) => {
        expect(read({ id: 'u', account$: { stereo }, link$ })).toMatchObject(expected);
    });
});
