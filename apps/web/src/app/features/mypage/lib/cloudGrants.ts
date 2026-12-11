import type {
    CloudGrantApp,
    CloudGrantBody,
    CloudGrantListView,
    CloudGrantRevokeBody,
    CloudGrantRevokeView,
    CloudGrantUpdateBody,
    CloudGrantView,
} from '@chatic/http';

export type {
    CloudGrantBody,
    CloudGrantListView,
    CloudGrantRevokeBody,
    CloudGrantRevokeView,
    CloudGrantUpdateBody,
    CloudGrantView,
} from '@chatic/http';

export type GrantDays = CloudGrantBody['days'];

export interface GrantAccess {
    canCreateApps: boolean;
    apps: CloudGrantApp[];
}

export const ALL_ACCESS: GrantAccess = { canCreateApps: true, apps: [{ app: '*', perms: ['read', 'edit', 'delete'] }] };
export const EMPTY_ACCESS: GrantAccess = { canCreateApps: false, apps: [] };
const ALL_PERMS = ALL_ACCESS.apps[0].perms;
export const isAllApps = (apps?: CloudGrantApp[]): boolean =>
    apps?.length === 1 && apps[0]?.app === '*' && ALL_PERMS.every(perm => apps[0].perms.includes(perm));
export const hasAccess = (access: GrantAccess): boolean => access.canCreateApps || access.apps.length > 0;

type Translate = (key: string, opts?: Record<string, unknown>) => string;

export const appAccessLine = (t: Translate, row: CloudGrantApp): string =>
    `${row.app === '*' ? t('mypage.cloudManage.keys.access.everyApp') : row.app} · ${row.perms
        .map(perm => t(`mypage.cloudManage.keys.perm.${perm}`))
        .join(', ')}`;

export const accessLines = (
    t: Translate,
    holderIsOwner: boolean,
    access: Partial<GrantAccess>
): { createText: string; lines: string[] } => {
    if (holderIsOwner || isAllApps(access.apps)) {
        const allKey = holderIsOwner ? 'ownerAllShort' : 'allAppsShort';
        return {
            createText: t('mypage.cloudManage.keys.access.yes'),
            lines: [t(`mypage.cloudManage.keys.access.${allKey}`)],
        };
    }
    const lines = (access.apps ?? []).map(row => appAccessLine(t, row));
    return {
        createText: t(
            access.canCreateApps ? 'mypage.cloudManage.keys.access.yes' : 'mypage.cloudManage.keys.access.no'
        ),
        lines: lines.length ? lines : [t('mypage.cloudManage.keys.access.none')],
    };
};

export interface JoinedCloud {
    id: string;
    name: string;
}

export interface CloudMember {
    userId: string;
    name: string;
    role: 'owner' | 'member';
}

export interface CloudGrantsApi {
    listJoinedClouds: () => Promise<JoinedCloud[]>;
    listMembers: (cloudId: string) => Promise<CloudMember[]>;
    listGrants: (cloudId: string, opts?: { mine?: boolean }) => Promise<CloudGrantListView>;
    issueGrant: (cloudId: string, body: CloudGrantBody) => Promise<CloudGrantView>;
    updateGrant: (cloudId: string, body: CloudGrantUpdateBody) => Promise<CloudGrantView>;
    revokeGrant: (cloudId: string, body: CloudGrantRevokeBody) => Promise<CloudGrantRevokeView>;
    myUserId: string;
}
