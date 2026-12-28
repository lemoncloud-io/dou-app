import * as Dialog from '@radix-ui/react-dialog';
import { Check } from 'lucide-react';
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { Button } from '@chatic/design-system-components-mobile';
import { ModalTopBar, SLIDE_MOTION, useSlidePresence } from '@chatic/design-system-patterns-mobile';

import { playGuide } from '../lib/guideMotion';
import { permissionCopyKey } from '../lib/permissionCopy';
import type { PermissionKind } from '../lib/permissionDecision';
import type { PermissionGuide } from '../stores/usePermissionStore';
import { PermissionArtwork } from './PermissionArtwork';

const SWAP = 'transition-[opacity,transform] duration-base ease-emphasized motion-reduce:transition-none';
const HEADLINE = 'text-balance text-[24px] font-bold leading-[1.35] tracking-[-0.3px] text-foreground';

export interface PermissionGuideScreenProps {
    guide: PermissionGuide;
    open: boolean;
    canOpenSettings: boolean;
    onConfirm: () => void;
    onAlternative: () => void;
    onClose: () => void;
    onClosed: () => void;
}

const GuideEntrance = ({ root, kind }: { root: RefObject<HTMLElement | null>; kind: PermissionKind }) => {
    // ratchet-allow useEffect -- plays the entrance on the attached elements through the animation API
    useEffect(() => (root.current ? playGuide(root.current, kind) : undefined), [root, kind]);
    return null;
};

const StepSwitch = () => (
    <span aria-hidden className="relative h-[25px] w-[42px] shrink-0 overflow-hidden rounded-full bg-control-idle">
        <span data-guide-part="switch-fill" className="absolute inset-0 bg-primary opacity-0" />
        <span data-guide-part="switch-thumb" className="absolute left-0.5 top-0.5 size-[21px] rounded-full bg-white" />
    </span>
);

