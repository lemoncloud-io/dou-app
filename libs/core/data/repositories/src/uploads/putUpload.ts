import type { UploadCompleteInput } from '@lemoncloud/chatic-sockets-lib';
import type { PutResult, UploadPutTarget } from '@chatic/data-model';

export type UploadFailure = NonNullable<UploadCompleteInput['list'][number]['failure']>;

export interface PutUploadSteps {
    target(): UploadPutTarget | undefined;
    put(target: UploadPutTarget): Promise<PutResult>;
    reissue(): Promise<boolean>;
    wait(ms: number): Promise<void>;
}

const NETWORK_RETRY_DELAYS_MS: readonly number[] = [1000, 3000];

const STORAGE_CODE_BY_STATUS: Record<number, UploadFailure['code']> = {
    400: 'invalid',
    403: 'expired',
    404: 'not-found',
    409: 'conflict',
    413: 'too-large',
    415: 'unsupported',
};

export const defaultWait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export const errorName = (error: unknown) => (error instanceof Error ? error.name : typeof error);

export const isPutSuccess = (result: PutResult) =>
    result.kind === 'responded' && ((result.httpStatus >= 200 && result.httpStatus < 300) || result.httpStatus === 412);

export const describePutResult = (result: PutResult) =>
    result.kind === 'responded' ? { httpStatus: result.httpStatus } : { noResponse: result.reason };

export const putFailureOf = (result: PutResult | null): UploadFailure => {
    if (!result) return { source: 'api', code: 'unknown', message: 'no transfer issued' };
    return result.kind === 'responded'
        ? {
              source: 'storage',
              code: STORAGE_CODE_BY_STATUS[result.httpStatus] ?? 'unknown',
              status: result.httpStatus,
              ...(result.providerCode ? { reason: result.providerCode } : {}),
          }
        : { source: 'client', code: result.reason === 'network' ? 'network' : 'unknown', reason: result.reason };
};

const safePut = async (steps: PutUploadSteps, target: UploadPutTarget): Promise<PutResult> => {
    try {
        return await steps.put(target);
    } catch {
        return { kind: 'no-response', reason: 'system' };
    }
};

export const putUpload = async (steps: PutUploadSteps): Promise<PutResult | null> => {
    let networkRetries = 0;
    for (;;) {
        const target = steps.target();
        if (!target) return null;
        const result = await safePut(steps, target);
        if (isPutSuccess(result)) return result;
        if (result.kind === 'responded' && result.httpStatus === 403 && (await steps.reissue())) continue;
        if (
            result.kind === 'no-response' &&
            result.reason === 'network' &&
            networkRetries < NETWORK_RETRY_DELAYS_MS.length
        ) {
            await steps.wait(NETWORK_RETRY_DELAYS_MS[networkRetries++]);
            continue;
        }
        return result;
    }
};
