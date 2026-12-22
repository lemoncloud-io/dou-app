import type { UploadDirectTransfer } from '@lemoncloud/chatic-socials-api';

export type UploadPutTarget = Pick<UploadDirectTransfer, 'url' | 'headers'>;

export interface ShellFileRef {
    readonly uri: string;
    readonly name: string;
    readonly type: string;
    readonly size: number;
    readonly kind: 'video' | 'file';
    readonly needsExport?: boolean;
}

export type PutResult =
    | { kind: 'responded'; httpStatus: number; providerCode?: string }
    | { kind: 'no-response'; reason: 'network' | 'source' | 'system' };

export type PutProgress = (sentBytes: number) => void;

export type PutPort = (
    target: UploadPutTarget,
    file: File,
    label: string,
    onProgress?: PutProgress,
    signal?: AbortSignal
) => Promise<PutResult>;

export type ShellFilePutPort = (
    target: UploadPutTarget,
    file: ShellFileRef,
    label: string,
    onProgress?: PutProgress
) => Promise<PutResult>;
