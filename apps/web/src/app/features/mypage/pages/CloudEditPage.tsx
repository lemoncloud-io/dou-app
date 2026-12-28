import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

import { logger } from '@chatic/logger';
import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { CloudAvatar, TextField } from '@chatic/design-system-components-mobile';

import { useUpdateCloudProfile } from '../../../hooks';
import { haptics } from '../../../bridge/haptics';
import { ROUTES } from '../../../routes/paths';
import {
    clampCloudName,
    CLOUD_NAME_MAX,
    cloudDisplayName,
    isCloudEnterable,
    resolveCloudRowState,
} from '../../../utils';
import { EditScreen } from '../../../ui/components/EditScreen';
import { useOwnedCloud } from '../hooks/useOwnedCloud';

export const CloudEditPage = () => {
    const navigate = useNavigateWithTransition();
    const { t } = useTranslation();
    const { toast } = useToast();
    const { cloudId } = useParams<{ cloudId: string }>();

    const { cloud, isResolved } = useOwnedCloud(cloudId);
    const { mutateAsync: updateCloudName, isPending } = useUpdateCloudProfile();

    useEffect(() => {
        if (isResolved && !cloud) navigate(ROUTES.mypage.cloud.manage, { replace: true });
        if (cloud && cloudId && !isCloudEnterable(resolveCloudRowState(cloud))) {
            navigate(ROUTES.mypage.cloud.hub(cloudId), { replace: true });
        }
    }, [isResolved, cloud, cloudId, navigate]);

    const initialRef = useRef<{ name: string; initialized: boolean }>({ name: '', initialized: false });
    const [name, setName] = useState('');

    useEffect(() => {
        if (!initialRef.current.initialized && cloud) {
            const resolved = clampCloudName(cloudDisplayName(cloud));
            initialRef.current = { name: resolved, initialized: true };
            setName(resolved);
        }
    }, [cloud]);

    const trimmedName = name.trim();
    const hasChanges = trimmedName !== initialRef.current.name.trim();
    const isValid = trimmedName.length > 0;
    const canSave = isValid && hasChanges && !isPending;

    const handleSave = async () => {
        if (!canSave || !cloudId) return false;
        try {
            await updateCloudName({ id: cloudId, name: trimmedName });

            haptics.play('success');
            toast({ title: t('profileEdit.cloudSaveSuccess') });
            return true;
        } catch (error) {
            logger.error('PROFILE', 'Failed to update cloud name', { error });
            haptics.play('error');
            toast({ title: t('profileEdit.cloudSaveError'), variant: 'destructive' });
            return false;
        }
    };

    return (
        <EditScreen
            container="page"
            title={t('mypage.cloudManage.edit.title')}
            doneLabel={t('profileEdit.save')}
            canSubmit={canSave}
            saving={isPending}
            dirty={hasChanges}
            exit={{
                title: t('mypage.cloudManage.edit.exitTitle'),
                description: t('mypage.cloudManage.edit.exitDescription'),
                leaveLabel: t('mypage.cloudManage.edit.exitLeave'),
                continueLabel: t('mypage.cloudManage.edit.exitContinue'),
            }}
            onSubmit={handleSave}
            onLeave={() => navigate(-1)}
        >
            <div className="flex flex-col gap-8 py-10">
                <div className="flex flex-col items-center gap-3">
                    <CloudAvatar name={trimmedName || cloudDisplayName(cloud ?? {})} size="xl" />
                </div>
                <TextField
                    label={t('mypage.cloudManage.edit.nameLabel')}
                    required
                    value={name}
                    onChange={value => setName(clampCloudName(value))}
                    maxLength={CLOUD_NAME_MAX}
                    enforceMaxLength={false}
                    description={t('mypage.cloudManage.edit.nameHelper', { max: CLOUD_NAME_MAX })}
                />
            </div>
        </EditScreen>
    );
};
