import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
    $createRangeSelection,
    $getRoot,
    $getSelection,
    $isRangeSelection,
    $setSelection,
    type LexicalEditor,
    UNDO_COMMAND,
} from 'lexical';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { TooltipProvider } from '@chatic/design-system-primitives';

import '../../../../../i18n';

import { useComposerDraftStore } from '../../../../shared';
import { Composer } from '../Composer';
import type { Mentionable } from '../MentionAutocomplete';

const wrapper = ({ children }: { children: ReactNode }) => <TooltipProvider>{children}</TooltipProvider>;

const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 50)));

type EditableRoot = HTMLElement & { __lexicalEditor: LexicalEditor };

const mount = async (channelId: string, mentionables?: Mentionable[]) => {
    const onSend = vi.fn();
    const { container } = render(<Composer channelId={channelId} onSend={onSend} mentionables={mentionables} />, {
        wrapper,
    });
    await settle();
    const input = container.querySelector('[data-composer-input]') as EditableRoot;
    const editor = input.__lexicalEditor;
    await act(async () => editor.update(() => undefined, { discrete: true }));

    const type = async (text: string) => {
        for (const char of text) {
            await act(async () =>
                editor.update(
                    () => {
                        const selection = $getSelection();
                        if ($isRangeSelection(selection)) selection.insertText(char);
                    },
                    { discrete: true }
                )
            );
        }
    };
    const press = async (key: string, init: KeyboardEventInit = {}) => {
        await act(async () => {
            fireEvent.keyDown(input, { key, code: key, ...init });
        });
        await settle();
    };
    const select = (from: string, to = from, { backward = false, toLineStart = false } = {}) =>
        act(async () =>
            editor.update(
                () => {
                    const texts = $getRoot().getAllTextNodes();
                    const start = texts.find(node => node.getTextContent() === from);
                    const end = texts.find(node => node.getTextContent() === to);
                    if (!start || !end) throw new Error(`no line ${from} or ${to}`);
                    const selection = $createRangeSelection();
                    const [first, last] = backward
                        ? [selection.focus, selection.anchor]
                        : [selection.anchor, selection.focus];
                    first.set(start.getKey(), 0, 'text');
                    last.set(end.getKey(), toLineStart ? 0 : end.getTextContentSize(), 'text');
                    $setSelection(selection);
                },
                { discrete: true }
            )
        );
    const toggle = async (name: string) => {
        await act(async () => fireEvent.click(screen.getByRole('button', { name })));
        await settle();
    };
    return { input, editor, onSend, type, press, select, toggle };
};

const BULLETED = 'Bulleted list (⌘⇧8)';
const NUMBERED = 'Numbered list (⌘⇧7)';

