import { useMutation, useQueryClient } from '@tanstack/react-query';

import type { CloudView } from '@lemoncloud/chatic-backend-api';
import type { ListResult } from '@lemoncloud/chatic-backend-api/dist/types/core-types';

import { runtime } from '@chatic/runtime-react';

import { holdCloudName } from '../utils/cloudNameHold';

interface UpdateCloudProfileData {
    id: string;
    name: string;
}

export const useUpdateCloudProfile = () => {
    const { cloud } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, name }: UpdateCloudProfileData) => {
            const release = holdCloudName(id);
            let heldName: string | undefined;
            try {
                const before = await cloud.cacheRead(id);
                const putLocalCopyBack = async () => {
                    await cloud.cacheDelete(id);
                    if (before) await cloud.cacheWrite(before);
                };

                let saved: Awaited<ReturnType<typeof cloud.updateCloud>>;
                try {
                    saved = await cloud.updateCloud({ id, name } as Parameters<typeof cloud.updateCloud>[0]);
                } catch (error) {
                    await putLocalCopyBack();
                    throw error;
                }
                const savedName = saved?.name;
                if (!savedName || savedName !== name) {
                    if (!savedName) await putLocalCopyBack();
                    throw new Error('the cloud name was not saved');
                }

                await queryClient.cancelQueries({
                    queryKey: runtime.data.cloudsKeys.lists(),
                    predicate: query => query.state.data !== undefined,
                });
                queryClient.setQueriesData<ListResult<CloudView>>({ queryKey: runtime.data.cloudsKeys.lists() }, old =>
                    old?.list
                        ? { ...old, list: old.list.map(row => (row.id === id ? { ...row, name: savedName } : row)) }
                        : old
                );
                heldName = savedName;
                return saved;
            } finally {
                release(heldName);
            }
        },
    });
};
