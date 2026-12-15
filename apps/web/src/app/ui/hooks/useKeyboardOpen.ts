import { useEffect, useState } from 'react';

export const KEYBOARD_MIN_PX = 120;

export const observeKeyboardHeight = (onChange: (height: number) => void): (() => void) => {
    if (typeof ResizeObserver === 'undefined') return () => undefined;

    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:var(--keyboard-height,0px);pointer-events:none;visibility:hidden';
    document.body.appendChild(probe);

    const observer = new ResizeObserver(entries => {
        for (const entry of entries) {
            onChange(entry.borderBoxSize?.[0]?.blockSize ?? (entry.target as HTMLElement).offsetHeight);
        }
    });
    observer.observe(probe, { box: 'border-box' });

    return () => {
        observer.disconnect();
        probe.remove();
    };
};

export const useKeyboardOpen = (): boolean => {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let injected = 0;
        let viewport = 0;
        const settle = () => setOpen(Math.max(injected, viewport) >= KEYBOARD_MIN_PX);

        const stopObserving = observeKeyboardHeight(height => {
            injected = height;
            settle();
        });

        const viewportApi = window.visualViewport;
        const readViewport = () => {
            viewport = viewportApi ? Math.max(0, window.innerHeight - viewportApi.height) : 0;
            settle();
        };
        viewportApi?.addEventListener('resize', readViewport);
        viewportApi?.addEventListener('scroll', readViewport);
        readViewport();

        return () => {
            stopObserving();
            viewportApi?.removeEventListener('resize', readViewport);
            viewportApi?.removeEventListener('scroll', readViewport);
        };
    }, []);

    return open;
};
