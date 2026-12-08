import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

type Failure = runtime.session.InviteAcceptFailure;

const DIALOG_KEYS: Partial<Record<Failure, string>> = {
    expired: 'expired',
    ownCloud: 'ownCloud',
    phoneMismatch: 'phoneMismatch',
    retryAccept: 'retryAccept',
    cloudGone: 'cloudGone',
    updateApp: 'updateApp',
    accountMismatch: 'accountMismatch',
    memberConflict: 'memberConflict',
};

export const isDialogFailure = (failure: Failure | undefined): failure is Failure =>
    !!failure && !runtime.session.isOtpFailure(failure) && failure !== 'tokenExpired';

interface InviteAcceptFailureDialogProps {
    failure: Failure;
    onClose: () => void;
    onCheckAgain: () => void;
    onRetry: () => void;
    onOpenOwnCloud: () => void;
}

export const InviteAcceptFailureDialog = ({
    failure,
    onClose,
    onCheckAgain,
    onRetry,
    onOpenOwnCloud,
}: InviteAcceptFailureDialogProps) => {
    const { t } = useTranslation();
    const key = DIALOG_KEYS[failure] ?? 'generic';
    const base = `inviteAcceptVerify.dialog.${key}`;

    const action =
        failure === 'retryAccept'
            ? { label: t('inviteAcceptVerify.retry'), run: onRetry, cancel: true }
            : failure === 'phoneMismatch'
              ? { label: t('inviteAcceptVerify.checkAgain'), run: onCheckAgain, cancel: true }
              : failure === 'ownCloud'
                ? { label: t('inviteAcceptVerify.openCloud'), run: onOpenOwnCloud, cancel: true }
                : { label: t('inviteAccept.confirm'), run: onClose, cancel: false };

    return (
        <AlertDialog
            open
            onOpenChange={next => !next && onClose()}
            title={<span className="text-destructive">{t(`${base}.title`)}</span>}
            description={t(`${base}.description`)}
            cancelLabel={action.cancel ? t('common.close') : undefined}
            onCancel={action.cancel ? onClose : undefined}
            confirmLabel={action.label}
            onConfirm={action.run}
        />
    );
};
