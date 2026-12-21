import type { ListResult } from '@lemoncloud/chatic-backend-api/dist/types/core-types';
import type { CloudBody, CloudVerifyEmailBody, CloudVerifyEmailView, CloudView } from '@lemoncloud/chatic-backend-api';
import type { HttpGatewayExecutor } from './types';

export type RelayCloudView = CloudView & { miniAppUrl?: string };
export type RelayCloudBody = CloudBody & { miniAppUrl?: string };

export type GrantKind = 'session' | 'login' | 'key';
export type GrantStatus = 'active' | 'expired' | 'revoked';
export type CloudGrantPerm = 'read' | 'edit' | 'delete';
export interface CloudGrantApp {
    app: string;
    perms: CloudGrantPerm[];
}
export interface CloudGrantView {
    id: string;
    name?: string;
    kind: GrantKind;
    profile: string;
    sessionName: string;
    userId: string;
    cloudId: string;
    workspaceId: string;
    issuedBy?: string;
    issuedByRole?: 'owner' | 'admin';
    issuedAt: number;
    expiresAt?: number;
    revokedAt?: number;
    usedAt?: number;
    status: GrantStatus;
    region: string;
    user$?: { id: string; name?: string; nick?: string };
    canCreateApps?: boolean;
    apps?: CloudGrantApp[];
}
export interface CloudGrantPolicyView {
    enabled: boolean;
    maxActive: number;
    active: number;
    useLimitPerHour: number;
    keySeconds: number;
    days: (number | null)[];
    kinds: GrantKind[];
    profiles: string[];
    updatedAt?: number;
    updatedBy?: string;
}
export interface CloudGrantListView {
    cloudId: string;
    policy$: CloudGrantPolicyView;
    list: CloudGrantView[];
    total: number;
}
export interface CloudGrantRevokeView extends CloudGrantListView {
    revoked: string[];
}
export interface CloudGrantBody {
    userId: string;
    days: 7 | 90 | null;
    name?: string;
    canCreateApps: boolean;
    apps: CloudGrantApp[];
}
export interface CloudGrantUpdateBody {
    grantId: string;
    canCreateApps: boolean;
    apps: CloudGrantApp[];
}
export interface CloudGrantRevokeBody {
    grantId?: string;
    all?: 1;
}
export interface SealJwk {
    kty: 'EC';
    crv: 'P-256';
    x: string;
    y: string;
}
export interface SealRequest {
    v: 1;
    jwk: SealJwk;
}
export interface SealedBox {
    v: 1;
    alg: 'ECDH-P256+HKDF-SHA256+A256GCM';
    epk: SealJwk;
    iv: string;
    ct: string;
    tag: string;
}
export interface CloudGrantKeyBody {
    grantId: string;
    seal$: SealRequest;
    seconds?: number;
}
export interface CloudGrantKeyView {
    cloudId: string;
    grant$: CloudGrantView;
    region: string;
    expiresAt: number;
    sealed$: SealedBox;
}
export interface CloudMemberUserView {
    id: string;
    name?: string;
    nick?: string;
    isOwner: boolean;
    joinedAt?: number;
}

export interface CloudHttpGateway {
    get(cloudId: string): Promise<RelayCloudView>;
    list(params?: Record<string, unknown>): Promise<ListResult<CloudView>>;
    update(cloudId: string, body: RelayCloudBody): Promise<RelayCloudView>;
    make(body: CloudBody, params?: Record<string, unknown>): Promise<CloudView>;
    release(cloudId: string, params?: Record<string, unknown>): Promise<CloudView>;
    workspace(cloudId: string): Promise<CloudView>;
    usage<T = unknown>(cloudId: string, params: Record<string, unknown>): Promise<T>;
    verifyEmail(body: CloudVerifyEmailBody, params?: { dryRun?: boolean }): Promise<CloudVerifyEmailView>;
    members(cloudId: string): Promise<ListResult<CloudMemberUserView>>;
    grants(cloudId: string, params?: { mine?: 1 }): Promise<CloudGrantListView>;
    grant(cloudId: string, body: CloudGrantBody): Promise<CloudGrantView>;
    revokeGrant(cloudId: string, body: CloudGrantRevokeBody): Promise<CloudGrantRevokeView>;
    updateGrant(cloudId: string, body: CloudGrantUpdateBody): Promise<CloudGrantView>;
    receiveGrantKey(cloudId: string, body: CloudGrantKeyBody): Promise<CloudGrantKeyView>;
}

