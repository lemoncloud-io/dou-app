import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { logger } from '@chatic/logger';
import { runtime } from '@chatic/runtime-react';
import { Text, TextField, Textarea } from '@chatic/design-system-components-mobile';
import { SelectableUserItem } from '@chatic/design-system-patterns-mobile';
import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';

import { pickImageErrorKey } from '../../../utils/pickImageError';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';
import type { AvatarChange } from '../../../utils/prepareAvatar';
import { useChannelMutations, useCreateChannel } from '../../channels/hooks';
import { PhotoField } from '../../../ui/components/PhotoField';
import { StepFlowDialog, type StepFlowNotice, type StepFlowStep } from '../../../ui/components/StepFlowDialog';
import { useNewRoomFriends } from '../../onboarding/hooks/useNewRoomFriends';

const NAME_MAX = 20;
const DESC_MAX = 250;
const DESC_BOX_HEIGHT = 116;
const MAX_INVITEES = 99;
const INPUT_STEPS = 3;

type Stage = 'name' | 'detail' | 'invite' | 'done';

interface CreateChannelDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export const CreateChannelDialog = ({ open, onOpenChange }: CreateChannelDialogProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const { createChannel } = useCreateChannel();
    const { updateChannel } = useChannelMutations();
    const { toast } = useToast();
    const { selectedSiteId } = runtime.session.useSessionSelection();

    const [stage, setStage] = useState<Stage>('name');
    const [name, setName] = useState('');
    const [avatar, setAvatar] = useState<AvatarChange>();
    const [desc, setDesc] = useState('');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [submitting, setSubmitting] = useState(false);
    const [notice, setNotice] = useState<StepFlowNotice | null>(null);
    const [created, setCreated] = useState<{ id?: string; name: string } | null>(null);

    const { friends, isLoading: friendsLoading } = useNewRoomFriends(
        open && stage === 'invite' ? (selectedSiteId ?? null) : null
    );

    useEffect(() => {
        if (open) {
            setStage('name');
            setName('');
            setAvatar(undefined);
            setDesc('');
            setSelectedIds([]);
            setSubmitting(false);
            setNotice(null);
            setCreated(null);
        }
    }, [open]);

    const trimmed = name.trim();
    const isOverLimit = name.length > NAME_MAX;
    const isValidName = trimmed.length >= 1 && !isOverLimit;

    const toggleFriend = (id: string, checked: boolean) => {
        if (checked && !selectedIds.includes(id) && selectedIds.length >= MAX_INVITEES) {
            toast({ title: t('inviteFriends.limitToast', { max: MAX_INVITEES }) });
            return;
        }
        setSelectedIds(prev =>
            checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter(item => item !== id)
        );
    };

    const saveDetail = async (channelId: string, trimmedDesc: string): Promise<boolean> => {
        try {
            await updateChannel({ channelId, ...(trimmedDesc && { desc: trimmedDesc }) }, avatar);
            return true;
        } catch (error) {
            logger.error('CHANNEL', 'Failed to save the new group room photo or description', { error });
            return false;
        }
    };

    const submit = async () => {
        if (!isValidName || submitting) return;
        setSubmitting(true);
        setNotice(null);
        try {
            const trimmedDesc = desc.trim();
            await runtime.avatar.selectedCloudAvatar(avatar);
            const channel = await createChannel({
                stereo: 'private',
                name: trimmed,
                ...(selectedIds.length > 0 && { userIds: selectedIds }),
            });
            const hasDetail = !!avatar || trimmedDesc.length > 0;
            if (channel.id && hasDetail && !(await saveDetail(channel.id, trimmedDesc))) {
                toast({ title: t('createChannel.detailSaveError'), variant: 'destructive' });
                flushSync(() => onOpenChange(false));
                navigate(ROUTES.channels.room(channel.id));
                return;
            }
            setCreated({ id: channel.id, name: channel.name || trimmed });
            setSubmitting(false);
            setStage('done');
        } catch (error) {
            logger.error('CHANNEL', 'Failed to create group room', { error });
            setNotice({ variant: 'error', message: t('createChannel.saveError') });
            setSubmitting(false);
        }
    };

    const enterRoom = () => {
        flushSync(() => onOpenChange(false));
        if (created?.id) navigate(ROUTES.channels.room(created.id));
    };

    const goTo = (next: Stage) => () => {
        setNotice(null);
        setStage(next);
    };

    const nameStep: StepFlowStep = {
        key: 'name',
        order: 1,
        progress: { index: 1, total: INPUT_STEPS },
        heading: t('createChannel.nameTitle'),
        description: t('createChannel.subtitle'),
        primary: { label: t('stepFlow.next'), onClick: goTo('detail'), disabled: !isValidName },
        body: (
            <TextField
                label={t('createChannel.nameLabel')}
                required
                value={name}
                onChange={setName}
                maxLength={NAME_MAX}
                enforceMaxLength={false}
                placeholder={t('createChannel.namePlaceholder')}
                description={t('createChannel.nameHint')}
                error={isOverLimit ? t('createChannel.nameHint') : undefined}
            />
        ),
    };

    const detailStep: StepFlowStep = {
        key: 'detail',
        order: 2,
        progress: { index: 2, total: INPUT_STEPS },
        heading: t('createChannel.detailTitle'),
        description: t('createChannel.detailSubtitle'),
        onBack: goTo('name'),
        primary: { label: t('stepFlow.next'), onClick: goTo('invite') },
        body: (
            <>
                <PhotoField
                    change={avatar}
                    onChange={next => {
                        setAvatar(next);
                        setNotice(null);
                    }}
                    onError={error =>
                        setNotice({
                            variant: 'error',
                            message: t(pickImageErrorKey(error, 'createChannel.imageSizeError')),
                        })
                    }
                    glyph="group"
                    selectLabel={t('createChannel.photoLabel')}
                    className="gap-4 px-[18px]"
                >
                    <div className="flex flex-col items-center gap-0.5">
                        <Text variant="label" className="text-label">
                            {t('createChannel.photoLabel')}
                        </Text>
                        <Text variant="caption" className="text-placeholder">
                            {t('createChannel.photoOptional')}
                        </Text>
                    </div>
                </PhotoField>
                <Textarea
                    label={t('updateChannel.descFieldLabel')}
                    value={desc}
                    onChange={value => setDesc(value.slice(0, DESC_MAX))}
                    maxLength={DESC_MAX}
                    placeholder={t('updateChannel.descPlaceholder')}
                    description={t('updateChannel.descHint', { length: desc.length, max: DESC_MAX })}
                    height={DESC_BOX_HEIGHT}
                />
            </>
        ),
    };

    const inviteStep: StepFlowStep = {
        key: 'invite',
        order: 3,
        progress: { index: 3, total: INPUT_STEPS },
        heading: t('createChannel.inviteTitle'),
        description: t('createChannel.inviteSubtitle'),
        onBack: goTo('detail'),
        primary: {
            label:
                selectedIds.length > 0
                    ? t('createChannel.submitWithFriends', { count: selectedIds.length })
                    : t('createChannel.submit'),
            onClick: () => void submit(),
        },
        body:
            friends.length === 0 ? (
                <div
                    role={friendsLoading ? 'status' : undefined}
                    className="flex flex-col items-center gap-1 px-8 py-6 text-center"
                >
                    {!friendsLoading && (
                        <>
                            <Text variant="body" className="text-muted-foreground">
                                {t('createChannel.inviteEmpty')}
                            </Text>
                            <Text variant="callout" className="text-placeholder">
                                {t('createChannel.inviteEmptyHint')}
                            </Text>
                        </>
                    )}
                </div>
            ) : (
                <div className="flex flex-col px-2">
                    {friends.map(friend => (
                        <SelectableUserItem
                            key={friend.id}
                            name={friend.name}
                            avatarSrc={friend.avatarSrc}
                            checked={selectedIds.includes(friend.id)}
                            onToggle={checked => toggleFriend(friend.id, checked)}
                            disabled={submitting}
                        />
                    ))}
                </div>
            ),
    };

    const doneStep: StepFlowStep = {
        key: 'done',
        order: 4,
        heading: t('createChannel.doneTitle', { name: created?.name ?? trimmed }),
        description: t('createChannel.doneSubtitle'),
        primary: { label: t('createChannel.start'), onClick: enterRoom },
    };

    const step =
        stage === 'name' ? nameStep : stage === 'detail' ? detailStep : stage === 'invite' ? inviteStep : doneStep;

    return (
        <StepFlowDialog
            open={open}
            title={t('createChannel.title')}
            step={step}
            busy={submitting}
            dirty={stage !== 'done' && (trimmed.length > 0 || !!avatar || desc.trim().length > 0)}
            exit={{
                title: t('createChannel.exitTitle'),
                description: t('createChannel.exitDescription'),
                leaveLabel: t('createChannel.exitLeave'),
                continueLabel: t('createChannel.exitContinue'),
            }}
            notice={notice}
            closeLabel={t('createChannel.close')}
            onExit={() => onOpenChange(false)}
        />
    );
};
