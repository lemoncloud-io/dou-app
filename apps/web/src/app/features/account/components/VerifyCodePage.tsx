import { ChevronLeft, HelpCircle, Loader2, X } from 'lucide-react';
import { FloatingButton, IconButton } from '@chatic/design-system-components-mobile';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';

import { KeyboardAwareLayout } from '../../../ui/layouts';
import { VerificationCodeInput } from '../../../ui/components/VerificationCodeInput';
import { formatCountdown, VERIFICATION_CODE_LENGTH, VERIFICATION_TIMER_SECONDS } from '../../../utils';
import { DouLogo } from './DouLogo';

interface VerifyCodePageProps {
    translationPrefix: string;
    onVerify: (code: string) => Promise<boolean>;
    onResend?: () => Promise<void>;
}

export const VerifyCodePage = ({ translationPrefix, onVerify, onResend }: VerifyCodePageProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const [code, setCode] = useState('');
    const [timeLeft, setTimeLeft] = useState(VERIFICATION_TIMER_SECONDS);
    const [showTooltip, setShowTooltip] = useState(false);
    const [loadingState, setLoadingState] = useState<'idle' | 'verifying' | 'resending'>('idle');
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const startTimer = useCallback(() => {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    if (timerRef.current) clearInterval(timerRef.current);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    }, []);

    useEffect(() => {
        startTimer();
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [startTimer]);

    const handleResend = async () => {
        setLoadingState('resending');
        try {
            await onResend?.();
            setTimeLeft(VERIFICATION_TIMER_SECONDS);
            setCode('');
            startTimer();
        } finally {
            setLoadingState('idle');
        }
    };

    const handleComplete = async () => {
        setLoadingState('verifying');
        try {
            const success = await onVerify(code);
            if (!success) return;
        } finally {
            setLoadingState('idle');
        }
    };

    const isComplete = code.length === VERIFICATION_CODE_LENGTH;

    useEffect(() => {
        if (isComplete && loadingState === 'idle') {
            handleComplete();
        }
    }, [isComplete]);

    return (
        <KeyboardAwareLayout
            header={
                <header className="flex items-center px-[6px]">
                    <IconButton
                        onClick={() => navigate(-1)}
                        label={t('common.back')}
                        icon={<ChevronLeft size={26} strokeWidth={2} />}
                    />
                </header>
            }
            footer={
                <FloatingButton
                    label={t(`${translationPrefix}.complete`)}
                    disabled={!isComplete}
                    loading={loadingState === 'verifying'}
                    onClick={handleComplete}
                />
            }
        >
            <div className="flex flex-col items-center gap-[36px] pt-[28px]">
                <DouLogo />

                <div className="flex w-full flex-col gap-[22px]">
                    <div className="flex flex-col gap-[6px] px-4">
                        <h1 className="text-[22px] font-bold leading-[1.35] tracking-[0.11px]">
                            {t(`${translationPrefix}.verificationTitle`)}
                        </h1>
                        <p className="text-[16px] font-medium leading-[1.45] tracking-[-0.24px] text-description">
                            {t(`${translationPrefix}.verificationDescription`)}
                        </p>
                    </div>

                    <div className="flex flex-col gap-[22px]">
                        <VerificationCodeInput value={code} onChange={setCode} />

                        <div className="flex items-center justify-between px-6">
                            <div className="flex items-center gap-px">
                                <div className="flex items-center gap-[2px] text-[14px] font-medium tracking-[-0.28px] text-label">
                                    <span>{t(`${translationPrefix}.timeRemaining`)}</span>
                                    <span className="w-[40px]">{formatCountdown(timeLeft)}</span>
                                </div>
                                <button
                                    aria-label={t('common.help')}
                                    type="button"
                                    onClick={() => setShowTooltip(prev => !prev)}
                                    className="text-description"
                                >
                                    <HelpCircle size={18} />
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={handleResend}
                                disabled={loadingState === 'resending'}
                                className="text-[15px] font-semibold text-main-accent underline disabled:opacity-50"
                            >
                                {loadingState === 'resending' ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    t(`${translationPrefix}.resend`)
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {showTooltip && (
                <div className="mx-6 mt-4">
                    <div className="relative rounded-[8px] bg-card px-[10px] py-[10px] pr-[16px] shadow-[0px_0px_3px_0px_rgba(0,0,0,0.18)]">
                        <div className="absolute -top-[7px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[8px] border-b-[8px] border-x-transparent border-b-card" />
                        <button
                            aria-label={t('common.close')}
                            type="button"
                            onClick={() => setShowTooltip(false)}
                            className="absolute right-[6px] top-[7px] text-description"
                        >
                            <X size={16} />
                        </button>
                        <p className="whitespace-pre-line text-[13px] font-medium leading-[1.45] tracking-[-0.325px] text-label">
                            {t(`${translationPrefix}.tooltip`)}
                        </p>
                    </div>
                </div>
            )}
        </KeyboardAwareLayout>
    );
};
