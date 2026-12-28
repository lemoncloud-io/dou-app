const STAGGER_MS = 35;
const STAGGER_LIMIT = 11;

export const ENTER =
    'duration-300 ease-out animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-backwards motion-reduce:animate-none';

export const POP =
    'duration-300 ease-out animate-in fade-in-0 zoom-in-90 fill-mode-backwards motion-reduce:animate-none';

export const NOTE_IN = 'duration-200 ease-out animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none';

export const PRESS =
    'transition-transform duration-150 ease-out active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100';

export const enterDelay = (index: number) => ({
    animationDelay: `${Math.min(index, STAGGER_LIMIT) * STAGGER_MS}ms`,
});
