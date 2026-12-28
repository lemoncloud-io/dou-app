import { runtime } from '@chatic/runtime-react';
import { MOTION_DURATION_MS } from '@chatic/design-system-patterns-mobile';

import { haptics } from '../../../bridge/haptics';
import { permissionGrants } from '../../../bridge/permissionGrants';
import {
    usePermissionStore,
    type PermissionAlternative,
    type PermissionGuide,
    type PermissionGuideVariant,
    type PermissionReady,
} from '../stores/usePermissionStore';
import {
    isUsable,
    stepAfter,
    stepBefore,
    type AnswerStep,
    type KnownPermissionStatus,
    type PermissionKind,
} from './permissionDecision';
import { clearResume, noteUsable, rememberRefusal, rememberResume, wasRefused } from './permissionMemory';

export const GRANTED_HOLD_MS = 600;

export interface PermissionStartOptions {
    onReady?: (answer: PermissionReady) => void;
    opensBeneath?: boolean;
    alternative?: PermissionAlternative;
}

const { getState, setState } = usePermissionStore;

let guideSeq = 0;
let starting = false;
let asking = false;
let leftForSettings = false;
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let onRefused: (kind: PermissionKind) => void = () => undefined;

export const setRefusalNotice = (notice: (kind: PermissionKind) => void): void => {
    onRefused = notice;
};

const keepStatus = (kind: PermissionKind, status: KnownPermissionStatus | null): void => {
    if (getState().statuses[kind] === status) return;
    setState(state => ({ statuses: { ...state.statuses, [kind]: status } }));
};

export const readPermission = async (kind: PermissionKind): Promise<KnownPermissionStatus | null> => {
    const permissions = runtime.appShell.permissions;
    const status = permissions ? await permissions.status(kind).catch(() => null) : null;
    keepStatus(kind, status);
    if (isUsable(status)) noteUsable(kind);
    return status;
};

const ask = async (kind: PermissionKind): Promise<AnswerStep> => {
    asking = true;
    try {
        const answer = (await runtime.appShell.permissions?.request(kind).catch(() => null)) ?? null;
        const step = stepAfter(answer, runtime.appShell.permissions?.asksOnce === true);
        if (step === 'run') {
            noteUsable(kind);
            permissionGrants.announce(kind);
        } else if (step !== 'unknown') {
            rememberRefusal(kind);
        }
        await readPermission(kind);
        return step;
    } finally {
        asking = false;
    }
};

export const openSettingsFor = (kind: PermissionKind): void => {
    leftForSettings = true;
    if (!isUsable(getState().statuses[kind])) rememberResume(kind, window.location.pathname);
    runtime.appShell.systemSettings?.open(kind === 'NOTIFICATIONS' ? 'notifications' : 'app');
};

export const showPermissionGuide = (
    kind: PermissionKind,
    variant: PermissionGuideVariant,
    { onReady, opensBeneath = false, alternative }: PermissionStartOptions = {}
): void => {
    clearTimeout(holdTimer);
    leftForSettings = false;
    guideSeq += 1;
    setState({
        guide: { id: guideSeq, kind, variant, phase: 'open', opensBeneath, alternative, onReady },
        isGuideOpen: true,
    });
};

export const startWithPermission = async (
    kind: PermissionKind,
    options: PermissionStartOptions = {}
): Promise<void> => {
    if (starting || asking || getState().isGuideOpen) return;
    if (!runtime.appShell.permissions) {
        options.onReady?.('unknown');
        return;
    }
    starting = true;
    try {
        const status = await readPermission(kind);
        const before = stepBefore(status, wasRefused(kind));
        if (before === 'run' || (before === 'unknown' && kind !== 'CAMERA')) {
            options.onReady?.(before === 'run' ? 'granted' : 'unknown');
            return;
        }
        if (before === 'unavailable') {
            onRefused(kind);
            return;
        }
        if (before === 'askAgain' || before === 'settings') {
            showPermissionGuide(kind, before === 'askAgain' ? 'ask' : 'settings', options);
            return;
        }
        const after = await ask(kind);
        if (after === 'run' || after === 'unknown') options.onReady?.(after === 'run' ? 'granted' : 'unknown');
        else if (after === 'settings' || status === null) showPermissionGuide(kind, 'settings', options);
        else onRefused(kind);
    } finally {
        starting = false;
    }
};

