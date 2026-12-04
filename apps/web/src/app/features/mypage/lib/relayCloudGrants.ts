import type { runtime } from '@chatic/runtime-react';

import type { CloudGrantsApi, CloudMember, JoinedCloud } from './cloudGrants';

type GrantsRepository = Pick<
    ReturnType<typeof runtime.data.useRuntimeRepositories>['cloud'],
    | 'fetchCloudCatalog'
    | 'fetchCloudMembers'
    | 'fetchCloudGrants'
    | 'issueCloudGrant'
    | 'revokeCloudGrant'
    | 'updateCloudGrant'
>;

export const relayCloudGrantsApi = (cloud: GrantsRepository, myUserId: string): CloudGrantsApi => ({
    listJoinedClouds: async (): Promise<JoinedCloud[]> => {
        const catalog = await cloud.fetchCloudCatalog({ limit: -1, joined: 1 });
        return catalog.list.map(item => ({
            id: item.id,
            name: item.name ?? item.id,
            isOwner: !!(item as { isOwner?: boolean }).isOwner,
        }));
    },
    listMembers: async (cloudId: string): Promise<CloudMember[]> => {
        const members = await cloud.fetchCloudMembers(cloudId);
        return members.map(member => ({
            userId: member.id,
            name: member.name || member.nick || member.id,
            role: member.isOwner ? 'owner' : 'member',
            joinedAt: member.joinedAt ?? 0,
        }));
    },
    listGrants: (cloudId, opts) => cloud.fetchCloudGrants(cloudId, opts),
    issueGrant: (cloudId, body) => cloud.issueCloudGrant(cloudId, body),
    updateGrant: (cloudId, body) => cloud.updateCloudGrant(cloudId, body),
    revokeGrant: (cloudId, body) => cloud.revokeCloudGrant(cloudId, body),
    myUserId,
});
