import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { runtime } from '@chatic/runtime-react';
import { AlertDialog } from '@chatic/design-system-patterns-mobile';

type Failure = runtime.session.InviteAcceptFailure;

export type InviteFailureDialogKey =
    | 'expired'
    | 'ownCloud'
    | 'phoneMismatch'
    | 'retryAccept'
    | 'cloudGone'
    | 'updateApp'
    | 'accountMismatch'
    | 'memberConflict'
    | 'verifyFailed'
    | 'generic';

const NAMED: Partial<Record<Failure, InviteFailureDialogKey>> = {
    expired: 'expired',
    ownCloud: 'ownCloud',
    phoneMismatch: 'phoneMismatch',
    retryAccept: 'retryAccept',
    cloudGone: 'cloudGone',
    updateApp: 'updateApp',
    accountMismatch: 'accountMismatch',
    memberConflict: 'memberConflict',
};

const NOT_AN_ERROR: ReadonlySet<InviteFailureDialogKey> = new Set(['retryAccept', 'updateApp', 'ownCloud']);

export const isDialogFailure = (failure: Failure | undefined): failure is Failure =>
    !!failure && !runtime.session.isOtpFailure(failure) && failure !== 'tokenExpired';

export const resolveFailureDialogKey = (failure: Failure, duringVerify: boolean): InviteFailureDialogKey =>
    NAMED[failure] ?? (duringVerify ? 'verifyFailed' : 'generic');

interface InviteAcceptFailureDialogProps {
    failure: Failure;
    duringVerify: boolean;
    onClose: () => void;
    onVerifyAgain: () => void;
    onRetryVerify: () => void;
    onRetry: () => void;
    onOpenOwnCloud: () => void;
    onUpdateApp?: () => void;
}

export const InviteAcceptFailureDialog = ({
    failure,
    duringVerify,
    onClose,
    onVerifyAgain,
    onRetryVerify,
    onRetry,
    onOpenOwnCloud,
    onUpdateApp,
}: InviteAcceptFailureDialogProps) => {
    const { t } = useTranslation();
    const acted = useRef(false);
    const key = resolveFailureDialogKey(failure, duringVerify);
    const base = `inviteAcceptVerify.dialog.${key}`;

    const withClose = (label: string, run: () => void) => ({ label, run, cancel: true });
    const action =
        key === 'retryAccept'
            ? withClose(t('inviteAcceptVerify.retry'), onRetry)
            : key === 'verifyFailed'
              ? withClose(t('inviteAcceptVerify.retry'), onRetryVerify)
              : key === 'phoneMismatch'
                ? withClose(t('inviteAcceptVerify.verifyAgain'), onVerifyAgain)
                : key === 'ownCloud'
                  ? withClose(t('inviteAcceptVerify.openCloud'), onOpenOwnCloud)
                  : key === 'updateApp' && onUpdateApp
                    ? withClose(t('inviteAcceptVerify.update'), onUpdateApp)
                    : {
                          label: t(key === 'cloudGone' ? 'common.close' : 'inviteAccept.confirm'),
                          run: onClose,
                          cancel: false,
                      };
    const title = t(`${base}.title`);

    return (
        <AlertDialog
            open
            onOpenChange={next => !next && !acted.current && onClose()}
            title={NOT_AN_ERROR.has(key) ? title : <span className="text-destructive">{title}</span>}
            description={t(`${base}.description`)}
            cancelLabel={action.cancel ? t('common.close') : undefined}
            onCancel={
                action.cancel
                    ? () => {
                          acted.current = true;
                          onClose();
                      }
                    : undefined
            }
            confirmLabel={action.label}
            onConfirm={() => {
                acted.current = true;
                action.run();
            }}
        />
    );
};
