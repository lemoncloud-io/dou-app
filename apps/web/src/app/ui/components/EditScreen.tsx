import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { unstable_useBlocker as useBlocker } from 'react-router-dom';

import { IconBack, IconSpinner } from '@chatic/design-system-assets/icons';
import { IconButton, Text } from '@chatic/design-system-components-mobile';
import { AlertDialog, ModalTopBar } from '@chatic/design-system-patterns-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';

import { isAppRewindLanding } from '../../navigation/stackDepth';
import { KeyboardAwareLayout, fixedViewportScreen } from '../layouts/KeyboardAwareLayout';
import { KeyboardSafeAreaSpacer } from '../layouts/KeyboardSafeAreaSpacer';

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
    onSubmit: () => Promise<boolean>;
    onSaved?: () => void;
    onLeave: () => void;
    children: ReactNode;
}

interface LeaveGuardProps {
    exit: EditScreenExitCopy;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onLeave: (go?: () => void) => void;
}

const LeaveGuard = ({ exit, open, onOpenChange, onLeave }: LeaveGuardProps) => (
    <AlertDialog
        open={open}
        onOpenChange={onOpenChange}
        title={exit.title}
        description={exit.description}
        cancelLabel={exit.continueLabel}
        confirmLabel={exit.leaveLabel}
        onConfirm={() => onLeave()}
    />
);

interface PageLeaveGuardProps extends LeaveGuardProps {
    holds: () => boolean;
    saving: boolean;
}

const PageLeaveGuard = ({ holds, saving, exit, open, onOpenChange, onLeave }: PageLeaveGuardProps) => {
    const blocker = useBlocker(({ historyAction }) => historyAction === 'POP' && !isAppRewindLanding() && holds());
    const held = blocker.state === 'blocked';

    // ratchet-allow useEffect -- a back pressed during a save is dropped, not asked about once the save ends
    useEffect(() => {
        if (saving && blocker.state === 'blocked') blocker.reset();
    }, [saving, blocker]);

    return (
        <LeaveGuard
            exit={exit}
            open={open || (held && !saving)}
            onOpenChange={next => {
                if (next) return;
                onOpenChange(false);
                if (blocker.state === 'blocked') blocker.reset();
            }}
            onLeave={() => onLeave(blocker.state === 'blocked' ? blocker.proceed : undefined)}
        />
    );
};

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
    onSaved,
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

    const releasedRef = useRef(false);

    const leaveBy = (go: () => void) => {
        releasedRef.current = true;
        go();
    };

    const requestLeave = () => {
        if (saving) return;
        if (exit && dirty) setGuardOpen(true);
        else leaveBy(onLeave);
    };

    const submit = async () => {
        if (await onSubmit()) leaveBy(onSaved ?? onLeave);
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
                    onClick={() => void submit()}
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

    const guardProps = {
        open: guardOpen,
        onOpenChange: setGuardOpen,
        onLeave: (go: () => void = onLeave) => {
            setGuardOpen(false);
            leaveBy(go);
        },
    };

    if (container === 'page') {
        return (
            <KeyboardAwareLayout className={fixedViewportScreen} headerSafeArea={false} header={header}>
                {children}
                {exit && (
                    <PageLeaveGuard
                        {...guardProps}
                        exit={exit}
                        saving={saving}
                        holds={() => (dirty || saving) && !releasedRef.current}
                    />
                )}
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
                {exit && <LeaveGuard {...guardProps} exit={exit} />}
            </DialogContent>
        </Dialog>
    );
};
