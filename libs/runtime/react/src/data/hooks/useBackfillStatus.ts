import { useEffect, useState } from 'react';

import { RELAY_CLOUD_ID } from '@chatic/data-model';
import { getCloudRepositories } from '@chatic/runtime/api/data';
import { createConfigBackfillOptions, FixedDepth, localDay } from '@chatic/runtime/engine';

import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';

const KIND = 'chat';
const REFRESH_MS = 2000;

export interface BackfillRoomStatus {
    channelId: string;
    name: string;
    lastNo: number;
    floor: number;
    low: number | null;
    high: number | null;
    isDone: boolean;
}

export interface BackfillStatus {
    isEnabled: boolean;
    pagesToday: number;
    dailyPages: number;
    rooms: BackfillRoomStatus[];
}

const readStatus = async (cid: string): Promise<BackfillStatus> => {
    const { channel, syncMeta } = getCloudRepositories(cid);
    const source = createConfigBackfillOptions(KIND);
    const { enabled, dailyPages } = source.get();
    const window = new FixedDepth(source);
    const listed = (await channel.cacheReadList({ sid: '' }))?.list ?? [];
    const rooms = await Promise.all(
        listed
            .filter(({ chatNo }) => !!chatNo)
            .map(async ({ id, name, chatNo }): Promise<BackfillRoomStatus> => {
                const lastNo = chatNo ?? 0;
                const floor = window.floor({ key: id }, lastNo);
                const range = await syncMeta.readBackfillRange(KIND, id);
                const hasAny = !!range && range.low <= range.high;
                return {
                    channelId: id,
                    name: name ?? id,
                    lastNo,
                    floor,
                    low: hasAny ? range.low : null,
                    high: hasAny ? range.high : null,
                    isDone: hasAny && range.low <= floor && range.high >= lastNo,
                };
            })
    );
    return {
        isEnabled: enabled,
        pagesToday: await syncMeta.readBackfillUsage(KIND, localDay(Date.now())),
        dailyPages,
        rooms,
    };
};

export const useBackfillStatus = (): BackfillStatus | null => {
    const cid = useSessionSelection().selectedCloudId || RELAY_CLOUD_ID;
    const [status, setStatus] = useState<BackfillStatus | null>(null);

    // ratchet-allow useEffect -- a debug screen polls marks that nothing announces
    useEffect(() => {
        let active = true;
        const refresh = () =>
            readStatus(cid).then(
                next => active && setStatus(next),
                () => active && setStatus(null)
            );
        void refresh();
        const timer = setInterval(() => void refresh(), REFRESH_MS);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [cid]);

    return status;
};
