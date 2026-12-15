import { act, renderHook } from '@testing-library/react';

import { useAutoScrollOnFocus } from './useAutoScrollOnFocus';

const VIEWPORT_HEIGHT = 800;
const KEYBOARD_HEIGHT = 336;

const setRect = (el: Element, top: number, height: number) => {
    el.getBoundingClientRect = () => ({
        top,
        bottom: top + height,
        height,
        left: 0,
        right: 0,
        width: 0,
        x: 0,
        y: top,
        toJSON: () => ({}),
    });
};

const makeScroller = (el: HTMLElement, { scrollHeight }: { scrollHeight: number }) => {
    el.style.overflowY = 'auto';
    Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
    Object.defineProperty(el, 'clientHeight', { value: VIEWPORT_HEIGHT, configurable: true });
    const scrollBy = jest.fn();
    el.scrollBy = scrollBy;
    return scrollBy;
};

const buildLayout = ({ fieldTop, withChrome = true }: { fieldTop: number; withChrome?: boolean }) => {
    document.body.innerHTML = '';

    const root = document.createElement('div');
    if (withChrome) root.setAttribute('data-chrome-root', '');

    const body = document.createElement('div');
    const field = document.createElement('input');
    body.appendChild(field);
    root.appendChild(body);

    const footer = document.createElement('div');
    footer.setAttribute('data-chrome-overlay', 'bottom');
    setRect(footer, VIEWPORT_HEIGHT - KEYBOARD_HEIGHT - 100, 100 + KEYBOARD_HEIGHT);
    root.appendChild(footer);

    document.body.appendChild(root);

    setRect(field, fieldTop, 48);
    setRect(body, 0, VIEWPORT_HEIGHT);
    const scrollBy = makeScroller(body, { scrollHeight: 1200 });

    return { field, scrollBy };
};

