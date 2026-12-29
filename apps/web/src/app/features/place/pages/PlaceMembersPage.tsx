import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { logger } from '@chatic/logger';
import { firstAvatar, recordAvatar, runtime, type DomainPlace, type DomainPlaceMember } from '@chatic/runtime-react';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { GroupLabel } from '@chatic/design-system-patterns-mobile';

import { useSelectedCloudId } from '../../../hooks';
import { PageHeader } from '../../../ui';
import { ROUTES } from '../../../routes/paths';
import { useChannelProfiles } from '../../channels/hooks';
import { type DisplayNameSources, resolveUserName } from '../../channels/utils/displayName';
import { PlaceConfirmDialog } from '../components/PlaceConfirmDialog';
import { PlaceMemberRow } from '../components/PlaceMemberRow';
import { usePlaceMembers } from '../hooks/usePlaceMembers';
import { orderPlaceMembers, placeActionFailure } from '../lib';

const NO_PROFILE_TARGETS: string[] = [];

const REMOVE_FAILURE_KEY = {
    denied: 'placeMembers.removeDenied',
    network: 'placeSettings.networkError',
    other: 'placeMembers.removeFailed',
} as const;

export const PlaceMembersPage = () => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const navigate = useNavigateWithTransition();
    const { placeId } = useParams<{ placeId: string }>();
    const { place: placeRepo } = runtime.data.useRuntimeRepositories();
    const { userId } = runtime.session.useSessionIdentity();
    const cid = useSelectedCloudId();
    const myUid = runtime.session.useUidInCloud(cid);

    const [place, setPlace] = useState<DomainPlace | null>(null);
    useEffect(() => {
        if (!placeId) return;
        return placeRepo.observeItem(placeId, setPlace);
    }, [placeRepo, placeId]);

    const { members, status, retry, dropMember } = usePlaceMembers(placeId ?? null);

    useEffect(() => {
        if (status !== 'forbidden' || !placeId) return;
        toast({ title: t('placeMembers.notMember') });
        navigate(ROUTES.place.settings(placeId), { replace: true });
    }, [status, placeId, navigate, toast, t]);

    const { profileMap } = useChannelProfiles(placeId ?? null, NO_PROFILE_TARGETS);

    const isMe = useCallback((id: string) => !!id && (id === myUid || id === userId), [myUid, userId]);
    const ordered = useMemo(() => orderPlaceMembers(members, isMe), [members, isMe]);
    const memberById = useMemo(() => new Map(members.map(member => [member.id, member])), [members]);
    const nameSources: DisplayNameSources = useMemo(
        () => ({
            profileMap,
            memberById,
            userId: myUid ?? userId,
            unknownLabel: t('chat.unknownUser'),
            meLabel: t('chat.me'),
        }),
        [profileMap, memberById, myUid, userId, t]
    );

    const amOwner = !!place?.isOwner;
    const [confirming, setConfirming] = useState<{ id: string; name: string } | null>(null);
    const [removingIds, setRemovingIds] = useState<ReadonlySet<string>>(new Set());

    const handleRemove = async (member: { id: string; name: string }) => {
        if (!placeId) return;
        setConfirming(null);
        setRemovingIds(prev => new Set(prev).add(member.id));
        try {
            await placeRepo.removeMember(placeId, member.id);
            dropMember(member.id);
            toast({ title: t('placeMembers.removed', { name: member.name }) });
        } catch (error) {
            const failure = placeActionFailure(error);
            logger.error('PLACE', 'Failed to remove a place member', {
                error,
                data: { placeId, userId: member.id, failure },
            });
            toast({ title: t(REMOVE_FAILURE_KEY[failure]), variant: 'destructive' });
        } finally {
            setRemovingIds(prev => {
                const next = new Set(prev);
                next.delete(member.id);
                return next;
            });
        }
    };

    const canRemove = (member: DomainPlaceMember) => amOwner && !isMe(member.id) && !member.isOwner;

    return (
        <div className="flex h-full flex-col bg-background">
            <PageHeader title={t('placeMembers.title')} />
            <div className="flex flex-1 flex-col overflow-y-auto pb-safe-bottom">
                {status === 'ready' ? (
                    <>
                        <GroupLabel label={t('placeMembers.count', { count: ordered.length })} />
                        {ordered.map(member => {
                            const name = resolveUserName(member.id, nameSources);
                            return (
                                <PlaceMemberRow
                                    key={member.id}
                                    name={name}
                                    avatar={firstAvatar(recordAvatar(profileMap.get(member.id)), recordAvatar(member))}
                                    isOwner={!!member.isOwner}
                                    isMe={isMe(member.id)}
                                    onRemove={
                                        canRemove(member) ? () => setConfirming({ id: member.id, name }) : undefined
                                    }
                                    isRemoving={removingIds.has(member.id)}
                                />
                            );
                        })}
                    </>
                ) : status === 'error' ? (
                    <div className="flex flex-col items-center gap-2 py-8 text-center">
                        <p className="text-footnote leading-5 text-destructive">{t('placeMembers.loadFailed')}</p>
                        <button
                            type="button"
                            onClick={retry}
                            className="text-footnote leading-5 text-primary underline"
                        >
                            {t('placeMembers.retry')}
                        </button>
                    </div>
                ) : (
                    <div className="py-4 text-center text-footnote leading-5 text-muted-foreground">
                        {t('placeMembers.loading')}
                    </div>
                )}
            </div>

            <PlaceConfirmDialog
                open={!!confirming}
                onOpenChange={open => (open ? undefined : setConfirming(null))}
                title={t('placeMembers.removeDialog.title', { name: confirming?.name ?? '' })}
                description={t('placeMembers.removeDialog.description')}
                confirmLabel={t('placeMembers.removeDialog.confirm')}
                onConfirm={() => confirming && void handleRemove(confirming)}
            />
        </div>
    );
};
