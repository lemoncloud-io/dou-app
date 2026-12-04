import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { runtime } from '@chatic/runtime-react';
import { useCustomMutation } from '@chatic/runtime-react/react-utils';

import { cloudAppsKeys, cloudGrantsKeys, cloudMembersKeys } from '../../../hooks/queryKeys';
import type {
    CloudApp,
    CloudGrantBody,
    CloudGrantListView,
    CloudGrantRevokeBody,
    CloudGrantRevokeView,
    CloudGrantUpdateBody,
    CloudGrantView,
    CloudGrantsApi,
    CloudMember,
    JoinedCloud,
} from '../lib/cloudGrants';
import { relayCloudGrantsApi } from '../lib/relayCloudGrants';

export const useCloudGrantsApi = (): CloudGrantsApi => {
    const { cloud } = runtime.data.useRuntimeRepositories();
    return useMemo(() => relayCloudGrantsApi(cloud, String(runtime.session.getRelaySessionUser()?.id ?? '')), [cloud]);
};

export const useCloudGrants = (cloudId: string | undefined) => {
    const api = useCloudGrantsApi();
    return useQuery<CloudGrantListView>({
        queryKey: cloudGrantsKeys.list({ cloudId }),
        queryFn: () => api.listGrants(cloudId ?? ''),
        enabled: !!cloudId,
    });
};

export const useCloudMembers = (cloudId: string | undefined) => {
    const api = useCloudGrantsApi();
    return useQuery<CloudMember[]>({
        queryKey: cloudMembersKeys.list({ cloudId }),
        queryFn: () => api.listMembers(cloudId ?? ''),
        enabled: !!cloudId,
    });
};

export const useCloudApps = (cloudId: string | undefined) => {
    const { listApps } = useCloudGrantsApi();
    return useQuery<CloudApp[]>({
        queryKey: cloudAppsKeys.list({ cloudId }),
        queryFn: () => (listApps ? listApps(cloudId ?? '') : []),
        enabled: !!cloudId && !!listApps,
    });
};

export const useUpdateCloudGrant = (cloudId: string) => {
    const api = useCloudGrantsApi();
    const queryClient = useQueryClient();
    return useCustomMutation<CloudGrantView, unknown, CloudGrantUpdateBody>(body => api.updateGrant(cloudId, body), {
        retry: 0,
        onSettled: () => queryClient.invalidateQueries({ queryKey: cloudGrantsKeys.lists() }),
    });
};

export const useIssueCloudGrant = (cloudId: string) => {
    const api = useCloudGrantsApi();
    const queryClient = useQueryClient();
    return useCustomMutation<CloudGrantView, unknown, CloudGrantBody>(body => api.issueGrant(cloudId, body), {
        retry: 0,
        onSettled: () => queryClient.invalidateQueries({ queryKey: cloudGrantsKeys.lists() }),
    });
};

export const useRevokeCloudGrant = (cloudId: string) => {
    const api = useCloudGrantsApi();
    const queryClient = useQueryClient();
    return useCustomMutation<CloudGrantRevokeView, unknown, CloudGrantRevokeBody>(
        body => api.revokeGrant(cloudId, body),
        {
            onSettled: () => queryClient.invalidateQueries({ queryKey: cloudGrantsKeys.lists() }),
        }
    );
};

export interface MyCloudGrantGroup {
    cloud: JoinedCloud;
    grants: CloudGrantView[];
}

export interface MyCloudGrants {
    groups: MyCloudGrantGroup[];
    partial: boolean;
}

export const loadMyCloudGrants = async (api: CloudGrantsApi): Promise<MyCloudGrants> => {
    const clouds = await api.listJoinedClouds();
    const results = await Promise.allSettled(clouds.map(cloud => api.listGrants(cloud.id, { mine: true })));
    const groups = clouds
        .map((cloud, i) => {
            const result = results[i];
            return { cloud, grants: result.status === 'fulfilled' ? result.value.list : [] };
        })
        .filter(group => group.grants.length > 0);
    return { groups, partial: results.some(result => result.status === 'rejected') };
};

export const useMyCloudGrants = () => {
    const api = useCloudGrantsApi();
    return useQuery<MyCloudGrants>({
        queryKey: cloudGrantsKeys.list({ mine: true }),
        queryFn: () => loadMyCloudGrants(api),
    });
};
