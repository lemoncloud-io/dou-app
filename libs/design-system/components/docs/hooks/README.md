# Hooks

## `useInviteCountdown(expiredAt, { tick })`

The time left on an invite link, as `{ days, hours, minutes, seconds, isExpired, isImminent }`, or `null`
with no expiry. Both apps' invite screens read it: the web accept card, waiting page and 1:1 invite strip,
and the desktop waiting dialog.

- **Rounded up.** `00:00:00` is reserved for an expired link, so 400 ms left reads one second.
- **Imminent at ten minutes or less**, compared in milliseconds, so 10:00 is imminent and 10:01 is not.
- **The tick follows what the caller prints.** Each timer lands where the shown value next changes, so a
  late timer cannot freeze and then jump, and nothing is scheduled after expiry.

| `tick`                | Interval                                         | Caller                                    |
| --------------------- | ------------------------------------------------ | ----------------------------------------- |
| `second` (default)    | every second                                     | web waiting page, web 1:1 invite strip    |
| `minuteUntilImminent` | every minute, then every second at ten minutes   | web accept card (words, then a clock)     |
| `minuteWhileDays`     | on the minute while days remain, then by seconds | desktop waiting dialog (days, hours, min) |

The two minute modes fire at different instants: `minuteUntilImminent` lands as the shown minute
changes, `minuteWhileDays` on the whole minute of the time left. Each keeps the timing its screen had
before the two app copies were merged.

Formatting is not here. The web `HH : mm : ss` clock (`formatCountdownClock`) is used by web screens only,
so it stays in `apps/web`; desktop prints the parts through its own locale strings.

## `useOtpExpiryCountdown(expiredAt?)`

The seconds left on a phone verification code, as `{ secondsLeft, isExpired }`, or `null` with no expiry.
The web and desktop phone verification screens read it.

- **Rounded down,** so the last second reads `0` and expired at the same time.
- Ticks every second and stops at expiry; a new `expiredAt` (a resent code) restarts it.
