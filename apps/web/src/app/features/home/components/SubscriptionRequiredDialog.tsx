import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { useNavigateWithTransition } from '../../../navigation/usePageTransition';
import { ROUTES } from '../../../routes/paths';

interface SubscriptionRequiredDialogProps {
    open: boolean;
    onClose: () => void;
}

export const SubscriptionRequiredDialog = ({ open, onClose }: SubscriptionRequiredDialogProps) => {
    const { t } = useTranslation();
    const navigate = useNavigateWithTransition();
    const titleId = useId();

    if (!open) return null;

    const handleSubscribe = () => {
        onClose();
        navigate(ROUTES.subscription.guide);
    };

    return createPortal(
        <div
            role="presentation"
            className="fixed inset-0 z-[200] flex items-center justify-center bg-[rgba(34,35,37,0.38)]"
            onClick={event => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full max-w-[min(311px,calc(100%-48px))] rounded-[12px] bg-white shadow-[0px_0px_8px_0px_rgba(0,0,0,0.08)] dark:bg-card"
            >
                <div className="flex flex-col items-center gap-2 px-[22px] py-[22px]">
                    <p
                        id={titleId}
                        className="whitespace-pre-line text-center text-[18px] font-semibold leading-[1.5] text-foreground"
                    >
                        {t('subscriptionRequired.title')}
                    </p>
                    <p className="whitespace-pre-line text-center text-[16px] font-medium leading-[1.45] tracking-[-0.01em] text-[#84888F]">
                        {t('subscriptionRequired.description')}
                    </p>
                </div>

                <div className="flex border-t border-[#EAEAEC]">
                    <button
                        onClick={onClose}
                        className="flex flex-1 items-center justify-center border-r border-[#EAEAEC] py-[14px] text-[16px] font-medium leading-[1.5] tracking-[-0.01em] text-[#84888F]"
                    >
                        {t('subscriptionRequired.cancel')}
                    </button>
                    <button
                        onClick={handleSubscribe}
                        className="flex flex-1 items-center justify-center py-[14px] text-[16px] font-semibold leading-[1.5] tracking-[-0.01em] text-foreground"
                    >
                        {t('subscriptionRequired.subscribe')}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};
