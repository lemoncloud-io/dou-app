export type DomainMiniAppStatus = 'active' | 'inactive' | 'held';

export interface DomainMiniApp {
    id: string;
    name: string;
    url: string;
    enabled: boolean;
    status: DomainMiniAppStatus;
    addedBy?: string;
    uploadId?: string;
    coverUploadId?: string;
    summary?: string;
    description?: string;
}

export interface MiniAppInput {
    name: string;
    url: string;
    enabled?: boolean;
    uploadId?: string;
    coverUploadId?: string;
    summary?: string;
    description?: string;
}

export type MiniAppPatch = Partial<MiniAppInput>;
