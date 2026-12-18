import { useEffect, useRef } from 'react';

import { runtime } from '@chatic/runtime-react';

import { useEndCloudMembership } from '../shared/hooks/useCloudMembership';

export const CLOUD_LEFT_TYPE = 'cloud.left';

interface CloudLeftData {
    userId?: string;
    status?: string;
}

export const useCloudLeftEvents = (): void => {
    const session = runtime.session.useGlobalSession();
    const cloudId = session.activeServer.kind === 'cloud' ? session.activeServer.cloudId : null;
    const myUid = runtime.session.useUidInCloud(cloudId ?? '');
    const endMembership = useEndCloudMembership();
    const latest = useRef({ cloudId, myUid, endMembership });
    latest.current = { cloudId, myUid, endMembership };

    // ratchet-allow useEffect -- subscribes once to the server's cloud.left push for the active cloud
    useEffect(
        () =>
            runtime.connection.onServerEvent<CloudLeftData>(CLOUD_LEFT_TYPE, message => {
                const { cloudId: activeCloudId, myUid: me, endMembership: end } = latest.current;
                const data = message?.data;
                if (!activeCloudId || !me || data?.userId !== me) return;
                void end(activeCloudId, data.status === 'banned' ? 'banned' : 'leaved');
            }),
        []
    );
};
