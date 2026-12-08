import { buildFictionalTakenCheck, pickFictionalPhone, toNationalFictional } from './useQuickInvite';

describe('pickFictionalPhone', () => {
    it('stays inside the fictional +1 202-555-01xx range', () => {
        for (const r of [0, 0.25, 0.5, 0.999]) {
            expect(
                pickFictionalPhone(
                    () => false,
                    () => r
                )
            ).toMatch(/^\+120255501\d\d$/);
        }
    });

    it('skips numbers this device already invited', () => {
        const taken = new Set(['+12025550100', '+12025550101']);

        expect(
            pickFictionalPhone(
                p => taken.has(p),
                () => 0
            )
        ).toBe('+12025550102');
    });

    it('wraps around past the end of the range', () => {
        expect(
            pickFictionalPhone(
                p => p === '+12025550199',
                () => 0.999
            )
        ).toBe('+12025550100');
    });

    it('returns null when every number is taken', () => {
        expect(
            pickFictionalPhone(
                () => true,
                () => 0.5
            )
        ).toBeNull();
    });
});

describe('toNationalFictional', () => {
    it('drops the +1 country code', () => {
        expect(toNationalFictional('+12025550142')).toBe('2025550142');
    });
});

describe('buildFictionalTakenCheck', () => {
    const noLog = () => undefined;

    it('treats a number with a live invite on the server as taken, even with no local log', () => {
        const isTaken = buildFictionalTakenCheck([{ id: 'a', state: 'pending', phone: '***-0142' }], noLog);

        expect(isTaken('+12025550142')).toBe(true);
        expect(isTaken('+12025550143')).toBe(false);
    });

    it('reads last4 when the row carries no phone', () => {
        const isTaken = buildFictionalTakenCheck([{ id: 'a', state: 'pending', last4: '0142' }], noLog);

        expect(isTaken('+12025550142')).toBe(true);
    });

    it('frees a logged number once its invite is spent', () => {
        const isTaken = buildFictionalTakenCheck([{ id: 'a', state: 'expired' }], () => ({ inviteId: 'a' }));

        expect(isTaken('+12025550142')).toBe(false);
    });

    it('keeps a logged number taken while its invite is pending or not loaded yet', () => {
        expect(
            buildFictionalTakenCheck([{ id: 'a', state: 'pending' }], () => ({ inviteId: 'a' }))('+12025550142')
        ).toBe(true);
        expect(buildFictionalTakenCheck([], () => ({ inviteId: 'a' }))('+12025550142')).toBe(true);
    });

    it('frees a dismissed pending row', () => {
        const isTaken = buildFictionalTakenCheck([{ id: 'a', state: 'pending', dismissedAt: 1 }], () => ({
            inviteId: 'a',
        }));

        expect(isTaken('+12025550142')).toBe(false);
    });
});
