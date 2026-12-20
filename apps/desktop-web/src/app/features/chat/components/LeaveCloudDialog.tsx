import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@chatic/design-system-primitives';

import { membershipCauseKey, useCloudMembership, useEndCloudMembership } from '../../../shared';

interface LeaveCloudDialogProps {
    cloud: { id: string; label: string } | null;
    onClose: () => void;
}

export const LeaveCloudDialog = ({ cloud, onClose }: LeaveCloudDialogProps) => {
    const { t } = useTranslation();
    const { leave, isPending } = useCloudMembership();
    const endMembership = useEndCloudMembership();
    const [errorKey, setErrorKey] = useState<string | null>(null);

    const close = () => {
        setErrorKey(null);
        onClose();
    };

    const confirm = async () => {
        if (!cloud) return;
        setErrorKey(null);
        try {
            await leave(cloud.id);
        } catch (error) {
            setErrorKey(membershipCauseKey(error));
            return;
        }
        close();
        await endMembership(cloud.id, 'leaved');
    };

    return (
        <AlertDialog open={!!cloud} onOpenChange={open => !open && !isPending && close()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{t('cloud.leave.title', { name: cloud?.label ?? '' })}</AlertDialogTitle>
                    <AlertDialogDescription>{t('cloud.leave.description')}</AlertDialogDescription>
                    {errorKey && (
                        <p role="alert" className="text-callout text-destructive">
                            {t(errorKey)}
                        </p>
                    )}
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isPending}>{t('cloud.delete.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isPending}
                        onClick={event => {
                            event.preventDefault();
                            void confirm();
                        }}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                        {isPending
                            ? t('cloud.leave.leaving')
                            : errorKey
                              ? t('cloud.leave.retry')
                              : t('cloud.leave.confirm')}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};
