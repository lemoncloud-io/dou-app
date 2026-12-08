import { useTranslation } from 'react-i18next';

import { ChevronLeft } from 'lucide-react';

import { FloatingButton } from '@chatic/design-system-components-mobile';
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
                    <div className="flex shrink-0 flex-col gap-2 px-4 pb-2">
                        <div className="relative flex h-[52px] items-center justify-center">
                            <button
                                type="button"
                                onClick={onBack}
                                className="absolute left-0 -ml-1 rounded-full p-1"
                                aria-label={t('common.back')}
                            >
                                <ChevronLeft size={24} strokeWidth={2} />
                            </button>
                            <span className="text-[15px] font-semibold text-foreground">
                                {t('inviteAcceptVerify.progress', { step: STEP, total: STEPS })}
                            </span>
                        </div>
                        <div
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={STEPS}
                            aria-valuenow={STEP}
                            className="h-1 w-full overflow-hidden rounded-full bg-input-border"
                        >
                            <div className="h-full bg-point-blue" style={{ width: `${(STEP / STEPS) * 100}%` }} />
                        </div>
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pt-4">
                        <div className="flex flex-col gap-2 px-4">
                            <h2 className="break-keep text-center text-[20px] font-bold leading-[27px] text-foreground">
                                {t('inviteAcceptVerify.title')}
                            </h2>
                            {last4 && (
                                <p className="break-keep text-center text-[14px] font-medium leading-[20px] text-description">
                                    {t('inviteAcceptVerify.subtitle', { last4 })}
                                </p>
                            )}
                        </div>

                        <PhoneVerifyFields state={fields} autoFocusPhone />
                    </div>

                    <div className="shrink-0">
                        <FloatingButton
                            label={t('inviteAcceptVerify.confirm')}
                            loading={submit.loading}
                            disabled={submit.disabled}
                            onClick={submit.onSubmit}
                        />
                        <KeyboardSafeAreaSpacer />
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};
