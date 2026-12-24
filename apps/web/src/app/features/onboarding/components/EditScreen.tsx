import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { IconBack, IconSpinner } from '@chatic/design-system-assets/icons';
import { IconButton, Text } from '@chatic/design-system-components-mobile';
import { AlertDialog, ModalTopBar } from '@chatic/design-system-patterns-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';

import { KeyboardAwareLayout, fixedViewportScreen } from '../../../ui/layouts/KeyboardAwareLayout';
import { KeyboardSafeAreaSpacer } from '../../../ui/layouts/KeyboardSafeAreaSpacer';

export interface EditScreenExitCopy {
    title: string;
    description: string;
    leaveLabel: string;
    continueLabel: string;
}

export interface EditScreenProps {
    container: 'page' | 'dialog';
    open?: boolean;
    title: string;
    description?: string;
    doneLabel: string;
    canSubmit: boolean;
    saving: boolean;
    dirty: boolean;
    exit?: EditScreenExitCopy;
    onSubmit: () => void;
    onLeave: () => void;
    children: ReactNode;
}

export const EditScreen = ({
    container,
    open = true,
    title,
    description,
    doneLabel,
    canSubmit,
    saving,
    dirty,
    exit,
    onSubmit,
    onLeave,
    children,
}: EditScreenProps) => {
    const { t } = useTranslation();
    const [guardOpen, setGuardOpen] = useState(false);

    const [wasOpen, setWasOpen] = useState(open);

    if (wasOpen !== open) {
        setWasOpen(open);
        if (!open) setGuardOpen(false);
    }

    const requestLeave = () => {
        if (saving) return;
        if (exit && dirty) setGuardOpen(true);
        else onLeave();
    };

    const header = (
        <ModalTopBar
            title={title}
            leftSlot={
                <IconButton
                    icon={<IconBack className="size-[26px]" />}
                    label={t('common.back')}
                    onClick={requestLeave}
                    disabled={saving}
                />
            }
            rightSlot={
                <button
                    type="button"
                    onClick={onSubmit}
                    disabled={!canSubmit || saving}
                    aria-busy={saving}
                    className="flex min-h-11 min-w-11 items-center justify-center text-foreground disabled:text-placeholder"
                >
                    {saving && <IconSpinner aria-hidden="true" className="size-5 animate-spin" />}
                    <Text variant="body" className={saving ? 'sr-only' : 'whitespace-nowrap font-semibold'}>
                        {doneLabel}
                    </Text>
                </button>
            }
        />
    );

    const guard = exit && (
        <AlertDialog
            open={guardOpen}
            onOpenChange={setGuardOpen}
            title={exit.title}
            description={exit.description}
            cancelLabel={exit.leaveLabel}
            onCancel={() => {
                setGuardOpen(false);
                onLeave();
            }}
            confirmLabel={exit.continueLabel}
            onConfirm={() => undefined}
        />
    );

    if (container === 'page') {
        return (
            <KeyboardAwareLayout className={fixedViewportScreen} headerSafeArea={false} header={header}>
                {children}
                {guard}
            </KeyboardAwareLayout>
        );
    }

    return (
        <Dialog open={open} onOpenChange={next => !next && requestLeave()}>
            <DialogContent
                className="flex h-full max-h-[100dvh] w-full flex-col rounded-none bg-background p-0"
                hideClose
                variant="slide-up"
                style={{ paddingTop: 0, paddingBottom: 0 }}
            >
                <DialogTitle className="sr-only">{title}</DialogTitle>
                <DialogDescription className="sr-only">{description ?? title}</DialogDescription>

                <div className="flex h-full w-full flex-col">
                    {header}
                    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
                    <KeyboardSafeAreaSpacer />
                </div>
                {guard}
            </DialogContent>
        </Dialog>
    );
};
