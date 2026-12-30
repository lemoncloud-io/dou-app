import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

export const miniAppFavoritesKey = (cloudId: string) =>
    [...runtime.data.cloudsKeys.detail(cloudId), 'miniAppFavorites'] as const;

interface Change {
    cloudId: string;
    mode: 'add' | 'remove';
    ids: string[];
}

const applied = (current: string[], { mode, ids }: Change): string[] => [
    ...(mode === 'add' ? ids.filter(id => !current.includes(id)) : []),
    ...(mode === 'add' ? current : current.filter(id => !ids.includes(id))),
];

export const useMiniAppFavorites = (cloudId: string | null, { onAdded }: { onAdded: (id: string) => void }) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const { cloud } = runtime.data.useRuntimeRepositories();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: miniAppFavoritesKey(cloudId ?? ''),
        queryFn: () => cloud.listFavoriteMiniApps(cloudId as string),
        enabled: cloudId !== null,
        staleTime: 0,
        retry: false,
    });
    const ids = cloudId === null ? null : (query.data ?? null);

    const change = useMutation({
        mutationFn: ({ cloudId: forCloud, mode, ids: changed }: Change) =>
            cloud.changeFavoriteMiniApps(forCloud, mode, changed),
        onMutate: async request => {
            const key = miniAppFavoritesKey(request.cloudId);
            await queryClient.cancelQueries({ queryKey: key });
            const before = queryClient.getQueryData<string[]>(key);
            if (before) queryClient.setQueryData(key, applied(before, request));
            return { before };
        },
        onSuccess: (kept, { cloudId: forCloud }) => queryClient.setQueryData(miniAppFavoritesKey(forCloud), kept),
        onError: (_error, { cloudId: forCloud }, context) => {
            if (context?.before) queryClient.setQueryData(miniAppFavoritesKey(forCloud), context.before);
            toast({ title: t('miniApps.favorites.failed'), variant: 'destructive' });
        },
    });

    const send = async (mode: Change['mode'], changed: string[]): Promise<boolean> => {
        if (cloudId === null || ids === null) return false;
        try {
            await change.mutateAsync({ cloudId, mode, ids: changed });
            return true;
        } catch {
            return false;
        }
    };

    return {
        ids,
        isLoading: cloudId !== null && query.isPending,
        isError: query.isError && query.data === undefined,
        retry: () => void query.refetch(),
        busy: change.isPending,
        toggle: async (id: string, favorite: boolean) => {
            if (ids === null || ids.includes(id) === favorite) return;
            if (favorite) onAdded(id);
            if (!(await send(favorite ? 'add' : 'remove', [id]))) return;
            toast({ title: t(favorite ? 'miniApps.favorites.added' : 'miniApps.favorites.removed') });
        },
        remove: (removed: string[]) => send('remove', removed),
    };
};
