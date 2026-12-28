import { useEffect, useState } from 'react';

import { runtime } from '@chatic/runtime-react';

import { useSelectedCloudId } from '../../../hooks';

export const useMemberWorkEmail = (memberId: string | null): string => {
    const { user: userRepository } = runtime.data.useRuntimeRepositories();
    const { userId: myId } = runtime.session.useSessionIdentity();
    const myUidInCloud = runtime.session.useUidInCloud(useSelectedCloudId());
    const [read, setRead] = useState<{ id: string; email: string } | null>(null);
    const target = memberId && memberId !== myId && memberId !== myUidInCloud ? memberId : null;

    // ratchet-allow useEffect -- subscribes to the member's row in the user cache
    useEffect(() => {
        if (!target) return;
        return userRepository.observeItem(target, user => setRead({ id: target, email: user?.email?.trim() ?? '' }));
    }, [userRepository, target]);

    return target && read?.id === target ? read.email : '';
};
