import { useTranslation } from 'react-i18next';

import { Button, SubscriptionBadge } from '@chatic/design-system-components-mobile';
import { IconPlus } from '@chatic/design-system-assets/icons';

interface AddAccountButtonProps {
    onClick: () => void;
    label?: string;
}

export const AddAccountButton = ({ onClick, label }: AddAccountButtonProps) => {
    const { t } = useTranslation();

    return (
        <div className="p-4">
            <Button
                variant="outline"
                size="lg"
                fullWidth
                onClick={onClick}
                icon={<IconPlus className="size-6" />}
                trailingIcon={<SubscriptionBadge tier="pro" />}
            >
                {label ?? t('cloudSessionSheet.addAccount')}
            </Button>
        </div>
    );
};
