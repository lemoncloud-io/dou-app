import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Info, X } from 'lucide-react';

import { cn } from '../../utils';
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from './toast';
import { useToast } from './use-toast';

export const TOAST_DURATION_MS = 3000;

export const SNACKBAR_ERROR_DURATION_MS = 4000;

export const SNACKBAR_EDGE_GAP_PX = 16;

export const SNACKBAR_BAR_GAP_PX = 8;

export const SNACKBAR_OFFSET = `calc(max(var(--safe-bottom, 0px), var(--keyboard-height, 0px)) + max(var(--toast-lift, 0px) + ${SNACKBAR_BAR_GAP_PX}px, ${SNACKBAR_EDGE_GAP_PX}px))`;

export const SNACKBAR_CEILING = `calc(var(--snackbar-room, 100vh) - var(--safe-top, 0px) - ${SNACKBAR_EDGE_GAP_PX}px - var(--snackbar-stack, 0px))`;

const lifts = new Map<symbol, number>();

const publishLift = () => {
    const tallest = Math.max(0, ...lifts.values());
    const root = document.documentElement;
    if (tallest > 0) root.style.setProperty('--toast-lift', `${tallest}px`);
    else root.style.removeProperty('--toast-lift');
};

export const useToastLift = (px: number | null) => {
    const owner = useRef<symbol | null>(null);
    owner.current ??= Symbol('toast-lift');

    useLayoutEffect(() => {
        if (!px || px <= 0) return;
        const key = owner.current as symbol;
        lifts.set(key, px);
        publishLift();
        return () => {
            lifts.delete(key);
            publishLift();
        };
    }, [px]);
};

const rootPx = (name: string): number =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

const SAFE_OR_KEYBOARD = ['--safe-bottom', '--keyboard-height'] as const;

export const useToastLiftOverInset = (height: number | null, insetVars: readonly string[] = SAFE_OR_KEYBOARD) => {
    const [inset, setInset] = useState(0);
    useLayoutEffect(() => {
        setInset(Math.max(0, ...insetVars.map(rootPx)));
    }, [height, insetVars]);

    useToastLift(height ? Math.max(0, height - inset) : null);
};

const VIEWPORT_STYLE = {
    '--snackbar-offset': `min(${SNACKBAR_OFFSET}, ${SNACKBAR_CEILING})`,
    paddingBottom: 'var(--snackbar-offset)',
} as CSSProperties;

const stackHeight = (list: HTMLElement) => {
    const items = Array.from(list.children) as HTMLElement[];
    const total = items.reduce((sum, item) => sum + item.offsetHeight, 0);
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    return total + Math.max(0, items.length - 1) * gap;
};

const useStackHeight = () => {
    const ref = useRef<HTMLOListElement>(null);

    useLayoutEffect(() => {
        const list = ref.current;
        if (!list) return undefined;
        const publish = () => {
            list.style.setProperty('--snackbar-stack', `${stackHeight(list)}px`);
            list.style.setProperty('--snackbar-room', `${window.innerHeight}px`);
        };
        publish();
        window.addEventListener('resize', publish);
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
        observer?.observe(list);
        return () => {
            window.removeEventListener('resize', publish);
            observer?.disconnect();
        };
    }, []);

    return ref;
};

interface ToasterProps {
    viewportClassName?: string;
    label: string;
    closeLabel: string;
}

const BADGE = 'flex size-[26px] shrink-0 items-center justify-center rounded-full';

const ICONS = {
    default: (
        <span className={cn(BADGE, 'bg-primary/15 text-primary')} aria-hidden>
            <Check className="size-4" strokeWidth={2.75} />
        </span>
    ),
    destructive: (
        <span className={cn(BADGE, 'bg-toast-danger/15 text-toast-danger')} aria-hidden>
            <AlertTriangle className="size-4" strokeWidth={2.25} />
        </span>
    ),
    info: (
        <span className={cn(BADGE, 'bg-toast-foreground/10 text-toast-muted')} aria-hidden>
            <Info className="size-4" strokeWidth={2.25} />
        </span>
    ),
};

