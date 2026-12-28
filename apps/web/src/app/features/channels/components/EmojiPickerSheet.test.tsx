import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, within } from '@testing-library/react';

const EMOJI_NAMES: Record<string, string> = { '😀': 'grinning face' };
jest.mock('react-i18next', () => ({
    useTranslation: (ns?: string) => ({
        t: (key: string, options?: { defaultValue?: string }) =>
            ns === 'emoji' ? (EMOJI_NAMES[key] ?? options?.defaultValue ?? key) : key,
        i18n: { language: 'en' },
    }),
}));

import { EmojiPickerSheet, clampBubbleLeft } from './EmojiPickerSheet';
import { useRecentEmojiStore } from '../stores/useRecentEmojiStore';
import { LONG_PRESS_DELAY_MS, MOVE_CANCEL_PX } from '../utils/longPress';

const renderSheet = (open = true, onPick = jest.fn()) =>
    render(<EmojiPickerSheet open={open} onOpenChange={jest.fn()} onPick={onPick} />);

const setup = () => {
    const onPick = jest.fn();
    const view = renderSheet(true, onPick);
    return { onPick, view, emoji: screen.getByRole('button', { name: 'grinning face' }) };
};

const bubble = () => screen.queryByTestId('emoji-name-bubble');
const tap = (element: HTMLElement) => fireEvent.click(element, { detail: 1 });
const pointerAt = (element: HTMLElement, type: 'pointerdown' | 'pointermove', x: number, y: number) =>
    fireEvent(element, Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y }));
const hold = (element: HTMLElement) => {
    pointerAt(element, 'pointerdown', 100, 100);
    act(() => jest.advanceTimersByTime(LONG_PRESS_DELAY_MS));
};

beforeEach(() => {
    jest.useFakeTimers();
    useRecentEmojiStore.setState({ recent: [] });
});

afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe('EmojiPickerSheet — emoji names on long press', () => {
    it('labels each emoji with its name for assistive tech', () => {
        setup();
        expect(screen.getByRole('button', { name: 'grinning face' })).toHaveTextContent('😀');
    });

    it('a tap picks the emoji and shows no name', () => {
        const { onPick, emoji } = setup();

        fireEvent.pointerDown(emoji);
        fireEvent.pointerUp(emoji);
        tap(emoji);

        expect(onPick).toHaveBeenCalledWith('😀');
        expect(bubble()).not.toBeInTheDocument();
    });

    it('holding shows the name, and letting go hides it without picking', () => {
        const { onPick, emoji } = setup();

        hold(emoji);
        expect(bubble()).toHaveTextContent('grinning face');

        fireEvent.pointerUp(emoji);
        tap(emoji);

        expect(bubble()).not.toBeInTheDocument();
        expect(onPick).not.toHaveBeenCalled();
    });

    it('a hold cancelled by the browser shows nothing', () => {
        const { emoji } = setup();

        fireEvent.pointerDown(emoji);
        fireEvent.pointerCancel(emoji);
        act(() => jest.advanceTimersByTime(LONG_PRESS_DELAY_MS));

        expect(bubble()).not.toBeInTheDocument();
    });

    it('a press that drifts like a scroll shows nothing', () => {
        const { emoji } = setup();

        pointerAt(emoji, 'pointerdown', 100, 100);
        pointerAt(emoji, 'pointermove', 100, 100 + MOVE_CANCEL_PX + 1);
        act(() => jest.advanceTimersByTime(LONG_PRESS_DELAY_MS));

        expect(bubble()).not.toBeInTheDocument();
    });

    it('a fingertip wobble within the threshold still counts as a hold', () => {
        const { emoji } = setup();

        pointerAt(emoji, 'pointerdown', 100, 100);
        pointerAt(emoji, 'pointermove', 100 + MOVE_CANCEL_PX, 100);
        act(() => jest.advanceTimersByTime(LONG_PRESS_DELAY_MS));

        expect(bubble()).toBeInTheDocument();
    });

    it("the OS long press names the emoji at once, before the app's own timer", () => {
        const { onPick, emoji } = setup();

        fireEvent.pointerDown(emoji);
        const notPrevented = fireEvent.contextMenu(emoji);

        expect(notPrevented).toBe(false);
        expect(bubble()).toHaveTextContent('grinning face');
        fireEvent.pointerUp(emoji);
        tap(emoji);
        expect(onPick).not.toHaveBeenCalled();
    });

    it('the next tap after a hold picks again', () => {
        const { onPick, emoji } = setup();

        hold(emoji);
        fireEvent.pointerUp(emoji);
        tap(emoji);

        fireEvent.pointerDown(emoji);
        fireEvent.pointerUp(emoji);
        tap(emoji);

        expect(onPick).toHaveBeenCalledTimes(1);
    });

    it('a keyboard activation picks even after a hold that ended without a click', () => {
        const { onPick, emoji } = setup();

        hold(emoji);
        fireEvent.pointerCancel(emoji);
        fireEvent.click(emoji, { detail: 0 });

        expect(onPick).toHaveBeenCalledWith('😀');
    });

    it('closing the sheet mid-hold does not bring the name back on reopen', () => {
        const { emoji, view } = setup();

        hold(emoji);
        view.rerender(<EmojiPickerSheet open={false} onOpenChange={jest.fn()} onPick={jest.fn()} />);
        view.rerender(<EmojiPickerSheet open onOpenChange={jest.fn()} onPick={jest.fn()} />);

        expect(bubble()).not.toBeInTheDocument();
    });

    it('holding an emoji with no name shows nothing and still lets a release pick', () => {
        const onPick = jest.fn();
        renderSheet(true, onPick);
        const unnamed = screen.getByText('😃');

        hold(unnamed);
        fireEvent.pointerUp(unnamed);
        tap(unnamed);

        expect(bubble()).not.toBeInTheDocument();
        expect(onPick).toHaveBeenCalledWith('😃');
    });
});

