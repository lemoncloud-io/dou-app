export const OVERLAY_EXIT_TIMEOUT_MS = 450;

const OVERLAY_ROLES = ['menu', 'listbox', 'dialog', 'alertdialog'] as const;

const OVERLAY_SELECTOR = OVERLAY_ROLES.map(role => `[role="${role}"]`).join(', ');

const CLOSING_OVERLAY_SELECTOR = OVERLAY_ROLES.map(role => `[role="${role}"][data-state="closed"]`).join(', ');

const currentDocument = (root?: Document): Document | undefined =>
    root ?? (typeof document === 'undefined' ? undefined : document);

export const hasOverlay = (root?: Document): boolean => !!currentDocument(root)?.querySelector(OVERLAY_SELECTOR);

interface WaitForOverlayDismissalOptions {
    root?: Document;
    timeoutMs?: number;
}

export const waitForOverlayDismissal = ({
    root,
    timeoutMs = OVERLAY_EXIT_TIMEOUT_MS,
}: WaitForOverlayDismissalOptions = {}): Promise<void> => {
    const doc = currentDocument(root);
    if (!doc || !doc.querySelector(OVERLAY_SELECTOR)) return Promise.resolve();

    return new Promise<void>(resolve => {
        let settled = false;
        let observer: MutationObserver | undefined;
        let frame = 0;
        const settle = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            window.cancelAnimationFrame(frame);
            observer?.disconnect();
            resolve();
        };

        const watch = () => {
            if (settled) return;
            if (!doc.querySelector(CLOSING_OVERLAY_SELECTOR)) {
                settle();
                return;
            }
            observer = new MutationObserver(() => {
                if (!doc.querySelector(CLOSING_OVERLAY_SELECTOR)) settle();
            });
            observer.observe(doc.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['data-state'],
            });
        };

        const timer = window.setTimeout(settle, timeoutMs);
        frame = window.requestAnimationFrame(() => {
            frame = window.requestAnimationFrame(watch);
        });
    });
};
