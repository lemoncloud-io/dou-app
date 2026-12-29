export const readHistoryIndex = (): number | null => {
    if (typeof window === 'undefined') return null;
    const state = window.history.state as { idx?: unknown } | null;
    return typeof state?.idx === 'number' ? state.idx : null;
};

export const canGoBackInApp = (): boolean => (readHistoryIndex() ?? 0) - rewindsInFlight > 0;

export const isRewindInFlight = (): boolean => rewindsInFlight > 0;

const REWIND_LANDING_LIMIT_MS = 1000;

let rewindsInFlight = 0;
let forgetRewinds: ReturnType<typeof setTimeout> | undefined;

const onRewindLanded = () => {
    rewindsInFlight = Math.max(0, rewindsInFlight - 1);
    if (rewindsInFlight === 0) stopTrackingRewinds();
};

const stopTrackingRewinds = () => {
    rewindsInFlight = 0;
    clearTimeout(forgetRewinds);
    window.removeEventListener('popstate', onRewindLanded);
};

export const noteRewindStarted = (): void => {
    if (rewindsInFlight === 0) window.addEventListener('popstate', onRewindLanded);
    rewindsInFlight += 1;
    clearTimeout(forgetRewinds);
    forgetRewinds = setTimeout(stopTrackingRewinds, REWIND_LANDING_LIMIT_MS);
};

let appRewindTarget: number | null = null;
let forgetAppRewind: ReturnType<typeof setTimeout> | undefined;

export const isAppRewindLanding = (): boolean => appRewindTarget !== null && readHistoryIndex() === appRewindTarget;

const clearAppRewind = () => {
    appRewindTarget = null;
    clearTimeout(forgetAppRewind);
    window.removeEventListener('popstate', onAppRewindPop);
};

const onAppRewindPop = () => {
    if (isAppRewindLanding()) clearAppRewind();
};

export const noteAppRewindStarted = (steps: number): void => {
    clearAppRewind();
    const index = readHistoryIndex();
    if (index === null) return;
    appRewindTarget = index - steps;
    window.addEventListener('popstate', onAppRewindPop);
    forgetAppRewind = setTimeout(clearAppRewind, REWIND_LANDING_LIMIT_MS);
};

let evictionLanding = false;

export const isEvictionLanding = (): boolean => evictionLanding;

export const noteEvictionLanding = (landing: boolean): void => {
    evictionLanding = landing;
};
