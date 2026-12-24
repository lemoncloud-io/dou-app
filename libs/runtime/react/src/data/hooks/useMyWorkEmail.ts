import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { liveRuntimeGroups, type RuntimeGroups } from './runtimeGroups';

export type MyWorkEmailStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export interface MyWorkEmail {
    status: MyWorkEmailStatus;
    email: string;
    save(email: string): Promise<string>;
    retry(): void;
}

const MAX_RETRIES = 1;

export const WORK_EMAIL_WAIT_MS = 8000;

const isUnavailable = (error: unknown): boolean => {
    const { code, errorCode, message } = (error ?? {}) as { code?: unknown; errorCode?: unknown; message?: unknown };
    return code === 'RUNTIME_NOT_AVAILABLE' || errorCode === 403 || /^\s*403\b/.test(String(message ?? ''));
};

export const createMyWorkEmailHook = (groupsOf: () => RuntimeGroups) => {
    const useBoundMyWorkEmail = ({ enabled = true }: { enabled?: boolean } = {}): MyWorkEmail => {
        const { data, session, connection } = groupsOf();
        const { user } = data.useRuntimeRepositories();
        const { isVerified } = connection.useRuntimeSocketState();
        const { selectedCloudId } = session.useSessionSelection();
        const { userId } = session.useSessionIdentity();
        const queryClient = useQueryClient();

        const query = useQuery({
            queryKey: ['myWorkEmail', selectedCloudId ?? '', userId ?? ''],
            queryFn: () => user.getMyWorkEmail(),
            enabled: enabled && isVerified && !!userId,
            staleTime: 0,
            retry: (failures, error) => failures < MAX_RETRIES && !isUnavailable(error),
        });

        const waiting = enabled && !isVerified && query.data === undefined;
        const [gaveUp, setGaveUp] = useState(false);
        // ratchet-allow useEffect -- bounds the wait for a verified socket with a timer it clears
        useEffect(() => {
            setGaveUp(false);
            if (!waiting) return;
            const timer = setTimeout(() => setGaveUp(true), WORK_EMAIL_WAIT_MS);
            return () => clearTimeout(timer);
        }, [waiting]);

        const save = useCallback(
            async (email: string): Promise<string> => {
                const queryKey = ['myWorkEmail', selectedCloudId ?? '', userId ?? ''];
                const stored = await user.updateMyWorkEmail(email);
                await queryClient.cancelQueries({ queryKey });
                queryClient.setQueryData(queryKey, stored);
                return stored;
            },
            [user, queryClient, selectedCloudId, userId]
        );

        const { refetch } = query;
        const retry = useCallback(() => void refetch(), [refetch]);

        const settled: MyWorkEmailStatus = isUnavailable(query.error) ? 'unavailable' : 'error';
        const status =
            query.data !== undefined ? 'ready' : query.isError ? settled : waiting && gaveUp ? 'error' : 'loading';

        return { status, email: query.data ?? '', save, retry };
    };
    return useBoundMyWorkEmail;
};

export const useMyWorkEmail = createMyWorkEmailHook(liveRuntimeGroups);
