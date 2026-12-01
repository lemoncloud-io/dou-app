import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { $getSelection, $isRangeSelection, type LexicalEditor, UNDO_COMMAND } from 'lexical';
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
    return { input, editor, onSend, type, press };
};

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
