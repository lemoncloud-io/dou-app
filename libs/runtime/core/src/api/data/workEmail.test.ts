import { isValidWorkEmail } from './workEmail';

describe('isValidWorkEmail', () => {
    it.each(['', '   ', 'kim@company.com', ' kim@company.com ', 'a.b+c@mail.company.co.kr'])('accepts %p', value => {
        expect(isValidWorkEmail(value)).toBe(true);
    });

    it.each(['kim', 'kim@company', 'kim@.com', 'kim@company..com', 'kim lee@company.com', 'a@b@c.com'])(
        'refuses %p',
        value => {
            expect(isValidWorkEmail(value)).toBe(false);
        }
    );

    it('refuses an address longer than the server stores', () => {
        const domain = '@company.com';
        expect(isValidWorkEmail('a'.repeat(254 - domain.length) + domain)).toBe(true);
        expect(isValidWorkEmail('a'.repeat(255 - domain.length) + domain)).toBe(false);
    });
});
