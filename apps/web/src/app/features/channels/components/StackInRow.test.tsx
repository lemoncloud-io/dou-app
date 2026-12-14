import { render } from '@testing-library/react';

import { StackInRow } from './StackInRow';

describe('StackInRow', () => {
    beforeEach(() => {
        window.matchMedia = jest.fn(() => ({ matches: false }) as MediaQueryList);
        HTMLElement.prototype.animate = jest.fn(() => ({
            cancel: jest.fn(),
            onfinish: null,
            oncancel: null,
        })) as unknown as HTMLElement['animate'];
    });

    it('opens the row and clips the content box inside it while an entering row stacks in', () => {
        const { container } = render(
            <StackInRow enter data-chat-no={3}>
                <p>hello</p>
            </StackInRow>
        );

        const row = container.querySelector<HTMLElement>('[data-chat-no="3"]');
        const content = row?.firstElementChild as HTMLElement;
        expect(row?.style.display).toBe('grid');
        expect(row?.animate).toHaveBeenCalled();
        expect(content.tagName).toBe('DIV');
        expect(content.style.clipPath).toBe('inset(-100vh -100vw 0)');
        expect(content.firstElementChild?.tagName).toBe('P');
    });

    it('leaves a row that did not enter unwrapped, and keeps its shape when it turns pending later', () => {
        const { container, rerender } = render(
            <StackInRow enter={false} data-chat-no={4}>
                <p>hello</p>
            </StackInRow>
        );
        rerender(
            <StackInRow enter data-chat-no={4}>
                <p>hello</p>
            </StackInRow>
        );

        const row = container.querySelector<HTMLElement>('[data-chat-no="4"]');
        expect(row?.firstElementChild?.tagName).toBe('P');
        expect(row?.style.display).toBe('');
    });
});
