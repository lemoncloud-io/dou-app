import { useTranslation } from 'react-i18next';

import { Button, TextLink } from '@chatic/design-system-components-mobile';
import { BottomSheet } from '@chatic/design-system-patterns-mobile';

import { AppleIcon, GoogleIcon } from '../../../mypage/components/SocialProviderIcons';
import type { SignInProvider } from '../../hooks/useProviderSignIn';
import type { NewAccountCheck } from '../../utils/newAccountCheck';

interface NewAccountCheckSheetProps {
    check: Exclude<NewAccountCheck, 'none'>;
    offersApple: boolean;
    pending: SignInProvider | null;
    onProvider: (provider: SignInProvider) => void;
    onQr: () => void;
    onContinueWithPhone: () => void;
    onClose: () => void;
}

export const NewAccountCheckSheet = ({
    check,
    offersApple,
    pending,
    onProvider,
    onQr,
    onContinueWithPhone,
    onClose,
}: NewAccountCheckSheetProps) => {
    const { t } = useTranslation();
    const busy = pending !== null;

    return (
        <BottomSheet
            open
            onOpenChange={value => !value && onClose()}
            title={t('newAccountCheck.title')}
            description={t(check === 'social' ? 'newAccountCheck.body' : 'newAccountCheck.bodyQr')}
            onClose={onClose}
            closeLabel={t('common.close')}
        >
            <div className="flex flex-col gap-5 px-4 pb-4 pt-1" data-testid="new-account-check">
                <p aria-hidden className="break-keep text-[15px] leading-[23px] text-description">
                    {t(check === 'social' ? 'newAccountCheck.body' : 'newAccountCheck.bodyQr')}
                </p>
                <div className="flex flex-col gap-2.5">
                    {check === 'social' ? (
                        <>
                            <Button
                                variant="outline"
                                size="lg"
                                fullWidth
                                disabled={busy}
                                loading={pending === 'google'}
                                icon={<GoogleIcon />}
                                onClick={() => onProvider('google')}
                            >
                                {t('newAccountCheck.google')}
                            </Button>
                            {offersApple && (
                                <Button
                                    tone="black"
                                    size="lg"
                                    fullWidth
                                    disabled={busy}
                                    loading={pending === 'apple'}
                                    icon={<AppleIcon />}
                                    onClick={() => onProvider('apple')}
                                >
                                    {t('newAccountCheck.apple')}
                                </Button>
                            )}
                        </>
                    ) : (
                        <Button variant="outline" size="lg" fullWidth onClick={onQr}>
                            {t('oneScreenLogin.qr')}
                        </Button>
                    )}
                </div>
                <TextLink className="self-center" disabled={busy} onClick={onContinueWithPhone}>
                    {t('newAccountCheck.firstTime')}
                </TextLink>
                <p className="break-keep text-center text-[13px] leading-[19px] text-description">
                    {t('newAccountCheck.cannotMerge')}
                </p>
            </div>
        </BottomSheet>
    );
};