interface AutoCloseProps {
    open?: boolean;
    ms: number;
    onOpenChange?: (open: boolean) => void;
}

const handFocusToViewport = (anchor: HTMLElement | null) => {
    const toast = anchor?.closest('li');
    if (!toast?.contains(document.activeElement)) return;
    const viewport = toast.closest('ol');
    if (viewport instanceof HTMLElement) viewport.focus();
};

const AutoClose = ({ open, ms, onOpenChange }: AutoCloseProps) => {
    const anchorRef = useRef<HTMLSpanElement>(null);
    const onOpenChangeRef = useRef(onOpenChange);
    onOpenChangeRef.current = onOpenChange;

    // ratchet-allow useEffect -- the close timer is a setTimeout that must be cleared when the snackbar leaves or is replaced
    useEffect(() => {
        if (open === false || !Number.isFinite(ms)) return;
        const timer = setTimeout(
            () => {
                handFocusToViewport(anchorRef.current);
                onOpenChangeRef.current?.(false);
            },
            Math.max(0, ms)
        );
        return () => clearTimeout(timer);
    }, [open, ms]);

    return <span ref={anchorRef} hidden />;
};

const ACTION_SLOT =
    'flex shrink-0 items-center self-center [&>button]:rounded-full [&>button]:bg-primary/15 [&>button]:px-3 [&>button]:py-1.5 [&>button]:text-[13px] [&>button]:tracking-normal [&>button]:text-primary';

export const Toaster = ({ viewportClassName, label, closeLabel }: ToasterProps) => {
    const { toasts } = useToast();
    const viewportRef = useStackHeight();

    return (
        <ToastProvider duration={Infinity} swipeDirection="down">
            {toasts.map(({ id, title, description, action, variant, className, duration, ...props }) => {
                const isError = variant === 'destructive';
                const ms = duration ?? (isError || action ? SNACKBAR_ERROR_DURATION_MS : TOAST_DURATION_MS);
                return (
                    <Toast
                        key={id}
                        variant={variant}
                        className={cn(
                            'touch-none items-start gap-2.5 rounded-[14px] border-l-0 p-3',
                            'shadow-[0px_4px_4px_rgba(0,0,0,0.15),0px_1px_1.5px_rgba(0,0,0,0.3)]',
                            'data-[state=open]:animate-snackbar-in data-[state=closed]:animate-snackbar-out data-[state=closed]:pointer-events-none',
                            'motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none',
                            className
                        )}
                        duration={Infinity}
                        {...props}
                    >
                        <AutoClose open={props.open} ms={ms} onOpenChange={props.onOpenChange} />
                        {ICONS[variant ?? 'default']}
                        <div className="flex min-h-[26px] min-w-0 flex-1 flex-col justify-center gap-0.5">
                            {title && (
                                <ToastTitle className="text-[14px] leading-snug tracking-normal">{title}</ToastTitle>
                            )}
                            {description && (
                                <ToastDescription className="line-clamp-2 text-[12.5px] leading-[1.45] tracking-normal">
                                    {description}
                                </ToastDescription>
                            )}
                        </div>
                        {action && <div className={ACTION_SLOT}>{action}</div>}
                        {isError && (
                            <ToastClose
                                aria-label={closeLabel}
                                className="-m-1 flex size-[34px] items-center justify-center rounded-full text-toast-muted"
                            >
                                <X className="size-[18px]" aria-hidden />
                            </ToastClose>
                        )}
                    </Toast>
                );
            })}
            <ToastViewport
                ref={viewportRef}
                className={cn(
                    'bottom-0 top-auto transition-[padding-bottom] duration-200 motion-reduce:transition-none',
                    viewportClassName
                )}
                style={VIEWPORT_STYLE}
                label={label}
            />
        </ToastProvider>
    );
};
