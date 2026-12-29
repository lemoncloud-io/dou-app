import { checkMiniAppLink, checkMiniAppUrl, MINI_APP_LINK_NAME_MAX } from './miniAppLinks';

describe('checkMiniAppLink', () => {
    it('accepts a named https page', () => {
        expect(checkMiniAppLink(' Carrot ', ' https://carrot.example/#download ')).toBeNull();
    });

    it('asks for a name', () => {
        expect(checkMiniAppLink('   ', 'https://carrot.example/')).toBe('nameMissing');
    });

    it('counts the name on characters, so an emoji counts once', () => {
        expect(checkMiniAppLink('🥕'.repeat(MINI_APP_LINK_NAME_MAX), 'https://carrot.example/')).toBeNull();
        expect(checkMiniAppLink('a'.repeat(MINI_APP_LINK_NAME_MAX + 1), 'https://carrot.example/')).toBe('nameTooLong');
    });

    it.each([['http://carrot.example/'], ['https://carrot.example:8443/'], ['https://user@carrot.example/'], ['']])(
        'refuses %j, which the shell would not open',
        url => {
            expect(checkMiniAppLink('Carrot', url)).toBe('invalidUrl');
        }
    );

    it.each([['https://apps.chatic.io/'], ['https://apps.chatic.io/other'], ['https://APPS-DEV.chatic.io/x?y=1']])(
        'refuses the hub host %j, whose page would be told the owner and the list',
        url => {
            expect(checkMiniAppLink('Hub', url)).toBe('hubUrl');
        }
    );

    it('accepts a reviewed page one label under the hub', () => {
        expect(checkMiniAppLink('Carrot', 'https://carrot.apps.chatic.io/')).toBeNull();
    });
});

describe('checkMiniAppUrl', () => {
    it('accepts an https page, spaces around it trimmed', () => {
        expect(checkMiniAppUrl(' https://shop.example/app ')).toBeNull();
    });

    it.each([['http://shop.example/'], ['https://shop.example:8443/'], ['']])(
        'refuses %j, which the shell would not open',
        url => {
            expect(checkMiniAppUrl(url)).toBe('invalidUrl');
        }
    );

    it('refuses an address on the hub hosts', () => {
        expect(checkMiniAppUrl('https://apps.chatic.io/other')).toBe('hubUrl');
    });
});
