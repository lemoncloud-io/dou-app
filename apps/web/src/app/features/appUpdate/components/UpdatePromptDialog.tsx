import { useTranslation } from 'react-i18next';

import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogTitle,
    AlertDialogDescription,
    AlertDialogCancel,
    AlertDialogAction,
} from '@chatic/design-system-primitives/components/ui/alert-dialog';

interface UpdatePromptDialogProps {
    open: boolean;
    onDismiss: () => void;
    onUpdate: () => void;
}

export const UpdatePromptDialog = ({ open, onDismiss, onUpdate }: UpdatePromptDialogProps) => {
    const { t } = useTranslation();

    return (
        <AlertDialog open={open} onOpenChange={isOpen => !isOpen && onDismiss()}>
            <AlertDialogContent className="gap-0 overflow-hidden rounded-lg border-0 p-0 shadow-soft">
                <div className="flex flex-col items-center gap-[22px] pt-[22px]">
                    <div className="flex flex-col items-center gap-2 px-[22px] text-center">
                        <AlertDialogTitle className="text-heading font-semibold leading-[1.5] text-foreground">
                            {t('appUpdate.title')}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-body font-medium leading-[1.45] tracking-[-0.16px] text-muted-foreground">
                            {t('appUpdate.description')}
                        </AlertDialogDescription>
                    </div>

                    <div className="flex w-full">
                        <AlertDialogCancel className="mt-0 flex h-[52px] flex-1 items-center justify-center rounded-none border-0 border-r border-t border-border bg-transparent text-body font-medium text-muted-foreground transition-colors hover:bg-muted">
                            {t('appUpdate.later')}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={onUpdate}
                            className="flex h-[52px] flex-1 items-center justify-center rounded-none border-0 border-t border-border bg-transparent text-body font-semibold text-foreground transition-colors hover:bg-muted"
                        >
                            {t('appUpdate.update')}
                        </AlertDialogAction>
                    </div>
                </div>
            </AlertDialogContent>
        </AlertDialog>
    );
};