export const mayReadSilently = async (kind: PermissionKind): Promise<boolean> => {
    const status = await readPermission(kind);
    return status !== 'DENIED' && status !== 'BLOCKED';
};

export const noteRefusal = async (kind: PermissionKind): Promise<void> => {
    rememberRefusal(kind);
    await readPermission(kind);
};

export const reportRefusal = async (kind: PermissionKind, options: PermissionStartOptions = {}): Promise<boolean> => {
    if (getState().isGuideOpen) return true;
    const known = getState().statuses[kind];
    const wasAsked = known === 'DENIED' && !wasRefused(kind);
    rememberRefusal(kind);
    const status = await readPermission(kind);
    if (isUsable(status)) return false;
    if (status === 'UNAVAILABLE' || (wasAsked && status !== null)) {
        onRefused(kind);
        return true;
    }
    showPermissionGuide(kind, stepBefore(status, true) === 'askAgain' ? 'ask' : 'settings', options);
    return true;
};

export const turnOnPermission = async (kind: PermissionKind, alternative?: PermissionAlternative): Promise<void> => {
    if (starting || asking) return;
    starting = true;
    try {
        const status = await readPermission(kind);
        if (status !== 'DENIED') {
            openSettingsFor(kind);
            return;
        }
        const step = await ask(kind);
        if (step === 'settings') showPermissionGuide(kind, 'settings', { alternative });
        else if (step === 'justRefused') onRefused(kind);
    } finally {
        starting = false;
    }
};

const updateGuide = (patch: Partial<PermissionGuide>): void =>
    setState(state => (state.guide ? { guide: { ...state.guide, ...patch } } : state));

export const closePermissionGuide = (): void => {
    clearTimeout(holdTimer);
    setState({ isGuideOpen: false });
};

export const dropPermissionGuide = (): void => {
    if (!getState().isGuideOpen) return;
    updateGuide({ onReady: undefined });
    closePermissionGuide();
};

const celebrate = (): void => {
    const { guide, isGuideOpen } = getState();
    if (!guide || !isGuideOpen || guide.phase === 'granted') return;
    updateGuide({ phase: 'granted' });
    haptics.play('success');
    if (guide.opensBeneath) guide.onReady?.('granted');
    holdTimer = setTimeout(closePermissionGuide, MOTION_DURATION_MS.base + GRANTED_HOLD_MS);
};

export const confirmPermissionGuide = async (): Promise<void> => {
    const { guide, isGuideOpen } = getState();
    if (!guide || !isGuideOpen || guide.phase === 'granted' || asking) return;
    if (guide.variant === 'settings') {
        openSettingsFor(guide.kind);
        return;
    }
    const step = await ask(guide.kind);
    if (getState().guide?.id !== guide.id) return;
    if (step === 'run') celebrate();
    else if (step === 'settings') updateGuide({ variant: 'settings' });
    else {
        closePermissionGuide();
        if (step === 'justRefused') onRefused(guide.kind);
    }
};

export const takeAlternative = (): void => {
    const { guide, isGuideOpen } = getState();
    if (!guide || !isGuideOpen || guide.phase === 'granted') return;
    closePermissionGuide();
    guide.alternative?.run?.();
};

export const permissionGuideClosed = (): void => {
    const { guide, isGuideOpen } = getState();
    if (!guide || isGuideOpen) return;
    setState({ guide: null });
    if (guide.phase === 'granted' && !guide.opensBeneath) guide.onReady?.('granted');
};

export const appReturned = async (): Promise<void> => {
    const isBackFromSettings = leftForSettings;
    leftForSettings = false;
    if (isBackFromSettings) clearResume();
    const { statuses, guide, isGuideOpen } = getState();
    const kinds = new Set(Object.keys(statuses) as PermissionKind[]);
    if (guide && isGuideOpen) kinds.add(guide.kind);
    await Promise.all(
        [...kinds].map(async kind => {
            const before = statuses[kind];
            const status = await readPermission(kind);
            const isGuided = isGuideOpen && guide?.kind === kind && getState().guide?.id === guide.id;
            if (isUsable(status)) {
                if (!isUsable(before)) permissionGrants.announce(kind);
                if (isGuided && !asking) celebrate();
            } else if (isGuided && status === null && isBackFromSettings) closePermissionGuide();
        })
    );
};