export const createCloudHttpGateway = (exec: HttpGatewayExecutor): CloudHttpGateway => {
    const relay = () => exec.resolveEndpoint('relay');

    return {
        get: cloudId =>
            exec.executeSignedRelayRequest<RelayCloudView>({
                method: 'GET',
                baseURL: `${relay()}/clouds/${cloudId}`,
            }),

        list: params =>
            exec.executeSignedRelayRequest<ListResult<CloudView>, never, Record<string, unknown> & { view: 'mine' }>({
                method: 'GET',
                baseURL: `${relay()}/clouds/0/list`,
                params: { ...params, view: 'mine' },
            }),

        update: (cloudId, body) =>
            exec.executeSignedRelayRequest<RelayCloudView, RelayCloudBody>({
                method: 'PUT',
                baseURL: `${relay()}/clouds/${cloudId}`,
                body,
            }),

        make: (body, params) =>
            exec.executeSignedRelayRequest<CloudView, CloudBody, Record<string, unknown>>({
                method: 'POST',
                baseURL: `${relay()}/clouds/0/make`,
                params: { auto: 1, ...params },
                body,
            }),

        release: (cloudId, params) =>
            exec.executeSignedRelayRequest<CloudView, Record<string, never>, Record<string, unknown>>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/release`,
                body: {},
                params: { ...params },
                allowRecordError: true,
            }),

        workspace: cloudId =>
            exec.executeSignedRelayRequest<CloudView, Record<string, never>>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/workspace`,
                body: {},
            }),

        usage: <T>(cloudId: string, params: Record<string, unknown>) =>
            exec.executeSignedRelayRequest<T, never, Record<string, unknown>>({
                method: 'GET',
                baseURL: `${relay()}/clouds/${cloudId}/usage`,
                params,
            }),

        verifyEmail: (body, params) =>
            exec.executeSignedRelayRequest<CloudVerifyEmailView, CloudVerifyEmailBody, { dryRun?: boolean }>({
                method: 'POST',
                baseURL: `${relay()}/clouds/0/verify-email`,
                params: { ...params },
                body,
            }),

        members: cloudId =>
            exec.executeSignedRelayRequest<ListResult<CloudMemberUserView>>({
                method: 'GET',
                baseURL: `${relay()}/clouds/${cloudId}/members`,
            }),

        grants: (cloudId, params) =>
            exec.executeSignedRelayRequest<CloudGrantListView, never, { mine?: 1 }>({
                method: 'GET',
                baseURL: `${relay()}/clouds/${cloudId}/grants`,
                ...(params?.mine ? { params: { mine: 1 } } : {}),
            }),

        grant: (cloudId, body) =>
            exec.executeSignedRelayRequest<CloudGrantView, CloudGrantBody>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/grant`,
                body,
            }),

        revokeGrant: (cloudId, body) =>
            exec.executeSignedRelayRequest<CloudGrantRevokeView, CloudGrantRevokeBody>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/revoke-grant`,
                body,
            }),

        updateGrant: (cloudId, body) =>
            exec.executeSignedRelayRequest<CloudGrantView, CloudGrantUpdateBody>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/update-grant`,
                body,
            }),

        receiveGrantKey: (cloudId, body) =>
            exec.executeSignedRelayRequest<CloudGrantKeyView, CloudGrantKeyBody>({
                method: 'POST',
                baseURL: `${relay()}/clouds/${cloudId}/use-grant`,
                body,
            }),
    };
};
