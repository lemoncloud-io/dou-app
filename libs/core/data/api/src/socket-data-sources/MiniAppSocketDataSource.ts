import type {
    DomainMiniApp,
    DomainMiniAppStatus,
    MiniAppFavoriteMode,
    MiniAppInput,
    MiniAppPatch,
} from '@chatic/data-model';
import type { MiniAppSocketDomainGateway } from '../gateways';
import { refuseMiniAppSave } from '../miniAppSaveRefused';

export type MiniAppWireUse = 'on' | 'off';

export type MiniAppWireStatus = 'active' | 'inactive' | 'held';

export interface MiniAppWireView {
    id: string;
    name?: string;
    url?: string;
    state$?: { use?: MiniAppWireUse; hold?: string };
    status?: MiniAppWireStatus;
    uid?: string;
    $?: { sid?: string };
    user$?: { id?: string; name?: string };
    createdAt?: number;
    uploadId?: string;
    coverUploadId?: string;
    summary?: string;
    desc?: string;
}

export interface MiniAppWireList {
    list?: MiniAppWireView[];
    total?: number;
    page?: number;
    limit?: number;
    favoriteIds?: string[];
}

export interface MiniAppWireFavorites {
    favoriteIds?: string[];
}

interface MiniAppWireDetails {
    uploadId?: string;
    coverUploadId?: string;
    summary?: string;
    desc?: string;
}

interface MiniAppWireUpdate extends MiniAppWireDetails {
    id: string;
    name?: string;
    url?: string;
    state$?: { use: MiniAppWireUse };
}

export interface IMiniAppSocketDataSource {
    listMiniApps(): Promise<DomainMiniApp[]>;
    addMiniApp(input: MiniAppInput): Promise<DomainMiniApp>;
    updateMiniApp(id: string, patch: MiniAppPatch): Promise<DomainMiniApp>;
    removeMiniApp(id: string): Promise<void>;
    listFavoriteIds(): Promise<string[]>;
    changeFavorites(mode: MiniAppFavoriteMode, ids: string[]): Promise<string[]>;
}

const STATUSES: readonly DomainMiniAppStatus[] = ['active', 'inactive', 'held'];

const textOf = <K extends string>(key: K, value: unknown): { [key in K]?: string } =>
    typeof value === 'string' && value ? ({ [key]: value } as { [key in K]?: string }) : {};

const toDomainMiniApp = (view: MiniAppWireView): DomainMiniApp => ({
    id: view.id,
    name: view.name ?? '',
    url: view.url ?? '',
    enabled: view.state$?.use === 'on',
    status: STATUSES.includes(view.status as DomainMiniAppStatus) ? (view.status as DomainMiniAppStatus) : 'inactive',
    ...textOf('addedBy', view.uid),
    ...textOf('addedByName', view.user$?.name),
    ...textOf('addedInPlace', view.$?.sid),
    ...(typeof view.createdAt === 'number' && view.createdAt > 0 ? { createdAt: view.createdAt } : {}),
    ...textOf('uploadId', view.uploadId),
    ...textOf('coverUploadId', view.coverUploadId),
    ...textOf('summary', view.summary),
    ...textOf('description', view.desc),
});

const toWireDetails = (patch: MiniAppPatch): MiniAppWireDetails => ({
    ...(patch.uploadId === undefined ? {} : { uploadId: patch.uploadId }),
    ...(patch.coverUploadId === undefined ? {} : { coverUploadId: patch.coverUploadId }),
    ...(patch.summary === undefined ? {} : { summary: patch.summary }),
    ...(patch.description === undefined ? {} : { desc: patch.description }),
});

const favoriteIdsOf = (result: MiniAppWireFavorites | null | undefined): string[] =>
    (result?.favoriteIds ?? []).filter(id => typeof id === 'string' && !!id);

const toUse = (enabled: boolean): MiniAppWireUse => (enabled ? 'on' : 'off');

export class MiniAppSocketDataSource implements IMiniAppSocketDataSource {
    constructor(private readonly gateway: MiniAppSocketDomainGateway) {}

    async listMiniApps(): Promise<DomainMiniApp[]> {
        const result = await this.gateway.list<MiniAppWireList>();
        return (result?.list ?? []).filter(view => !!view?.id).map(toDomainMiniApp);
    }

    async addMiniApp(input: MiniAppInput): Promise<DomainMiniApp> {
        const view = await this.gateway
            .create<MiniAppWireView>({
                name: input.name,
                url: input.url,
                ...toWireDetails(input),
                ...(input.enabled === undefined ? {} : { state$: { use: toUse(input.enabled) } }),
            })
            .catch(refuseMiniAppSave);
        return toDomainMiniApp(view);
    }

    async updateMiniApp(id: string, patch: MiniAppPatch): Promise<DomainMiniApp> {
        const body: MiniAppWireUpdate = { id, ...toWireDetails(patch) };
        if (patch.name !== undefined) body.name = patch.name;
        if (patch.url !== undefined) body.url = patch.url;
        if (patch.enabled !== undefined) body.state$ = { use: toUse(patch.enabled) };
        if (Object.keys(body).length === 1) {
            throw new Error(`[MiniAppSocketDataSource] nothing to update on mini app ${id}`);
        }
        const view = await this.gateway.update<MiniAppWireView>(body).catch(refuseMiniAppSave);
        return toDomainMiniApp(view);
    }

    async removeMiniApp(id: string): Promise<void> {
        await this.gateway.delete({ id }).catch(refuseMiniAppSave);
    }

    async listFavoriteIds(): Promise<string[]> {
        return favoriteIdsOf(await this.gateway.list<MiniAppWireFavorites>({ limit: 1 }));
    }

    async changeFavorites(mode: MiniAppFavoriteMode, ids: string[]): Promise<string[]> {
        return favoriteIdsOf(await this.gateway.favorite<MiniAppWireFavorites>({ mode, ids }));
    }
}
