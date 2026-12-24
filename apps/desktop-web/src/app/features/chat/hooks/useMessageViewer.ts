import { useMemo } from 'react';

import type { DomainChannel } from '@chatic/runtime-react';
import { avatarKey, runtime } from '@chatic/runtime-react';

import { isPlaceholderName } from '../../../shared';
import type { MessageViewer } from '../utils';

export const useMessageViewer = (channel: DomainChannel | undefined): MessageViewer => {
    const { userId: myUid } = runtime.session.useSessionIdentity();
    const { userName, avatar } = runtime.session.useRuntimeProfile();
    const myName = isPlaceholderName(userName) ? '' : userName;
    const cloudUid = channel?.$join?.userId ?? null;
    const legacy = avatar.kind === 'upload' ? avatar.legacy : undefined;
    return useMemo(
        () => ({ uid: myUid, name: myName, cloudUid, avatar }),
         
        [myUid, myName, cloudUid, avatarKey(avatar), legacy]
    );
};
