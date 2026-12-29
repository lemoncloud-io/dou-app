import { useAccountProfile } from './useMyUser';

export type LinkedState = 'linked' | 'absent' | 'unknown';

export type LinkedKind = 'phone' | 'social';

export interface LinkedAccounts {
    phone: LinkedState;
    social: LinkedState;
    phoneHint?: string;
    socialProvider?: string;
    registeredWith?: LinkedKind;
}

export type LinkedAccountsRead = LinkedAccounts & { isProfileLoaded: boolean; refresh: () => void };

const REGISTERED_WITH: Record<string, LinkedKind | undefined> = { social: 'social', hash: 'phone', phone: 'phone' };

export const useLinkedAccounts = (): LinkedAccountsRead => {
    const { me, isLoaded: isProfileLoaded, refresh } = useAccountProfile();
    const registeredWith = REGISTERED_WITH[me?.account$?.stereo ?? ''];
    const read = { registeredWith, isProfileLoaded, refresh };

    if (!me?.link$) return { phone: 'unknown', social: 'unknown', ...read };

    const { phone, social } = me.link$;
    const missing = (kind: LinkedKind): LinkedState => (registeredWith === kind ? 'unknown' : 'absent');
    return {
        phone: phone ? 'linked' : missing('phone'),
        social: social ? 'linked' : missing('social'),
        phoneHint: phone?.hint,
        socialProvider: social?.provider,
        ...read,
    };
};
