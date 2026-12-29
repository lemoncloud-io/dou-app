import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogTitle,
} from '@chatic/design-system-primitives/components/ui/alert-dialog';
import { cn } from '@chatic/design-system-primitives';

import { PLACE_DIALOG_TEXT } from './PlaceConfirmDialog';

interface PlaceNoticeDialogProps {
    open: boolean;
    title: string;
    description?: string;
    confirmLabel: string;
    onConfirm: () => void;
}

export const PlaceNoticeDialog = ({ open, title, description, confirmLabel, onConfirm }: PlaceNoticeDialogProps) => (
    <AlertDialog open={open}>
        <AlertDialogContent
            className="gap-0 overflow-hidden rounded-lg border-0 p-0 shadow-soft"
            onEscapeKeyDown={event => event.preventDefault()}
        >
            <div className="flex flex-col items-center gap-[22px] pt-[22px]">
                <div className="flex flex-col items-center gap-2 px-[22px] text-center">
                    <AlertDialogTitle
                        className={cn('text-heading font-semibold leading-[1.5] text-foreground', PLACE_DIALOG_TEXT)}
                    >
                        {title}
                    </AlertDialogTitle>
                    <AlertDialogDescription
                        className={cn(
                            'min-w-0 text-body font-medium leading-[1.45] tracking-[-0.08px] text-destructive',
                            PLACE_DIALOG_TEXT,
                            description ? '' : 'sr-only'
                        )}
                    >
                        {description || title}
                    </AlertDialogDescription>
                </div>
                <div className="flex w-full">
                    <AlertDialogAction
                        onClick={onConfirm}
                        className="mt-0 flex h-[52px] flex-1 items-center justify-center rounded-none border-0 border-t border-border bg-transparent text-body font-semibold text-foreground transition-colors hover:bg-muted"
                    >
                        {confirmLabel}
                    </AlertDialogAction>
                </div>
            </div>
        </AlertDialogContent>
    </AlertDialog>
);
