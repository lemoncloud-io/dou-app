import { useEffect, useState } from 'react';

const IMMINENT_MINUTES = 10;
const MINUTE_MS = 60_000;
const SECOND_MS = 1_000;

export interface InviteCountdown {
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
    isExpired: boolean;
    isImminent: boolean;
}

export type InviteCountdownTick = 'second' | 'minuteUntilImminent' | 'minuteWhileDays';

export interface InviteCountdownOptions {
    tick?: InviteCountdownTick;
}

const compute = (expiredAt: number): InviteCountdown => {
    const remaining = Math.max(0, expiredAt - Date.now());
    const totalSeconds = Math.ceil(remaining / SECOND_MS);
    const totalMinutes = Math.floor(totalSeconds / 60);
    return {
        days: Math.floor(totalMinutes / (60 * 24)),
        hours: Math.floor((totalMinutes % (60 * 24)) / 60),
        minutes: totalMinutes % 60,
        seconds: totalSeconds % 60,
        isExpired: remaining <= 0,
        isImminent: remaining > 0 && remaining <= IMMINENT_MINUTES * MINUTE_MS,
    };
};

const nextDelay = (tick: InviteCountdownTick, remaining: number, current: InviteCountdown): number => {
    if (tick === 'minuteUntilImminent' && !current.isImminent) {
        return Math.min((remaining + SECOND_MS) % MINUTE_MS || MINUTE_MS, remaining - IMMINENT_MINUTES * MINUTE_MS);
    }
    if (tick === 'minuteWhileDays' && current.days > 0) {
        return remaining % MINUTE_MS || MINUTE_MS;
    }
    return remaining % SECOND_MS || SECOND_MS;
};

export const useInviteCountdown = (
    expiredAt?: number,
    { tick = 'second' }: InviteCountdownOptions = {}
): InviteCountdown | null => {
    const [countdown, setCountdown] = useState<InviteCountdown | null>(() => (expiredAt ? compute(expiredAt) : null));

    useEffect(() => {
        if (!expiredAt) {
            setCountdown(null);
            return;
        }

        let timer: ReturnType<typeof setTimeout>;
        const schedule = () => {
            const next = compute(expiredAt);
            setCountdown(next);
            if (next.isExpired) return;

            timer = setTimeout(schedule, nextDelay(tick, expiredAt - Date.now(), next));
        };
        schedule();

        return () => clearTimeout(timer);
    }, [expiredAt, tick]);

    return countdown;
};
