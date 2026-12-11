export const REJECTION_PREFIX = 'unhandled rejection, dou keeps running';

const SOCKET_REQUEST_ERROR = /^\d{3} [A-Z][A-Z ]* - /;

export interface RejectionTarget {
    on(event: 'unhandledRejection', listener: (reason: unknown) => void): unknown;
}

export const isSocketRequestError = (reason: unknown): reason is Error =>
    reason instanceof Error && SOCKET_REQUEST_ERROR.test(reason.message);

export const keepAliveOnRejection = (
    target: RejectionTarget = process,
    log: (line: string) => void = line => process.stderr.write(`${line}\n`)
): void => {
    target.on('unhandledRejection', reason => {
        if (!isSocketRequestError(reason)) throw reason;
        log(`${REJECTION_PREFIX}: ${reason.message}`);
    });
};

keepAliveOnRejection();
