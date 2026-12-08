import { useEffect } from 'react';

import { useQuery } from '@tanstack/react-query';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';

import { useServerJoinedCloudsStore } from '../shared/stores/useServerJoinedCloudsStore';

export const signedInAccountId = (): string | null => {
    const account = runtime.session.getRelaySessionUser() as { id?: string; userRole?: string } | null;
    if (!account?.id || account.userRole === 'guest') return null;
    return account.id;
};

const JoinedCloudListBody = ({ accountId }: { accountId: string }) => {
    const { auth } = runtime.data.useRuntimeRepositories();
    const setList = useServerJoinedCloudsStore(s => s.setList);
    const clear = useServerJoinedCloudsStore(s => s.clear);
    const query = useQuery({
        queryKey: ['clouds', 'joined', accountId],
        queryFn: () => auth.listJoinedClouds(),
        refetchOnWindowFocus: true,
        staleTime: 30_000,
    });

    // ratchet-allow useEffect -- mirrors the server joined list into the store the rail reads
    useEffect(() => {
        if (query.data) {
            setList(
                accountId,
                query.data
                    .filter((cloud): cloud is typeof cloud & { id: string } => !!cloud.id)
                    .map(cloud => ({ id: cloud.id, name: cloud.name, isOwner: cloud.isOwner }))
            );
        }
    }, [accountId, query.data, setList]);

    // ratchet-allow useEffect -- logs a failed list read once per failure
    useEffect(() => {
        if (query.error) {
            logger.warn('auth.joined_clouds_failed', 'joined cloud list read failed', { error: query.error });
        }
    }, [query.error]);

    // ratchet-allow useEffect -- drops the list when the account changes or signs out
    useEffect(() => clear, [accountId, clear]);

    return null;
};

const SignedOutBody = () => {
    const setList = useServerJoinedCloudsStore(s => s.setList);
    const clear = useServerJoinedCloudsStore(s => s.clear);

    // ratchet-allow useEffect -- signed out, the rail still merges so clouds saved to an account stay hidden
    useEffect(() => {
        setList(null, []);
        return clear;
    }, [setList, clear]);

    return null;
};

export const JoinedCloudListRunner = () => {
    const enabled = runtime.settings.useConfigValue<boolean>('feature.auth.guestCloudSave') === true;
    const session = runtime.session.useGlobalSession();
    const accountId = session ? signedInAccountId() : null;
    if (!enabled) return null;
    if (!accountId) return <SignedOutBody />;
    return <JoinedCloudListBody accountId={accountId} />;
};
