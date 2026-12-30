import { useMemo } from 'react';

import { recordAvatar, runtime, type DomainMiniApp } from '@chatic/runtime-react';
import { ProfileAvatar } from '@chatic/design-system-components-mobile';

import { useSenderProfiles } from '../../../hooks/useSenderProfiles';
import { realName } from '../utils/realName';

export const MiniAppRegistrant = ({ app, label }: { app: DomainMiniApp; label: string }) => {
    const { addedBy, addedInPlace } = app;
    const refs = useMemo(
        () => (addedBy && addedInPlace ? [{ sid: addedInPlace, userId: addedBy }] : []),
        [addedBy, addedInPlace]
    );
    const profile = useSenderProfiles(refs).get(`${addedInPlace}@${addedBy}`);
    const name = realName(profile?.nick) ?? realName(app.addedByName);
    if (!name) return null;
    return (
        <div className="flex min-h-7 items-center justify-between gap-4">
            <dt className="shrink-0 text-caption text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 items-center gap-1.5 text-footnote text-foreground">
                <runtime.avatar.AvatarSource avatar={recordAvatar(profile)}>
                    {src => <ProfileAvatar src={src} size={18} />}
                </runtime.avatar.AvatarSource>
                <span className="truncate">{name}</span>
            </dd>
        </div>
    );
};
