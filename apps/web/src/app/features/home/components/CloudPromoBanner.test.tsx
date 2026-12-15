import '@testing-library/jest-dom';

import { act, render, screen } from '@testing-library/react';

import { CloudPromoBanner } from './CloudPromoBanner';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

let isVisible = true;
const dismiss = jest.fn();
jest.mock('../hooks/useCloudPromo', () => ({ useCloudPromo: () => ({ isVisible, dismiss }) }));

const animations: { options: KeyframeAnimationOptions; onfinish: (() => void) | null }[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalMatchMedia = window.matchMedia;

beforeEach(() => {
    jest.clearAllMocks();
    isVisible = true;
    animations.length = 0;
    window.matchMedia = jest.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.animate = jest.fn((_keyframes, options) => {
        const animation = { options: options as KeyframeAnimationOptions, onfinish: null, cancel: jest.fn() };
        animations.push(animation);
        return animation as unknown as Animation;
    });
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    window.matchMedia = originalMatchMedia;
});

describe('CloudPromoBanner', () => {
    it('puts the horizontal gutter on a wrapper as PADDING, never as a margin on the card', () => {
        const { container } = render(<CloudPromoBanner hasOwnedCloud={false} className="pb-2" />);

        const wrapper = container.firstElementChild?.firstElementChild as HTMLElement;
        expect(wrapper.className).toContain('px-4');
        expect(wrapper.className).toContain('pb-2');

        const card = wrapper.firstElementChild as HTMLElement;
        expect(card.className).toContain('w-full');
        expect(card.className).not.toMatch(/\bm[xlr]-/);
    });

    it('renders nothing at all when hidden, so the gutter leaves no empty box', () => {
        isVisible = false;

        const { container } = render(<CloudPromoBanner hasOwnedCloud={false} className="pb-2" />);

        expect(container).toBeEmptyDOMElement();
    });

    it('offers the action link only when a handler is supplied', () => {
        const { rerender } = render(<CloudPromoBanner hasOwnedCloud={false} />);
        expect(screen.queryByRole('button', { name: /cloudPromo\.action/ })).not.toBeInTheDocument();

        rerender(<CloudPromoBanner hasOwnedCloud={false} onAddCloud={jest.fn()} />);
        expect(screen.getByRole('button', { name: /cloudPromo\.action/ })).toBeInTheDocument();
    });

    it('stays still when it is already there and collapses away once dismissed', () => {
        const { rerender } = render(<CloudPromoBanner hasOwnedCloud={false} />);
        expect(animations).toHaveLength(0);

        isVisible = false;
        rerender(<CloudPromoBanner hasOwnedCloud={false} />);

        expect(screen.getByText('cloudPromo.title')).toBeInTheDocument();
        expect(animations).toHaveLength(1);

        act(() => animations[0].onfinish?.());

        expect(screen.queryByText('cloudPromo.title')).not.toBeInTheDocument();
    });

    it('waits for the catalog before deciding, so a banner shown on load does not slide in', () => {
        const { rerender } = render(<CloudPromoBanner hasOwnedCloud={false} ready={false} />);
        expect(screen.queryByText('cloudPromo.title')).not.toBeInTheDocument();

        rerender(<CloudPromoBanner hasOwnedCloud={false} ready />);

        expect(screen.getByText('cloudPromo.title')).toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });
});
