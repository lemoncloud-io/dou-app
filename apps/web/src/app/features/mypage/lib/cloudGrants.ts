import type {
    CloudGrantApp,
    CloudGrantBody,
    CloudGrantListView,
    CloudGrantPerm,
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
export type AppPerm = CloudGrantPerm;
export type GrantAppPerm = CloudGrantApp;
export const APP_PERMS: AppPerm[] = ['read', 'edit', 'delete'];

export interface GrantAccess {
    canCreateApps: boolean;
    apps: GrantAppPerm[];
}

export const ALL_ACCESS: GrantAccess = { canCreateApps: true, apps: [{ app: '*', perms: [...APP_PERMS] }] };
export const isAllApps = (apps?: GrantAppPerm[]): boolean => apps?.length === 1 && apps[0]?.app === '*';

export interface CloudApp {
    name: string;
    ownerId?: string;
    createdAt: number;
}

export interface JoinedCloud {
    id: string;
    name: string;
    isOwner: boolean;
}

export interface CloudMember {
    userId: string;
    name: string;
    role: 'owner' | 'member';
    joinedAt: number;
}

export interface CloudGrantsApi {
    listJoinedClouds: () => Promise<JoinedCloud[]>;
    listMembers: (cloudId: string) => Promise<CloudMember[]>;
    listGrants: (cloudId: string, opts?: { mine?: boolean }) => Promise<CloudGrantListView>;
    listApps?: (cloudId: string) => Promise<CloudApp[]>;
    issueGrant: (cloudId: string, body: CloudGrantBody) => Promise<CloudGrantView>;
    updateGrant: (cloudId: string, body: CloudGrantUpdateBody) => Promise<CloudGrantView>;
    revokeGrant: (cloudId: string, body: CloudGrantRevokeBody) => Promise<CloudGrantRevokeView>;
    myUserId: string;
}
