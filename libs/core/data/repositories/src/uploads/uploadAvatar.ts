import { logger } from '@chatic/logger';
import type { UploadCompleteInput, UploadStartInput } from '@lemoncloud/chatic-sockets-lib';
import type {
    CheckedUploadCompleteResult,
    PresignedUploadStartResult,
    PutResult,
    UploadPutTarget,
} from '@chatic/data-model';

import { defaultWait, describePutResult, errorName, isPutSuccess, putFailureOf, putUpload } from './putUpload';

export interface AvatarUploadFile {
    readonly name: string;
    readonly type: string;
    readonly size: number;
}

export interface UploadAvatarPorts<F extends AvatarUploadFile = File> {
    start(input: UploadStartInput): Promise<PresignedUploadStartResult>;
    complete(input: UploadCompleteInput): Promise<CheckedUploadCompleteResult>;
    put(target: UploadPutTarget, file: F, label: string): Promise<PutResult>;
}

export type UploadAvatarResult =
    | { status: 'stored'; uploadId: string }
    | { status: 'unsupported' }
    | { status: 'failed'; error?: unknown };

export interface UploadAvatarOptions {
    log?: (message: string, data?: Record<string, unknown>) => void;
    wait?: (ms: number) => Promise<void>;
}

export const uploadAvatar = async <F extends AvatarUploadFile>(
    file: F,
    ports: UploadAvatarPorts<F>,
    options: UploadAvatarOptions = {}
): Promise<UploadAvatarResult> => {
    const log = options.log ?? ((message, data) => logger.info('UPLOAD', message, data));
    const intent = { name: file.name, contentType: file.type, contentSize: file.size, isPublic: true };

    try {
        const ticket = (await ports.start({ list: [intent] })).list[0];
        const id = ticket?.upload.id;
        if (!ticket || ticket.upload.status === 'failed' || !id) {
            log('avatar upload: refused at start');
            return { status: 'failed' };
        }
        if (ticket.upload.isPublic !== true) {
            log('avatar upload: the server does not know public uploads');
            return { status: 'unsupported' };
        }

        let transfer = ticket.transfer;
        let reissued = false;
        const result = await putUpload({
            target: () => transfer,
            put: target => ports.put(target, file, 'avatar'),
            reissue: async () => {
                if (reissued) return false;
                reissued = true;
                try {
                    transfer = (await ports.start({ list: [{ ...intent, id }] })).list[0]?.transfer;
                    return !!transfer;
                } catch (error) {
                    log('avatar upload: re-issue failed', { error: errorName(error) });
                    return false;
                }
            },
            wait: options.wait ?? defaultWait,
        });

        if (!result || !isPutSuccess(result)) {
            log('avatar upload: failed', result ? describePutResult(result) : { noTransfer: true });
            await ports.complete({ list: [{ id, failure: putFailureOf(result) }] });
            return { status: 'failed' };
        }

        const completed = await ports.complete({ list: [{ id }] });
        const isStored = completed.list.some(upload => upload.id === id && upload.status === 'stored');
        return isStored ? { status: 'stored', uploadId: id } : { status: 'failed' };
    } catch (error) {
        log('avatar upload: socket operation failed', { error: errorName(error) });
        return { status: 'failed', error };
    }
};
