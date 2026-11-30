import { formatClockTime, formatHourMinute, formatListTime, formatShortDate } from './localeDate';

describe('formatListTime', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date(2026, 9, 13, 15, 0));
    });
    afterEach(() => jest.useRealTimers());

    it('gives the clock time for something that happened today', () => {
        const ms = new Date(2026, 9, 13, 9, 5).getTime();
        expect(formatListTime(ms)).toBe(formatClockTime(ms));
    });

    it('gives the short date for anything before today', () => {
        const ms = new Date(2026, 9, 12, 23, 59).getTime();
        expect(formatListTime(ms)).toBe(formatShortDate(ms));
    });

    it('gives nothing for a missing time', () => {
        expect(formatListTime(undefined)).toBe('');
    });
});

describe('formatHourMinute', () => {
    it('prints a 24h input on the locale clock, like the snooze label', () => {
        expect(formatHourMinute('22:00')).toBe(formatClockTime(new Date(2026, 9, 13, 22, 0).getTime()));
        expect(formatHourMinute('07:00')).toBe(formatClockTime(new Date(2026, 9, 13, 7, 0).getTime()));
    });

    it('hands a malformed input back untouched', () => {
        expect(formatHourMinute('bad')).toBe('bad');
        expect(formatHourMinute('25:00')).toBe('25:00');
    });
});
