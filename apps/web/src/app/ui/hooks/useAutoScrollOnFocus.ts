import { useEffect } from 'react';

import { observeKeyboardHeight } from './useKeyboardOpen';

const NON_TEXT_INPUT_TYPES = new Set(['hidden', 'file', 'checkbox', 'radio', 'button', 'submit', 'range', 'color']);

const isEditableTextElement = (el: Element | null): el is HTMLElement => {
    if (!el) return false;
    if (el instanceof HTMLTextAreaElement) return true;
    if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.has(el.type);
    return false;
};

const isAutoScrollExcluded = (el: Element): boolean => !!el.closest('[data-no-autoscroll]');

const keyboardHeight = (): number =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--keyboard-height')) || 0;

const visibleBand = (el: HTMLElement, scroller: HTMLElement | null): { top: number; bottom: number } => {
    const vv = window.visualViewport;
    let top = vv ? vv.offsetTop : 0;
    let bottom = Math.min(top + (vv ? vv.height : window.innerHeight), window.innerHeight - keyboardHeight());

    if (scroller) {
        const box = scroller.getBoundingClientRect();
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
    }

    el.closest('[data-chrome-root]')
        ?.querySelectorAll<HTMLElement>('[data-chrome-overlay]')
        .forEach(overlay => {
            const rect = overlay.getBoundingClientRect();
            if (rect.height === 0) return;
            if (overlay.dataset.chromeOverlay === 'top') top = Math.max(top, rect.bottom);
            else bottom = Math.min(bottom, rect.top);
        });

    return { top, bottom };
};

const findScroller = (el: HTMLElement): HTMLElement | null => {
    for (let node = el.parentElement; node; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node);
        const scrollable = overflowY === 'auto' || overflowY === 'scroll';
        if (scrollable && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
};

const FOCUS_SETTLE_MS = 300;
const REVEAL_MARGIN = 44;

const isRevealCandidate = (el: Element | null): el is HTMLElement =>
    isEditableTextElement(el) && !isAutoScrollExcluded(el);

const revealIfHidden = (target: HTMLElement) => {
    const scroller = findScroller(target);
    const band = visibleBand(target, scroller);
    const rect = target.getBoundingClientRect();
    if (rect.top >= band.top && rect.bottom <= band.bottom) return;

    const delta =
        rect.bottom > band.bottom
            ? Math.min(rect.bottom + REVEAL_MARGIN - band.bottom, rect.top - band.top)
            : rect.top - REVEAL_MARGIN - band.top;
    if (!scroller) {
        window.scrollBy({ top: delta, behavior: 'smooth' });
        return;
    }
    const room = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
    const top = Math.max(-scroller.scrollTop, Math.min(delta, room));
    if (top !== 0) scroller.scrollBy({ top, behavior: 'smooth' });
};

export const useAutoScrollOnFocus = () => {
    useEffect(() => {
        if (typeof navigator === 'undefined' || navigator.maxTouchPoints === 0) return;

        let timer: ReturnType<typeof setTimeout> | undefined;

        const schedule = (target: HTMLElement, delay: number) => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                if (document.activeElement === target) revealIfHidden(target);
            }, delay);
        };

        const handleFocusIn = (event: FocusEvent) => {
            const target = event.target as Element | null;
            if (isRevealCandidate(target)) schedule(target, FOCUS_SETTLE_MS);
        };

        let lastKeyboard = 0;
        const stopWatching = observeKeyboardHeight(height => {
            const grew = height > lastKeyboard;
            lastKeyboard = height;
            const active = document.activeElement;
            if (grew && isRevealCandidate(active)) schedule(active, FOCUS_SETTLE_MS);
        });

        document.addEventListener('focusin', handleFocusIn);
        return () => {
            if (timer) clearTimeout(timer);
            stopWatching();
            document.removeEventListener('focusin', handleFocusIn);
        };
    }, []);
};
