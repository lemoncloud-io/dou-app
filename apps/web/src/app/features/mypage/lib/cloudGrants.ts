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
export const isAllApps = (apps?: CloudGrantApp[]): boolean => apps?.length === 1 && apps[0]?.app === '*';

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
