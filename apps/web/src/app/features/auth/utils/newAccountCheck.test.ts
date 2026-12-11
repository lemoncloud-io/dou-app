import { newAccountCheckFor } from './newAccountCheck';

describe('newAccountCheckFor', () => {
    it('asks about Google and Apple when this device offers them and never signed in with a phone', () => {
        expect(newAccountCheckFor({ offersSocial: true, offersQr: true, signedInWithPhoneBefore: false })).toBe(
            'social'
        );
    });

    it('offers QR instead in a browser, where Google and Apple are not available', () => {
        expect(newAccountCheckFor({ offersSocial: false, offersQr: true, signedInWithPhoneBefore: false })).toBe('qr');
    });

    it('does not ask once this device has signed in with a phone number', () => {
        expect(newAccountCheckFor({ offersSocial: true, offersQr: true, signedInWithPhoneBefore: true })).toBe('none');
    });

    it('does not ask when there is no other way to sign in', () => {
        expect(newAccountCheckFor({ offersSocial: false, offersQr: false, signedInWithPhoneBefore: false })).toBe(
            'none'
        );
    });
});
