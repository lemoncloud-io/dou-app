import { buildInviteRedirectUrl, DEFAULT_INVITE_REDIRECT_BASE } from './buildInviteRedirectUrl';

const SHARE_LINK =
    'https://app-dev.chatic.io/s?code=invt%3A910432%3A6f9a03e5-5e28-424e-bc1f-1ebdb34631eb&api=uzjpiaey7a&stage=dev';

describe('buildInviteRedirectUrl', () => {
    it('converts a share link into the invite redirect URL (matches the documented example)', () => {
        expect(buildInviteRedirectUrl(SHARE_LINK)).toBe(
            'https://dou-dev.chatic.io/?code=invt%3A910432%3A6f9a03e5-5e28-424e-bc1f-1ebdb34631eb' +
                '&provider=invite&version=2' +
                '&_backend=https%3A%2F%2Fuzjpiaey7a.execute-api.ap-northeast-2.amazonaws.com%2Fdev'
        );
    });

    it('composes _backend from the source api id and stage', () => {
        const url = new URL(buildInviteRedirectUrl(SHARE_LINK));
        expect(url.searchParams.get('_backend')).toBe(
            'https://uzjpiaey7a.execute-api.ap-northeast-2.amazonaws.com/dev'
        );
        expect(url.searchParams.get('provider')).toBe('invite');
        expect(url.searchParams.get('version')).toBe('2');
        expect(url.searchParams.get('code')).toBe('invt:910432:6f9a03e5-5e28-424e-bc1f-1ebdb34631eb');
    });

    it('uses the editable base and normalizes a trailing slash to a single `/?`', () => {
        expect(buildInviteRedirectUrl(SHARE_LINK, 'https://app.chatic.io/')).toMatch(
            /^https:\/\/app\.chatic\.io\/\?code=/
        );
        expect(buildInviteRedirectUrl(SHARE_LINK, 'https://app.chatic.io')).toMatch(
            /^https:\/\/app\.chatic\.io\/\?code=/
        );
    });

    it('defaults the base to the current dev domain', () => {
        expect(buildInviteRedirectUrl(SHARE_LINK).startsWith(DEFAULT_INVITE_REDIRECT_BASE)).toBe(true);
    });

    it('converts a relay share link into a `relay=1` redirect with no _backend', () => {
        const url = new URL(buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=invt%3A910432%3Aabc&relay'));

        expect(url.searchParams.get('code')).toBe('invt:910432:abc');
        expect(url.searchParams.get('provider')).toBe('invite');
        expect(url.searchParams.get('version')).toBe('2');
        expect(url.searchParams.get('relay')).toBe('1');
        expect(url.searchParams.has('_backend')).toBe(false);
    });

    it('accepts a relay link with a valueless flag and without api/stage', () => {
        expect(buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&relay')).toBe(
            'https://dou-dev.chatic.io/?code=c&provider=invite&version=2&relay=1'
        );
        expect(buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&relay=')).toContain('relay=1');
    });

    it('uses a ready-made `backend` param verbatim instead of composing one', () => {
        const url = new URL(
            buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&backend=https%3A%2F%2Fapi.example.com%2Fdev')
        );

        expect(url.searchParams.get('_backend')).toBe('https://api.example.com/dev');
        expect(url.searchParams.get('code')).toBe('c');
    });

    it('prefers `backend` over api/stage when both are present', () => {
        const url = new URL(
            buildInviteRedirectUrl(
                'https://app-dev.chatic.io/s?code=c&api=uzjpiaey7a&stage=dev&backend=https%3A%2F%2Fapi.example.com%2Fdev'
            )
        );

        expect(url.searchParams.get('_backend')).toBe('https://api.example.com/dev');
    });

    it('accepts a `backend` link without api/stage', () => {
        expect(() =>
            buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&backend=https%3A%2F%2Fapi.example.com%2Fdev')
        ).not.toThrow();
    });

    it('treats a code-only link as relay — the relay server has no api/stage/backend to carry', () => {
        const url = new URL(buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=invt%3A910432%3Aabc'));

        expect(url.searchParams.get('code')).toBe('invt:910432:abc');
        expect(url.searchParams.get('relay')).toBe('1');
        expect(url.searchParams.has('_backend')).toBe(false);
    });

    it('treats a code-only link as relay even with unrelated params present', () => {
        const url = new URL(buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&utm_source=kakao'));

        expect(url.searchParams.get('relay')).toBe('1');
        expect(url.searchParams.has('_backend')).toBe(false);
    });

    describe('encoded links (/i?t=…)', () => {
        const CODE = 'invt:910432:6f9a03e5-5e28-424e-bc1f-1ebdb34631eb';
        const encodedLink = (payload: unknown, path = '/i') =>
            `https://app-dev.chatic.io${path}?t=${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;

        it.each(['/i', '/i/'])('converts a cloud link on %s to the same URL as its share link', path => {
            expect(buildInviteRedirectUrl(encodedLink({ c: CODE, a: 'uzjpiaey7a', s: 'dev' }, path))).toBe(
                buildInviteRedirectUrl(SHARE_LINK)
            );
        });

        it('converts a relay link into a `relay=1` redirect with no _backend', () => {
            const url = new URL(buildInviteRedirectUrl(encodedLink({ c: CODE, r: 1 })));

            expect(url.searchParams.get('code')).toBe(CODE);
            expect(url.searchParams.get('relay')).toBe('1');
            expect(url.searchParams.has('_backend')).toBe(false);
            expect(url.searchParams.has('t')).toBe(false);
        });

        it('leaves a cloud link without an address unmarked, as the /i route does', () => {
            expect(buildInviteRedirectUrl(encodedLink({ c: 'c' }))).toBe(
                'https://dou-dev.chatic.io/?code=c&provider=invite&version=2'
            );
        });

        it.each([
            ['no token', 'https://app-dev.chatic.io/i'],
            ['an unreadable token', 'https://app-dev.chatic.io/i?t=!!!'],
            ['a truncated token', encodedLink({ c: CODE, r: 1 }).slice(0, -10)],
            ['a payload without a code', encodedLink({ a: 'uzjpiaey7a', s: 'dev' })],
        ])('rejects %s', (_, link) => {
            expect(() => buildInviteRedirectUrl(link)).toThrow('t parameter');
        });
    });

    it('still requires code for a relay link', () => {
        expect(() => buildInviteRedirectUrl('https://app-dev.chatic.io/s?relay')).toThrow('code');
        expect(() => buildInviteRedirectUrl('https://app-dev.chatic.io/s')).toThrow('code');
    });

    it('throws a descriptive error for an invalid URL or a partial cloud address', () => {
        expect(() => buildInviteRedirectUrl('not-a-url')).toThrow('Not a valid URL.');
        expect(() => buildInviteRedirectUrl('https://app-dev.chatic.io/s?api=x&stage=dev')).toThrow('code');
        expect(() => buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&stage=dev')).toThrow('api or backend');
        expect(() => buildInviteRedirectUrl('https://app-dev.chatic.io/s?code=c&api=x')).toThrow('stage');
    });
});
