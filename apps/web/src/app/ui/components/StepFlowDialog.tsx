import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconBack, IconClose } from '@chatic/design-system-assets/icons';
import { Button, FloatingButton, IconButton, Text, Toast } from '@chatic/design-system-components-mobile';
import { AlertDialog, ModalTopBar } from '@chatic/design-system-patterns-mobile';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@chatic/design-system-primitives/components/ui/dialog';

import { useKeyboardOpen } from '../hooks/useKeyboardOpen';
import { CTA_BASE_PADDING, KeyboardSafeAreaSpacer, keyboardSafeBottom } from '../layouts/KeyboardSafeAreaSpacer';
import { WizardProgress } from './WizardProgress';

export interface StepFlowAction {
    label: string;
    onClick: () => void;
    disabled?: boolean;
}

export interface StepFlowStep {
    key: string;
    order: number;
    heading: string;
    description?: string;
    body?: ReactNode;
    primary: StepFlowAction;
    secondary?: StepFlowAction;
    progress?: { index: number; total: number };
    onBack?: () => void;
}

export interface StepFlowExitCopy {
    title: string;
    description: string;
    leaveLabel: string;
    continueLabel: string;
}

export interface StepFlowNotice {
    variant: 'positive' | 'error';
    message: string;
}

export interface StepFlowDialogProps {
    open: boolean;
    title: string;
    step: StepFlowStep;
    busy?: boolean;
    dirty?: boolean;
    closable?: boolean;
    exit?: StepFlowExitCopy;
    notice?: StepFlowNotice | null;
    closeLabel: string;
    onExit: () => void;
}

interface Shown {
    key: string;
    order: number;
    enter: 'none' | 'forward' | 'back';
}

const REPEAT_TAP_HOLD_MS = 300;

const ENTER = {
    none: '',
    forward: 'animate-in fade-in slide-in-from-right-8 duration-base ease-standard motion-reduce:animate-none',
    back: 'animate-in fade-in slide-in-from-left-8 duration-base ease-standard motion-reduce:animate-none',
} as const;

export const StepFlowDialog = ({
    open,
    title,
    step,
    busy = false,
    dirty = false,
    closable = true,
    exit,
    notice,
    closeLabel,
    onExit,
}: StepFlowDialogProps) => {
    const { t } = useTranslation();
    const keyboardOpen = useKeyboardOpen();
    const [guardOpen, setGuardOpen] = useState(false);
    const [shown, setShown] = useState<Shown>({ key: step.key, order: step.order, enter: 'none' });

    if (shown.key !== step.key) {
        setShown({ key: step.key, order: step.order, enter: step.order < shown.order ? 'back' : 'forward' });
    }

    const [wasOpen, setWasOpen] = useState(open);
    const [tapHeld, setTapHeld] = useState(false);

    if (wasOpen !== open) {
        setWasOpen(open);
        setShown({ key: step.key, order: step.order, enter: 'none' });
        if (!open) setGuardOpen(false);
    }

    const press = (action: StepFlowAction) => () => {
        if (tapHeld) return;
        setTapHeld(true);
        window.setTimeout(() => setTapHeld(false), REPEAT_TAP_HOLD_MS);
        action.onClick();
    };

    const requestExit = () => {
        if (busy || !closable) return;
        if (exit && dirty) setGuardOpen(true);
        else onExit();
    };

    const goBack = () => {
        if (!busy) step.onBack?.();
    };

    const leading = step.onBack ? (
        <IconButton
            icon={<IconBack className="size-[26px]" />}
            label={t('common.back')}
            onClick={goBack}
            disabled={busy}
        />
    ) : closable ? (
        <IconButton
            icon={<IconClose className="size-[26px]" />}
            label={closeLabel}
            onClick={requestExit}
            disabled={busy}
        />
    ) : undefined;

    return (
        <Dialog open={open} onOpenChange={next => !next && (step.onBack ? goBack() : requestExit())}>
            <DialogContent
                className="flex h-full max-h-[100dvh] w-full flex-col rounded-none bg-background p-0"
                hideClose
                variant="slide-up"
                style={{ paddingTop: 0, paddingBottom: 0 }}
            >
                <DialogTitle className="sr-only">{title}</DialogTitle>
                <DialogDescription className="sr-only">{step.description ?? step.heading}</DialogDescription>

                <div data-chrome-root className="relative flex h-full w-full flex-col overflow-x-hidden">
                    <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto', keyboardOpen && 'pb-16')}>
                        <div className="sticky top-0 z-20 shrink-0">
                            <ModalTopBar
                                title={
                                    step.progress
                                        ? t('stepFlow.progress', {
                                              step: step.progress.index,
                                              total: step.progress.total,
                                          })
                                        : undefined
                                }
                                leftSlot={leading}
                            />
                            {step.progress && (
                                <div className="px-4">
                                    <WizardProgress
                                        step={step.progress.index}
                                        total={step.progress.total}
                                        label={t('stepFlow.progressLabel')}
                                    />
                                </div>
                            )}
                        </div>

                        <div key={shown.key} data-step={shown.key} className={cn('flex flex-col', ENTER[shown.enter])}>
                            <div className="flex flex-col gap-2 px-4 pb-4 pt-6 text-center">
                                <Text
                                    as="h1"
                                    variant="title"
                                    className="whitespace-pre-line break-keep text-foreground"
                                >
                                    {step.heading}
                                </Text>
                                {step.description && (
                                    <Text
                                        variant="callout"
                                        className="whitespace-pre-line break-keep text-muted-foreground"
                                    >
                                        {step.description}
                                    </Text>
                                )}
                            </div>
                            <div className={cn('flex flex-col gap-8 pt-6', keyboardOpen ? 'pb-4' : 'pb-10')}>
                                {step.body}
                            </div>
                        </div>
                    </div>

                    <div
                        data-chrome-overlay="bottom"
                        className={cn('shrink-0', keyboardOpen && 'absolute inset-x-0 z-10')}
                        style={keyboardOpen ? { bottom: keyboardSafeBottom(CTA_BASE_PADDING) } : undefined}
                    >
                        {notice && (
                            <div className="pointer-events-none flex shrink-0 justify-center px-4 pb-2">
                                <Toast variant={notice.variant}>{notice.message}</Toast>
                            </div>
                        )}

                        <FloatingButton
                            label={step.primary.label}
                            loading={busy}
                            disabled={busy || tapHeld || step.primary.disabled}
                            onClick={press(step.primary)}
                            wrapperClassName={cn(keyboardOpen && 'bg-transparent pt-3 shadow-none before:hidden')}
                            link={
                                step.secondary && !keyboardOpen ? (
                                    <Button
                                        variant="ghost"
                                        tone="gray"
                                        size="sm"
                                        onClick={press(step.secondary)}
                                        disabled={busy || tapHeld || step.secondary.disabled}
                                    >
                                        {step.secondary.label}
                                    </Button>
                                ) : undefined
                            }
                        />
                    </div>
                    <KeyboardSafeAreaSpacer />
                </div>

                {exit && (
                    <AlertDialog
                        open={guardOpen}
                        onOpenChange={setGuardOpen}
                        title={exit.title}
                        description={exit.description}
                        cancelLabel={exit.continueLabel}
                        confirmLabel={exit.leaveLabel}
                        onConfirm={() => {
                            setGuardOpen(false);
                            onExit();
                        }}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
};
