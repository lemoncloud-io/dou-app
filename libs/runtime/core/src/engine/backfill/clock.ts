import type { BackfillClock } from './types';

export const systemClock: BackfillClock = {
    now: () => Date.now(),
    sleep: (ms, signal) =>
        new Promise(resolve => {
            if (signal.aborted || ms <= 0) {
                resolve();
                return;
            }
            const finish = () => {
                clearTimeout(timer);
                signal.removeEventListener('abort', finish);
                resolve();
            };
            const timer = setTimeout(finish, ms);
            signal.addEventListener('abort', finish);
        }),
};