describe('Composer lists', () => {
    beforeEach(() => useComposerDraftStore.setState({ texts: {} }));
    afterEach(cleanup);

    it('sends a bulleted list typed with a dash and continued with shift+enter', async () => {
        const box = await mount('list-bullets');
        await box.type('- a');
        expect(box.input.querySelectorAll('ul > li')).toHaveLength(1);
        await box.press('Enter', { shiftKey: true });
        await box.type('b');
        expect(box.input.querySelectorAll('ul > li')).toHaveLength(2);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\n- b', []);
    });

    it('sends a numbered list and leaves it on an empty item', async () => {
        const box = await mount('list-numbers');
        await box.type('1. a');
        await box.press('Enter', { shiftKey: true });
        await box.type('b');
        await box.press('Enter', { shiftKey: true });
        await box.press('Enter', { shiftKey: true });
        await box.type('c');
        expect(box.input.querySelectorAll('ol > li')).toHaveLength(2);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('1. a\n2. b\nc', []);
    });

    it('turns the line into a bulleted list with the toolbar, and back', async () => {
        const box = await mount('list-button');
        await box.type('a');
        const button = screen.getByRole('button', { name: 'Bulleted list (⌘⇧8)' });
        await act(async () => fireEvent.click(button));
        await settle();
        expect(box.input.querySelectorAll('ul > li')).toHaveLength(1);
        expect(button.getAttribute('aria-pressed')).toBe('true');
        await act(async () => fireEvent.click(button));
        await settle();
        expect(box.input.querySelector('ul')).toBeNull();
    });

    it.each([
        ['a', 'first', 'a\n- b\n- c'],
        ['b', 'middle', '- a\nb\n- c'],
        ['c', 'last', '- a\n- b\nc'],
    ])('takes only line %s (%s) out of a bulleted list, and puts it back', async (line, place, sent) => {
        useComposerDraftStore.setState({ texts: { [`list-off-${place}`]: '- a\n- b\n- c' } });
        const box = await mount(`list-off-${place}`);
        await box.select(line);
        await box.toggle(BULLETED);
        expect(useComposerDraftStore.getState().texts[`list-off-${place}`]).toBe(sent);

        await box.toggle(BULLETED);
        expect(box.input.querySelectorAll('ul')).toHaveLength(1);
        await box.press('Enter');
        expect(box.onSend).toHaveBeenCalledWith('- a\n- b\n- c', []);
    });

    it('takes only the caret line out of a numbered list, and undo brings it back', async () => {
        useComposerDraftStore.setState({ texts: { 'list-off-number': '1. a\n2. b\n3. c' } });
        const box = await mount('list-off-number');
        await box.select('b');
        await box.toggle(NUMBERED);
        expect(useComposerDraftStore.getState().texts['list-off-number']).toBe('1. a\nb\n1. c');

        await act(async () => {
            box.editor.dispatchCommand(UNDO_COMMAND, undefined);
        });
        await settle();
        expect(useComposerDraftStore.getState().texts['list-off-number']).toBe('1. a\n2. b\n3. c');
    });

    it.each([
        ['a nested line', 'b', '- a\n    - b\n- c', '- a\nb\n- c'],
        ['the line above a nested one', 'a', '- a\n    - b\n- c', 'a\n- b\n- c'],
        ['the line above nested siblings', 'a', '- a\n    - b\n    - c\n        - d\n- e', 'a\n- b\n- c\n    - d\n- e'],
        [
            'a nested line with its own nested one',
            'b',
            '- a\n    - b\n        - c\n    - d\n- e',
            '- a\nb\n- c\n- d\n- e',
        ],
    ])('takes %s out of a bulleted list, leaving no stray indent', async (name, line, draft, sent) => {
        useComposerDraftStore.setState({ texts: { [name]: draft } });
        const box = await mount(name);
        await box.select(line);
        await box.toggle(BULLETED);
        const paragraph = [...box.input.querySelectorAll('p')].find(node => node.textContent === line);
        expect(paragraph?.style.paddingInlineStart).toBe('');
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith(sent, []);
    });

    it.each([
        ['forward', { backward: false }, 'a\nb\nc\n- d'],
        ['backward', { backward: true }, 'a\nb\nc\n- d'],
        ['forward to a line start', { toLineStart: true }, 'a\nb\n- c\n- d'],
        ['backward from a line start', { backward: true, toLineStart: true }, 'a\nb\n- c\n- d'],
    ])('takes the same lines out of a bulleted list selected %s', async (name, how, sent) => {
        useComposerDraftStore.setState({ texts: { [name]: '- a\n- b\n- c\n- d' } });
        const box = await mount(name);
        await box.select('a', 'c', how);
        await box.toggle(BULLETED);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith(sent, []);
    });

    it('leaves a code block alone when the selection runs from a bulleted list through it', async () => {
        useComposerDraftStore.setState({ texts: { 'list-off-code': '- a\n- b\n```\ncode\n```\ntail' } });
        const box = await mount('list-off-code');
        await box.select('b', 'tail');
        await box.toggle(BULLETED);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\nb\n```\ncode\n```\ntail', []);
    });

    it.each([
        ['a', BULLETED, 'a\n1. x\n2. y\n3. z\n- b'],
        ['x', NUMBERED, '- a\nx\n1. y\n2. z\n- b'],
        ['y', NUMBERED, '- a\n    1. x\ny\n1. z\n- b'],
    ])('keeps a numbered list nested in bullets numbered when line %s leaves', async (line, button, sent) => {
        const name = `list-off-mixed-${line}`;
        useComposerDraftStore.setState({ texts: { [name]: '- a\n    - x\n    - y\n    - z\n- b' } });
        const box = await mount(name);
        await box.select('x');
        await box.toggle(NUMBERED);
        expect(useComposerDraftStore.getState().texts[name]).toBe('- a\n    1. x\n    2. y\n    3. z\n- b');
        await box.select(line);
        await box.toggle(button);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith(sent, []);
    });

    it.each([
        ['1. a\n    1. b\n        - c', 'a\n1. b\n    - c'],
        ['1. a\n    - b\n        1. c\n        2. d\n2. e', 'a\n- b\n    1. c\n    2. d\n1. e'],
    ])('keeps relative depth across a reopened mixed numbered list (%j)', async (draft, sent) => {
        useComposerDraftStore.setState({ texts: { [draft]: draft } });
        const box = await mount(draft);
        await box.select('a');
        await box.toggle(NUMBERED);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith(sent, []);
    });

    it('takes an empty item out of a bulleted list and keeps typing on that line', async () => {
        const box = await mount('list-off-empty');
        await box.type('- a');
        await box.press('Enter', { shiftKey: true });
        await box.toggle(BULLETED);
        await box.type('b');
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\nb', []);
    });

    it.each([
        ['8', 'ul'],
        ['7', 'ol'],
    ])('makes a list with command shift %s (numbered and bulleted shortcuts)', async (digit, tag) => {
        const box = await mount(`list-key-${digit}`);
        await box.type('a');
        await box.press(digit, { code: `Digit${digit}`, metaKey: true, shiftKey: true });
        expect(box.input.querySelector(tag)).not.toBeNull();
    });

    it('neither keeps an empty bulleted list as a draft nor offers to send it', async () => {
        const box = await mount('list-empty');
        await box.type('- ');
        expect(box.input.querySelector('ul')).not.toBeNull();
        await settle();

        expect(useComposerDraftStore.getState().texts['list-empty']).toBeUndefined();
        const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
        expect(send.disabled).toBe(true);
    });

    it('takes the numbered list shortcut back with undo', async () => {
        const box = await mount('list-undo');
        await box.type('1. ');
        expect(box.input.querySelector('ol')).not.toBeNull();
        await act(async () => {
            box.editor.dispatchCommand(UNDO_COMMAND, undefined);
        });
        await settle();
        expect(box.input.querySelector('ol')).toBeNull();
        expect(box.input.textContent).toBe('1. ');
    });

    it('reopens a bulleted draft as a list', async () => {
        useComposerDraftStore.setState({ texts: { 'list-draft': '- a\n- b' } });
        const box = await mount('list-draft');
        await waitFor(() => expect(box.input.querySelectorAll('ul > li')).toHaveLength(2));
    });

    it('nests a bulleted item with tab and sends it four spaces in', async () => {
        const box = await mount('list-nest');
        await box.type('- a');
        await box.press('Enter', { shiftKey: true });
        await box.press('Tab');
        await box.type('b');
        expect(box.input.querySelectorAll('ul ul > li')).toHaveLength(1);
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\n    - b', []);
    });

    it('nests no deeper than three levels', async () => {
        const box = await mount('list-nest-cap');
        await box.type('- a');
        for (const text of ['b', 'c', 'd']) {
            await box.press('Enter', { shiftKey: true });
            await box.press('Tab');
            await box.press('Tab');
            await box.type(text);
        }
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\n    - b\n        - c\n        - d', []);
    });

    it('takes a nested item back out with shift tab', async () => {
        const box = await mount('list-outdent');
        await box.type('- a');
        await box.press('Enter', { shiftKey: true });
        await box.press('Tab');
        await box.type('b');
        await box.press('Tab', { shiftKey: true });
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\n- b', []);
    });

    it('leaves tab alone outside a list, so focus can move on (nests nothing)', async () => {
        const box = await mount('list-tab-out');
        await box.type('a');
        let kept = false;
        await act(async () => {
            kept = fireEvent.keyDown(box.input, { key: 'Tab', code: 'Tab' });
        });
        expect(kept).toBe(true);
    });

    it('reopens a hand-typed two-space draft nested, and sends it four spaces in', async () => {
        useComposerDraftStore.setState({ texts: { 'list-nest-draft': '- a\n  - b' } });
        const box = await mount('list-nest-draft');
        await waitFor(() => expect(box.input.querySelectorAll('ul ul > li')).toHaveLength(1));
        await box.press('Enter');

        expect(box.onSend).toHaveBeenCalledWith('- a\n    - b', []);
    });

    it('picks a mention with tab inside a list item instead of nesting it', async () => {
        const rangeRect = Range.prototype.getBoundingClientRect;
        const scrollIntoView = Element.prototype.scrollIntoView;
        Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
        Element.prototype.scrollIntoView = () => undefined;
        onTestFinished(() => {
            Range.prototype.getBoundingClientRect = rangeRect;
            Element.prototype.scrollIntoView = scrollIntoView;
        });
        const box = await mount('list-mention', [{ id: 'u-ada', name: 'Ada' }]);
        await box.type('- a');
        await box.press('Enter', { shiftKey: true });
        await box.type('@Ad');
        await screen.findByRole('option', { name: /Ada/ });
        await box.press('Tab');

        expect(box.input.querySelector('ul ul')).toBeNull();
        expect(box.input.textContent).toContain('@Ada');
    });

    it('nests nothing on a tab pressed while an IME is composing', async () => {
        const box = await mount('list-ime');
        await box.type('- a');
        await box.press('Enter', { shiftKey: true });
        await box.type('b');
        await box.press('Tab', { isComposing: true });

        expect(box.input.querySelector('ul ul')).toBeNull();
    });

    it('starts no new item on shift enter while an IME is composing', async () => {
        const box = await mount('list-ime-enter');
        await box.type('- 사과');
        await box.press('Enter', { shiftKey: true, isComposing: true });

        expect(box.input.querySelectorAll('ul > li')).toHaveLength(1);
        expect(box.input.querySelector('br')).toBeNull();
    });
});
