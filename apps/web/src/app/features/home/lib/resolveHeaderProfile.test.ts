import { NO_AVATAR, type AvatarRef } from '@chatic/runtime-react';

import { resolveHeaderProfile } from './resolveHeaderProfile';

const inline = (src: string): AvatarRef => ({ kind: 'inline', src });

describe('resolveHeaderProfile', () => {
    it('tier 1: uses the site profile when its name or image is present', () => {
        expect(
            resolveHeaderProfile({
                siteName: 'Site Nick',
                siteAvatar: inline('site.png'),
                accountName: 'Account',
                accountAvatar: inline('acc.png'),
            })
        ).toEqual({ kind: 'site', name: 'Site Nick', avatar: inline('site.png') });
    });

    it('tier 1: site is chosen even with only an image, and does not borrow the account name', () => {
        expect(resolveHeaderProfile({ siteName: '', siteAvatar: inline('site.png'), accountName: 'Account' })).toEqual({
            kind: 'site',
            name: '',
            avatar: inline('site.png'),
        });
    });

    it('tier 2: falls back to the user account when both site fields are absent', () => {
        expect(
            resolveHeaderProfile({
                siteName: null,
                siteAvatar: undefined,
                accountName: 'Account',
                accountAvatar: inline('acc.png'),
            })
        ).toEqual({ kind: 'account', name: 'Account', avatar: inline('acc.png') });
    });

    it('tier 2: account chosen with only a name (no image)', () => {
        expect(resolveHeaderProfile({ accountName: 'Account' })).toEqual({
            kind: 'account',
            name: 'Account',
            avatar: NO_AVATAR,
        });
    });

    it('tier 3: returns the setup prompt when neither site nor account has any data', () => {
        expect(resolveHeaderProfile({})).toEqual({ kind: 'setup' });
        expect(
            resolveHeaderProfile({ siteName: '', siteAvatar: NO_AVATAR, accountName: '', accountAvatar: NO_AVATAR })
        ).toEqual({ kind: 'setup' });
    });
});
