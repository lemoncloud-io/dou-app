export type DomainMiniAppStatus = 'active' | 'inactive' | 'held';

export interface DomainMiniApp {
    id: string;
    name: string;
    url: string;
    enabled: boolean;
    status: DomainMiniAppStatus;
    addedBy?: string;
    addedByName?: string;
    addedInPlace?: string;
    createdAt?: number;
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

export type MiniAppFavoriteMode = 'add' | 'remove';

export type MiniAppPatch = Partial<MiniAppInput>;