export const PermissionGuideScreen = ({
    guide,
    open: isRequested,
    canOpenSettings,
    onConfirm,
    onAlternative,
    onClose,
    onClosed,
}: PermissionGuideScreenProps) => {
    const { t } = useTranslation();
    const { kind, variant, phase, alternative } = guide;
    const isGranted = phase === 'granted';
    const isReason = variant === 'reason';
    const [hasEntered, setHasEntered] = useState(false);
    const open = isRequested && hasEntered;
    const { mounted, shown, instant, ref, onTransitionEnd } = useSlidePresence<HTMLDivElement>(open, {
        onSettled: state => state === 'closed' && onClosed(),
    });

    useLayoutEffect(() => setHasEntered(true), []);

    const headline = t(isReason ? 'permissions.notifications.firstTitle' : permissionCopyKey(kind, 'headline'));
    const grantedTitle = t(permissionCopyKey(kind, 'granted'));
    const primary = isReason
        ? t('permissions.actions.continue')
        : variant === 'ask'
          ? t('permissions.actions.allow')
          : canOpenSettings
            ? t('permissions.actions.openSettings')
            : null;

    return (
        <Dialog.Root open={open} onOpenChange={next => !next && onClose()}>
            <Dialog.Portal forceMount>
                <div>
                    {mounted && (
                        <Dialog.Overlay forceMount className="fixed inset-0 z-[60]" style={{ pointerEvents: 'none' }} />
                    )}
                    {mounted && (
                        <Dialog.Content
                            forceMount
                            ref={ref}
                            data-testid="permission-guide"
                            data-variant={variant}
                            data-phase={phase}
                            onTransitionEnd={onTransitionEnd}
                            onInteractOutside={event => event.preventDefault()}
                            onOpenAutoFocus={event => {
                                event.preventDefault();
                                ref.current?.focus({ preventScroll: true });
                            }}
                            onCloseAutoFocus={event => event.preventDefault()}
                            className={cn(
                                'fixed inset-0 z-[60] flex flex-col bg-background outline-none',
                                instant ? 'transition-none' : SLIDE_MOTION,
                                shown ? 'translate-y-0' : 'translate-y-full'
                            )}
                        >
                            <GuideEntrance root={ref} kind={kind} />
                            {isReason ? (
                                <div className="h-[calc(var(--safe-top,0px)+3.75rem)] shrink-0" />
                            ) : (
                                <ModalTopBar onClose={onClose} closeLabel={t('common.close')} className="shrink-0" />
                            )}
                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
                                <div
                                    data-guide-part="art"
                                    aria-hidden
                                    className="relative mb-6 flex h-[190px] items-center justify-center overflow-hidden rounded-[18px] bg-muted"
                                >
                                    <PermissionArtwork
                                        kind={kind}
                                        sample={{
                                            sender: t('permissions.sample.sender'),
                                            message: t('permissions.sample.message'),
                                        }}
                                    />
                                    <span
                                        data-testid="permission-guide-check"
                                        className={cn(
                                            'absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground',
                                            'transition-transform duration-base ease-spring motion-reduce:transition-none',
                                            isGranted ? 'scale-100' : 'scale-0'
                                        )}
                                    >
                                        <Check className="size-4" strokeWidth={3} />
                                    </span>
                                </div>
                                <div data-guide-part="title" className="relative">
                                    <Dialog.Title aria-live="polite" className="sr-only">
                                        {isGranted ? grantedTitle : headline}
                                    </Dialog.Title>
                                    <p
                                        aria-hidden
                                        className={cn(HEADLINE, SWAP, isGranted && '-translate-y-2 opacity-0')}
                                        data-testid="permission-guide-headline"
                                    >
                                        {headline}
                                    </p>
                                    <p
                                        aria-hidden
                                        className={cn(
                                            HEADLINE,
                                            SWAP,
                                            'absolute inset-x-0 top-0',
                                            !isGranted && 'translate-y-2 opacity-0'
                                        )}
                                        data-testid="permission-guide-granted"
                                    >
                                        {grantedTitle}
                                    </p>
                                </div>
                                <Dialog.Description
                                    className={cn(!isReason && 'sr-only', isReason && 'mt-2 text-label')}
                                >
                                    {t(
                                        isReason
                                            ? 'permissions.notifications.firstReason'
                                            : permissionCopyKey(kind, 'reason')
                                    )}
                                </Dialog.Description>
                                {variant === 'settings' && (
                                    <div className={cn(SWAP, isGranted && 'opacity-0')}>
                                        <ol
                                            data-guide-part="steps"
                                            className="mt-5 divide-y divide-border rounded-[12px] border border-border text-[15px] text-foreground"
                                        >
                                            <li className="flex min-h-11 items-center px-3.5 py-2">
                                                {t('permissions.steps.openApp')}
                                            </li>
                                            <li className="flex min-h-11 items-center justify-between gap-2 px-3.5 py-2">
                                                {t('permissions.steps.turnOn', {
                                                    name: t(permissionCopyKey(kind, 'name')),
                                                })}
                                                <StepSwitch />
                                            </li>
                                        </ol>
                                    </div>
                                )}
                            </div>
                            <div
                                inert={isGranted}
                                className={cn(
                                    'flex shrink-0 flex-col gap-1 px-5 pb-[calc(var(--safe-bottom,0px)+20px)] pt-2',
                                    SWAP,
                                    isGranted && 'opacity-0'
                                )}
                            >
                                {primary && (
                                    <Button fullWidth size="lg" onClick={onConfirm}>
                                        {primary}
                                    </Button>
                                )}
                                {!isReason && alternative && (
                                    <Button
                                        variant="ghost"
                                        fullWidth
                                        onClick={onAlternative}
                                        className="h-11 text-label"
                                    >
                                        {alternative.label}
                                    </Button>
                                )}
                            </div>
                        </Dialog.Content>
                    )}
                </div>
            </Dialog.Portal>
        </Dialog.Root>
    );
};
