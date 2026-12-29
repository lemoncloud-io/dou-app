import type { LinkedAccounts } from '../../../hooks/useLinkedAccounts';

export type SignInMethod = 'google' | 'apple' | 'phone';

const SOCIAL: readonly SignInMethod[] = ['google', 'apple'];

export const socialMethodOf = (linked: LinkedAccounts): SignInMethod | null => {
    if (linked.social !== 'linked') return null;
    const provider = linked.socialProvider?.toLowerCase();
    return SOCIAL.find(method => method === provider) ?? null;
};

const isPhoneAttached = (linked: LinkedAccounts): boolean =>
    linked.phone === 'linked' || linked.registeredWith === 'phone';

export const attachedMethods = (linked: LinkedAccounts): SignInMethod[] => {
    const social = socialMethodOf(linked);
    return [...(social ? [social] : []), ...(isPhoneAttached(linked) ? (['phone'] as const) : [])];
};

export const primaryMethod = (linked: LinkedAccounts): SignInMethod | null => attachedMethods(linked)[0] ?? null;

export type CurrentSignInMethod = SignInMethod | 'email';

export const currentSignInMethod = (
    recorded: CurrentSignInMethod | null,
    linked: LinkedAccounts
): CurrentSignInMethod | null => recorded ?? primaryMethod(linked);

export type AttachRowState =
    | { kind: 'attached'; hint?: string }
    | { kind: 'attachable' }
    | { kind: 'otherSocial'; provider: SignInMethod }
    | { kind: 'registeredSocial' }
    | { kind: 'mobileOnly' };

export const attachRowState = (
    method: SignInMethod,
    linked: LinkedAccounts,
    canSignInWithProvider: boolean
): AttachRowState => {
    if (method === 'phone') {
        return isPhoneAttached(linked) ? { kind: 'attached', hint: linked.phoneHint } : { kind: 'attachable' };
    }
    const social = socialMethodOf(linked);
    if (social === method) return { kind: 'attached' };
    if (social) return { kind: 'otherSocial', provider: social };
    if (linked.social === 'linked') return { kind: 'attached' };
    if (linked.registeredWith === 'social') return { kind: 'registeredSocial' };
    return canSignInWithProvider ? { kind: 'attachable' } : { kind: 'mobileOnly' };
};
