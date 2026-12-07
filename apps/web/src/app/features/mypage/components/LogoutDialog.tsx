import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../../channels/components/ConfirmDialog';

interface LogoutDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    description?: string;
}

export const LogoutDialog = ({ isOpen, onClose, onConfirm, description }: LogoutDialogProps) => {
    const { t } = useTranslation();

    return (
        <ConfirmDialog
            open={isOpen}
            onOpenChange={open => !open && onClose()}
            title={t('mypage.logoutDialog.title')}
            description={description}
            confirmLabel={t('mypage.logoutDialog.confirm')}
            onConfirm={onConfirm}
            variant="warning"
        />
    );
};
