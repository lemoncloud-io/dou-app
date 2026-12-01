import { dayNumber, toIsoDate } from '@chatic/subscription';

export const ddayOf = (target: string, now: Date): number => dayNumber(target) - dayNumber(toIsoDate(now));