describe('useAutoScrollOnFocus', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        Object.defineProperty(navigator, 'maxTouchPoints', { value: 1, configurable: true });
        Object.defineProperty(window, 'visualViewport', {
            value: { offsetTop: 0, height: VIEWPORT_HEIGHT - KEYBOARD_HEIGHT },
            configurable: true,
        });
    });

    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
        document.documentElement.style.removeProperty('--keyboard-height');
    });

    const focusAndSettle = (field: HTMLElement) => {
        renderHook(() => useAutoScrollOnFocus());
        act(() => {
            field.focus();
            jest.advanceTimersByTime(300);
        });
    };

    it('scrolls a field hidden behind the docked CTA until it sits just above it', () => {
        const { field, scrollBy } = buildLayout({ fieldTop: 400 });

        focusAndSettle(field);

        expect(scrollBy).toHaveBeenCalledWith({ top: 128, behavior: 'smooth' });
    });

    it('이미 읽히는 영역 안에 있으면 스크롤하지 않는다', () => {
        const { field, scrollBy } = buildLayout({ fieldTop: 100 });

        focusAndSettle(field);

        expect(scrollBy).not.toHaveBeenCalled();
    });

    it('자체 chrome root가 없는 시트의 입력은 뒤 화면의 CTA에 영향받지 않는다', () => {
        const { field, scrollBy } = buildLayout({ fieldTop: 400, withChrome: false });

        focusAndSettle(field);

        expect(scrollBy).not.toHaveBeenCalled();
    });

    it('visualViewport가 줄지 않는 WebView에서는 --keyboard-height로 키보드를 걷어낸다', () => {
        Object.defineProperty(window, 'visualViewport', {
            value: { offsetTop: 0, height: VIEWPORT_HEIGHT },
            configurable: true,
        });
        Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true });
        document.documentElement.style.setProperty('--keyboard-height', `${KEYBOARD_HEIGHT}px`);

        const { field, scrollBy } = buildLayout({ fieldTop: 500, withChrome: false });

        focusAndSettle(field);

        expect(scrollBy).toHaveBeenCalledWith({ top: 128, behavior: 'smooth' });
    });

    it('keeps the field inside a scroller that ends above a CTA docked below it', () => {
        Object.defineProperty(window, 'visualViewport', {
            value: { offsetTop: 0, height: VIEWPORT_HEIGHT },
            configurable: true,
        });
        Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true });
        document.documentElement.style.setProperty('--keyboard-height', `${KEYBOARD_HEIGHT}px`);

        const { field, scrollBy } = buildLayout({ fieldTop: 340, withChrome: false });
        const scroller = field.parentElement as HTMLElement;
        setRect(scroller, 0, VIEWPORT_HEIGHT - KEYBOARD_HEIGHT - 84);

        focusAndSettle(field);

        expect(scrollBy).toHaveBeenCalledWith({ top: 52, behavior: 'smooth' });
    });

    it('stops at the end of the scroller instead of scrolling past its content', () => {
        const { field, scrollBy } = buildLayout({ fieldTop: 400 });
        const scroller = field.parentElement as HTMLElement;
        Object.defineProperty(scroller, 'scrollHeight', { value: 900, configurable: true });

        focusAndSettle(field);

        expect(scrollBy).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' });
    });

    describe('when the keyboard height arrives late', () => {
        let observers: Array<{ callback: ResizeObserverCallback; target?: Element }>;
        let original: unknown;

        const reportKeyboard = (height: number) =>
            act(() => {
                document.documentElement.style.setProperty('--keyboard-height', `${height}px`);
                for (const { callback, target } of [...observers]) {
                    callback(
                        [
                            {
                                target,
                                borderBoxSize: [{ blockSize: height, inlineSize: 0 }],
                            } as unknown as ResizeObserverEntry,
                        ],
                        {} as ResizeObserver
                    );
                }
                jest.advanceTimersByTime(300);
            });

        const settledLayout = () => {
            const layout = buildLayout({ fieldTop: 500, withChrome: false });
            setRect(layout.field.parentElement as HTMLElement, 0, VIEWPORT_HEIGHT - KEYBOARD_HEIGHT - 84);
            return layout;
        };

        beforeEach(() => {
            observers = [];
            original = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
            (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
                private readonly entry: { callback: ResizeObserverCallback; target?: Element };
                constructor(callback: ResizeObserverCallback) {
                    this.entry = { callback };
                    observers.push(this.entry);
                }
                observe(target: Element) {
                    this.entry.target = target;
                }
                disconnect() {
                    observers.splice(observers.indexOf(this.entry), 1);
                }
            };
            Object.defineProperty(window, 'visualViewport', {
                value: { offsetTop: 0, height: VIEWPORT_HEIGHT },
                configurable: true,
            });
            Object.defineProperty(window, 'innerHeight', { value: VIEWPORT_HEIGHT, configurable: true });
        });

        afterEach(() => {
            (globalThis as { ResizeObserver?: unknown }).ResizeObserver = original;
        });

        it('checks the focused field again once the keyboard has risen', () => {
            const { field, scrollBy } = buildLayout({ fieldTop: 500, withChrome: false });
            setRect(field.parentElement as HTMLElement, 0, VIEWPORT_HEIGHT - 84);

            focusAndSettle(field);
            expect(scrollBy).not.toHaveBeenCalled();

            setRect(field.parentElement as HTMLElement, 0, VIEWPORT_HEIGHT - KEYBOARD_HEIGHT - 84);
            reportKeyboard(KEYBOARD_HEIGHT);

            expect(scrollBy).toHaveBeenCalledWith({ top: 212, behavior: 'smooth' });
        });

        it('leaves the page alone when the keyboard goes down', () => {
            const { field, scrollBy } = settledLayout();
            setRect(field, 100, 48);
            renderHook(() => useAutoScrollOnFocus());
            reportKeyboard(KEYBOARD_HEIGHT);
            act(() => {
                field.focus();
                jest.advanceTimersByTime(300);
            });
            setRect(field, 500, 48);

            reportKeyboard(0);

            expect(scrollBy).not.toHaveBeenCalled();
        });

        it('leaves the page alone when no field has focus', () => {
            const { scrollBy } = settledLayout();
            renderHook(() => useAutoScrollOnFocus());

            reportKeyboard(KEYBOARD_HEIGHT);

            expect(scrollBy).not.toHaveBeenCalled();
        });
    });

    it('터치 기기가 아니면 아무것도 하지 않는다', () => {
        Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
        const { field, scrollBy } = buildLayout({ fieldTop: 400 });

        focusAndSettle(field);

        expect(scrollBy).not.toHaveBeenCalled();
    });
});
