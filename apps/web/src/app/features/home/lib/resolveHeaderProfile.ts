import { hasAvatar, NO_AVATAR, type AvatarRef } from '@chatic/runtime-react';

export interface HeaderProfileInput {
    siteName?: string | null;
    siteAvatar?: AvatarRef;
    accountName?: string | null;
    accountAvatar?: AvatarRef;
}

export type HeaderProfile = { kind: 'site' | 'account'; name: string; avatar: AvatarRef } | { kind: 'setup' };

export const resolveHeaderProfile = (input: HeaderProfileInput): HeaderProfile => {
    const { siteName, siteAvatar, accountName, accountAvatar } = input;

    if (siteName || hasAvatar(siteAvatar)) {
        return { kind: 'site', name: siteName ?? '', avatar: siteAvatar ?? NO_AVATAR };
    }
    if (accountName || hasAvatar(accountAvatar)) {
        return { kind: 'account', name: accountName ?? '', avatar: accountAvatar ?? NO_AVATAR };
    }
    return { kind: 'setup' };
};
