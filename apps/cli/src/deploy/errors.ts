export type DeployStage = 'input' | 'credentials' | 'doctor' | 'find' | 'check' | 'pack' | 'upload';

export type ExitCode = 1 | 2 | 3;

export const STOP = 'Stop and tell the user:';

export class DeployError extends Error {
    constructor(
        readonly code: ExitCode,
        readonly stage: DeployStage,
        readonly reason: string,
        message: string
    ) {
        super(message);
        this.name = 'DeployError';
    }
}

export const inputError = (reason: string, message: string): DeployError =>
    new DeployError(2, 'input', reason, message);

export const unexpected = (stage: DeployStage): DeployError =>
    new DeployError(
        3,
        stage,
        'unknown-outcome',
        'unexpected error; the outcome is unknown.\nRead the receipt under .dou-deploy/ before deploying again.'
    );

const ACCESS_KEY_ID = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g;
const LONG_RUN = /[A-Za-z0-9+/=_-]{32,}/g;

export const HIDDEN = '[hidden]';

const looksLikeKey = (run: string): boolean =>
    !run.startsWith('/') && /[A-Z]/.test(run) && /[a-z]/.test(run) && /\d/.test(run);

export const hideKeys = (text: string): string =>
    text.replace(ACCESS_KEY_ID, HIDDEN).replace(LONG_RUN, run => (looksLikeKey(run) ? HIDDEN : run));
