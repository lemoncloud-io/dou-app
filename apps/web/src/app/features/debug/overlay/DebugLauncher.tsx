import { useRef, useState } from 'react';

import { Bug } from 'lucide-react';

import { deviceStore } from '../../../storage';

export const DEBUG_LAUNCHER_POSITION_KEY = 'chatic.debugLauncher.position';

const DRAG_THRESHOLD_PX = 5;

export interface LauncherOffset {
    right: number;
    top: number;
}

export const clampLauncherOffset = (
    offset: LauncherOffset,
    size: { width: number; height: number },
    viewport: { width: number; height: number; safeTop?: number; safeBottom?: number }
): LauncherOffset => {
    const minTop = viewport.safeTop ?? 0;
    const maxTop = Math.max(minTop, viewport.height - (viewport.safeBottom ?? 0) - size.height);
    return {
        right: Math.min(Math.max(0, offset.right), Math.max(0, viewport.width - size.width)),
        top: Math.min(Math.max(minTop, offset.top), maxTop),
    };
};

const readInset = (name: string): number => {
    const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(value) ? value : 0;
};

export const readLauncherOffset = (raw: string | null): LauncherOffset | null => {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw) as Partial<LauncherOffset> | null;
        if (!parsed || !Number.isFinite(parsed.right) || !Number.isFinite(parsed.top)) return null;
        return { right: parsed.right as number, top: parsed.top as number };
    } catch {
        return null;
    }
};

interface DragState {
    pointerId: number;
    startX: number;
    startY: number;
    fromRight: number;
    fromTop: number;
    moved: boolean;
}

export const DebugLauncher = ({ onOpen }: { onOpen: () => void }) => {
    const [offset, setOffset] = useState<LauncherOffset | null>(() =>
        readLauncherOffset(deviceStore.get(DEBUG_LAUNCHER_POSITION_KEY))
    );
    const offsetRef = useRef(offset);
    const dragRef = useRef<DragState | null>(null);
    const suppressClickRef = useRef(false);

    const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 || dragRef.current) return;
        suppressClickRef.current = false;
        const rect = e.currentTarget.getBoundingClientRect();
        dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            fromRight: rect.right - e.clientX,
            fromTop: e.clientY - rect.top,
            moved: false,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        if (!drag.moved) {
            if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
            drag.moved = true;
        }
        const { clientWidth, clientHeight } = document.documentElement;
        const next = clampLauncherOffset(
            { right: clientWidth - (e.clientX + drag.fromRight), top: e.clientY - drag.fromTop },
            { width: e.currentTarget.offsetWidth, height: e.currentTarget.offsetHeight },
            {
                width: clientWidth,
                height: clientHeight,
                safeTop: readInset('--safe-top'),
                safeBottom: readInset('--safe-bottom'),
            }
        );
        offsetRef.current = next;
        setOffset(next);
    };

    const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        dragRef.current = null;
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        if (!drag.moved) return;
        suppressClickRef.current = true;
        if (offsetRef.current) deviceStore.set(DEBUG_LAUNCHER_POSITION_KEY, JSON.stringify(offsetRef.current));
    };

    const onClick = () => {
        if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
        }
        onOpen();
    };

    return (
        <button
            type="button"
            aria-label="Open debug panel"
            title="Drag to move"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClick={onClick}
            style={
                offset
                    ? {
                          right: `min(${offset.right}px, calc(100% - 5.5rem))`,
                          top: `min(${offset.top}px, calc(100dvh - var(--safe-bottom,0px) - 2.5rem))`,
                      }
                    : undefined
            }
            className={`fixed z-50 flex touch-none select-none items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 py-1.5 font-mono text-xs text-muted-foreground shadow-lg backdrop-blur transition-colors hover:text-foreground ${
                offset ? '' : 'right-4 top-[calc(var(--safe-top,0px)+0.75rem)]'
            }`}
        >
            <Bug size={13} />
            debug
        </button>
    );
};
