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
