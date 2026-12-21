const KEY = 'dou-studio-deploy';

const EMPTY = { cloudId: '', grantId: '', awsProfile: '', folder: '', project: '', stage: 'dev' };

export const DEPLOY_STAGES = ['dev', 'prod'];

const storage = () => {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
};

export const readDraft = profile => {
    try {
        const saved = JSON.parse(storage()?.getItem(`${KEY}:${profile}`) || '{}');
        const draft = { ...EMPTY, ...(saved && typeof saved === 'object' ? saved : {}) };
        if (!DEPLOY_STAGES.includes(draft.stage)) draft.stage = 'dev';
        return draft;
    } catch {
        return { ...EMPTY };
    }
};

export const saveDraft = (profile, change) => {
    const next = { ...readDraft(profile), ...change };
    try {
        storage()?.setItem(`${KEY}:${profile}`, JSON.stringify(next));
    } catch {
        return next;
    }
    return next;
};

export const miniApp = (invoke, method, params = {}) => invoke('agent_mini_app', { method, params });

export const errorCode = error => {
    const text = String(error?.message ?? error ?? '');
    const match = /^([a-z_]+): /.exec(text);
    return match ? match[1] : null;
};