describe('clampBubbleLeft', () => {
    it('centres the bubble on the emoji when it fits', () => {
        expect(clampBubbleLeft(200, 100, 400)).toBe(150);
    });

    it('keeps a bubble over the first column inside the left margin', () => {
        expect(clampBubbleLeft(20, 100, 400)).toBe(8);
    });

    it('keeps a bubble over the last column inside the right margin', () => {
        expect(clampBubbleLeft(390, 100, 400)).toBe(292);
    });
});

describe('EmojiPickerSheet — a hold that turns into a pull', () => {
    it('drops the name and still does not pick on release', () => {
        const { onPick, emoji } = setup();
        hold(emoji);
        expect(bubble()).toBeInTheDocument();

        pointerAt(emoji, 'pointermove', 100, 100 + MOVE_CANCEL_PX + 1);
        expect(bubble()).not.toBeInTheDocument();

        tap(emoji);
        expect(onPick).not.toHaveBeenCalled();
    });
});

describe('EmojiPickerSheet — finding an emoji', () => {
    const field = () => screen.getByRole('textbox', { name: 'emoji.search' });
    const section = (name: string) => screen.queryByRole('region', { name });

    it('runs the recent row into every category in one list', () => {
        useRecentEmojiStore.setState({ recent: ['🔥', '👍', '🎉', '👀', '🙏', '😂', '❤️', '✅'] });
        renderSheet();

        expect(within(section('emoji.recent') as HTMLElement).getAllByRole('button')).toHaveLength(7);
        expect(section('emoji.cat.smileys')).toBeInTheDocument();
        expect(section('emoji.cat.symbols')).toBeInTheDocument();
    });

    it('leaves the recent row and its tab out before anything was picked', () => {
        renderSheet();

        expect(section('emoji.recent')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'emoji.recent' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'emoji.cat.smileys' })).toHaveAttribute('aria-current', 'true');
    });

    it('opens without focusing the search field, so no keyboard comes up', () => {
        renderSheet();
        expect(field()).not.toHaveFocus();
    });

    it('is fully up before a tap focuses the field, so the keyboard has nothing to scroll into view', () => {
        jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(245);
        renderSheet();
        const scroller = screen.getByTestId('rising-sheet-scroller');
        const topsAtFocus: number[] = [];
        const focus = jest.spyOn(field(), 'focus').mockImplementation(options => {
            topsAtFocus.push(scroller.scrollTop);
            HTMLElement.prototype.focus.call(field(), options);
        });

        expect(fireEvent.touchEnd(field())).toBe(false);

        expect(topsAtFocus).toEqual([245]);
        expect(focus).toHaveBeenCalledWith({ preventScroll: true });
        expect(field()).toHaveFocus();
        expect(fireEvent.touchEnd(field())).toBe(true);
    });

    it('swaps the list for the matches, and cancel brings the list back', () => {
        renderSheet();

        fireEvent.change(field(), { target: { value: 'grinning' } });
        expect(screen.getByRole('button', { name: 'grinning face' })).toBeInTheDocument();
        expect(section('emoji.results')).toBeInTheDocument();
        expect(section('emoji.cat.smileys')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'common.cancel' }));
        expect(field()).toHaveValue('');
        expect(section('emoji.cat.smileys')).toBeInTheDocument();
    });

    it('starts the results at the top, wherever the list was scrolled to', () => {
        renderSheet();
        const scroller = screen.getByTestId('rising-sheet-scroller');
        scroller.scrollTop = 5000;
        fireEvent.change(field(), { target: { value: 'grinning' } });
        expect(scroller.scrollTop).toBe(0);
    });

    it('says so when nothing matches', () => {
        renderSheet();
        fireEvent.change(field(), { target: { value: 'zzzz' } });
        expect(screen.getByRole('status')).toHaveTextContent('emoji.noResults');
    });

    it('marks the emoji I already reacted with, and only mine', () => {
        const tally = { emoji: '😀', key: '😀', mine: true, userIds: ['me'] };
        render(<EmojiPickerSheet open onOpenChange={jest.fn()} onPick={jest.fn()} tallies={[tally]} />);

        expect(screen.getByRole('button', { name: 'grinning face' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
    });

    it('remembers a pick', () => {
        const { emoji } = setup();
        tap(emoji);
        expect(useRecentEmojiStore.getState().recent).toEqual(['😀']);
    });
});
