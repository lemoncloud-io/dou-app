import { formatPairingCode, formatRemaining, normalizePairingCode } from './pairingCode';

describe('formatPairingCode', () => {
    it('splits eight digits into two groups of four with the separator the screen shows', () => {
        expect(formatPairingCode('07344168', '-')).toBe('0734-4168');
        expect(formatPairingCode('07344168', ' ')).toBe('0734 4168');
    });

    it('leaves a partial code as typed', () => {
        expect(formatPairingCode('0734', '-')).toBe('0734');
        expect(formatPairingCode('', '-')).toBe('');
    });
});

describe('formatRemaining', () => {
    it.each([
        [180_000, '3:00'],
        [125_000, '2:05'],
        [61_500, '1:02'],
        [9_000, '0:09'],
        [400, '0:01'],
        [-5_000, '0:00'],
    ])('shows %i ms as %s', (ms, text) => {
        expect(formatRemaining(ms)).toBe(text);
    });
});

describe('normalizePairingCode', () => {
    it('keeps the digits of a code pasted with a hyphen or spaces', () => {
        expect(normalizePairingCode('0734-4168')).toBe('07344168');
        expect(normalizePairingCode(' 0734 4168 ')).toBe('07344168');
    });

    it('keeps at most eight digits', () => {
        expect(normalizePairingCode('0734416899')).toBe('07344168');
    });

    it('drops anything that is not a digit', () => {
        expect(normalizePairingCode('ab12')).toBe('12');
    });
});
