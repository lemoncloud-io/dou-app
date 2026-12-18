import { createElement, useState } from 'react';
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
    ToastAction,
    toast,
    type ToastActionElement,
} from '@chatic/design-system-primitives';

import { runtime } from '@chatic/runtime-react';

import { membershipCauseKey, useCloudMembership } from '../hooks/useCloudMembership';
import { toastFailure } from '../utils';

interface RemoveFromCloudDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    userId: string;
    name: string;
    onRemoved?: () => void;
}

export const RemoveFromCloudDialog = ({ open, onOpenChange, userId, name, onRemoved }: RemoveFromCloudDialogProps) => {
    const { t } = useTranslation();
    const { remove, lift, isPending } = useCloudMembership();
    const openCloudId = runtime.session.useGlobalSession().cloud.cloudId ?? '';
    const [cloudId] = useState(openCloudId);

    const undo = async () => {
        try {
            await lift(cloudId, userId);
            toast({ description: t('cloud.membership.remove.undone', { name }) });
        } catch (error) {
            toastFailure(t('cloud.membership.remove.undoFailed'), error, { detail: t(membershipCauseKey(error)) });
        }
    };

    const confirm = async () => {
        try {
            await remove(cloudId, userId);
        } catch (error) {
            toastFailure(t('cloud.membership.remove.failed'), error, { detail: t(membershipCauseKey(error)) });
            return;
        }
        onOpenChange(false);
        onRemoved?.();
        toast({
            description: t('cloud.membership.remove.done', { name }),
            action: createElement(
                ToastAction,
                { altText: t('cloud.membership.remove.undo'), onClick: () => void undo() },
                t('cloud.membership.remove.undo')
            ) as unknown as ToastActionElement,
        });
    };

    return (
        <AlertDialog open={open} onOpenChange={next => !isPending && onOpenChange(next)}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{t('cloud.membership.remove.title', { name })}</AlertDialogTitle>
                    <AlertDialogDescription>{t('cloud.membership.remove.description')}</AlertDialogDescription>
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
                        {isPending ? t('cloud.membership.remove.removing') : t('cloud.membership.remove.confirm')}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};
