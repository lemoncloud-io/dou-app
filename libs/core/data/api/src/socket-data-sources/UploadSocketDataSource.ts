import type { UploadCompleteInput, UploadReadInput, UploadStartInput } from '@lemoncloud/chatic-sockets-lib';
import type { CheckedUploadCompleteResult, PresignedUploadStartResult, ReadableUpload } from '@chatic/data-model';
import { parseUploadCompleteResult, parseUploadReadResult, parseUploadStartResult } from '@chatic/data-model';
import type { UploadSocketDomainGateway } from '../gateways';

export type { UploadCompleteInput, UploadReadInput, UploadStartInput };

export interface IUploadSocketDataSource {
    start(payload: UploadStartInput): Promise<PresignedUploadStartResult>;
    complete(payload: UploadCompleteInput): Promise<CheckedUploadCompleteResult>;
    read(payload: UploadReadInput): Promise<ReadableUpload>;
}

export class UploadSocketDataSource implements IUploadSocketDataSource {
    constructor(private readonly gateway: UploadSocketDomainGateway) {}

    public async start(payload: UploadStartInput): Promise<PresignedUploadStartResult> {
        return parseUploadStartResult(await this.gateway.start<unknown>(payload));
    }

    public async complete(payload: UploadCompleteInput): Promise<CheckedUploadCompleteResult> {
        return parseUploadCompleteResult(await this.gateway.complete<unknown>(payload));
    }

    public async read(payload: UploadReadInput): Promise<ReadableUpload> {
        return parseUploadReadResult(await this.gateway.read<unknown>(payload));
    }
}
