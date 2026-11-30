import { act, cleanup, renderHook } from '@testing-library/react';

import { useInviteCountdown } from './useInviteCountdown';

const SECOND = 1_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const OPTIONS = { tick: 'minuteWhileDays' } as const;

describe("useInviteCountdown — tick: 'minuteWhileDays' (the desktop waiting dialog)", () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    });
    afterEach(() => {
        cleanup();
        jest.useRealTimers();
    });

    it('returns null when there is no expiry', () => {
        const { result } = renderHook(() => useInviteCountdown(undefined, OPTIONS));

        expect(result.current).toBeNull();
    });

    it('breaks a future expiry into days and hours', () => {
        const { result } = renderHook(() => useInviteCountdown(Date.now() + 2 * DAY + HOUR, OPTIONS));

        expect(result.current).toMatchObject({ days: 2, hours: 1, isExpired: false, isImminent: false });
    });

    it('flags an expiry ten minutes out as imminent', () => {
        const { result } = renderHook(() => useInviteCountdown(Date.now() + 9 * MINUTE, OPTIONS));

        expect(result.current).toMatchObject({ isExpired: false, isImminent: true });
    });

    it('settles expired and stops ticking', () => {
        const { result } = renderHook(() => useInviteCountdown(Date.now() - SECOND, OPTIONS));

        expect(result.current).toMatchObject({ isExpired: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
        expect(jest.getTimerCount()).toBe(0);
    });

    it('clears its tick on unmount', () => {
        const { unmount } = renderHook(() => useInviteCountdown(Date.now() + MINUTE, OPTIONS));

        expect(jest.getTimerCount()).toBe(1);
        unmount();
        expect(jest.getTimerCount()).toBe(0);
    });

    it('ticks on the minute boundary while days remain', () => {
        const expiredAt = Date.now() + 2 * DAY + 5 * MINUTE + 30 * SECOND;
        const { result } = renderHook(() => useInviteCountdown(expiredAt, OPTIONS));
        expect(result.current).toMatchObject({ days: 2, minutes: 5, seconds: 30 });

        act(() => {
            jest.advanceTimersByTime(29 * SECOND);
        });
        expect(result.current).toMatchObject({ minutes: 5, seconds: 30 });

        act(() => {
            jest.advanceTimersByTime(SECOND);
        });
        expect(result.current).toMatchObject({ days: 2, minutes: 5, seconds: 0 });
    });

    it('ticks by the second once under a day', () => {
        const expiredAt = Date.now() + 3 * HOUR + 5 * SECOND;
        const { result } = renderHook(() => useInviteCountdown(expiredAt, OPTIONS));

        act(() => {
            jest.advanceTimersByTime(SECOND);
        });

        expect(result.current).toMatchObject({ hours: 3, seconds: 4 });
    });
});
