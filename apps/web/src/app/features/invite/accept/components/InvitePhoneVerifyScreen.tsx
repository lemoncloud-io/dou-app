import { Trans, useTranslation } from 'react-i18next';

import { ChevronLeft } from 'lucide-react';

import { Button } from '@chatic/design-system-components-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';

import { KeyboardSafeAreaSpacer } from '../../../../ui/layouts/KeyboardSafeAreaSpacer';
import { PhoneVerifyFields } from '../../../auth/components/PhoneVerifyFields';
import type { PhoneVerifyFieldsState, PhoneVerifySubmitState } from '../../../auth/hooks/usePhoneVerify';

const STEP = 2;
const STEPS = 3;

interface InvitePhoneVerifyScreenProps {
    last4?: string;
    fields: PhoneVerifyFieldsState;
    submit: PhoneVerifySubmitState;
    onBack: () => void;
}

export const InvitePhoneVerifyScreen = ({ last4, fields, submit, onBack }: InvitePhoneVerifyScreenProps) => {
    const { t } = useTranslation();

    return (
        <Dialog open onOpenChange={value => !value && onBack()}>
            <DialogContent
                className="grid-rows-[minmax(0,1fr)] top-[50%] h-full max-h-none max-w-app rounded-none p-0 sm:rounded-none"
                hideClose
            >
                <DialogTitle className="sr-only">{t('inviteAcceptVerify.title')}</DialogTitle>
                <DialogDescription className="sr-only">
                    {t('inviteAcceptVerify.subtitle', { last4: last4 ?? '' })}
                </DialogDescription>

                <div className="flex h-full min-w-0 flex-col pt-safe-top">
                    <div className="flex h-14 shrink-0 items-center gap-1 px-2">
                        <button
                            type="button"
                            onClick={onBack}
                            className="flex size-11 items-center justify-center"
                            aria-label={t('common.back')}
                        >
                            <ChevronLeft size={24} strokeWidth={2} />
                        </button>
                        <span className="text-[13px] text-description">
                            {t('inviteAcceptVerify.progress', { step: STEP, total: STEPS })}
                        </span>
                    </div>
                    <div
                        role="progressbar"
                        aria-valuemin={1}
                        aria-valuemax={STEPS}
                        aria-valuenow={STEP}
                        aria-label={t('inviteAcceptVerify.progressLabel')}
                        className="mx-5 h-1 shrink-0 overflow-hidden rounded-full bg-input-border"
                    >
                        <div
                            className="h-full rounded-full bg-brand-ink dark:bg-foreground"
                            style={{ width: `${(STEP / STEPS) * 100}%` }}
                        />
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pt-7">
                        <div className="flex flex-col gap-2 px-5">
                            <h2 className="break-keep text-[22px] font-bold leading-[30px] text-foreground">
                                {t('inviteAcceptVerify.title')}
                            </h2>
                            {last4 && (
                                <p className="break-keep text-[14px] leading-[21px] text-description">
                                    <Trans
                                        i18nKey="inviteAcceptVerify.subtitleRich"
                                        values={{ last4 }}
                                        components={{ b: <b className="font-bold text-foreground" /> }}
                                    />
                                </p>
                            )}
                        </div>

                        <PhoneVerifyFields state={fields} autoFocusPhone />
                    </div>

                    <div className="shrink-0 bg-background px-5 pb-4 pt-3">
                        <Button
                            size="lg"
                            fullWidth
                            loading={submit.loading}
                            disabled={submit.disabled}
                            onClick={submit.onSubmit}
                        >
                            {t('inviteAcceptVerify.confirm')}
                        </Button>
                    </div>
                    <KeyboardSafeAreaSpacer />
                </div>
            </DialogContent>
        </Dialog>
    );
};
