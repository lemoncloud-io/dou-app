import '@testing-library/jest-dom';
import { createRef, useLayoutEffect, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { $createParagraphNode, $getRoot, $getSelection, $isRangeSelection, type LexicalEditor } from 'lexical';

import { RichMessageInput, type RichMessageInputProps } from './RichMessageInput';

const readSpy = jest.fn();
jest.mock('@chatic/design-system-chat-core', () => {
    const actual = jest.requireActual('@chatic/design-system-chat-core');
    return {
        ...actual,
        readComposerMarkdownWithCaret: (...args: unknown[]) => {
            readSpy();
            return actual.readComposerMarkdownWithCaret(...args);
        },
    };
});

type EditableRoot = HTMLElement & { __lexicalEditor: LexicalEditor };

beforeAll(() => {
    const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) });
    Range.prototype.getBoundingClientRect = rect;
    Range.prototype.getClientRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
});

const SetAndMove = ({ onSet, inputRef }: { onSet: () => void; inputRef: RichMessageInputProps['inputRef'] }) => {
    const [armed, setArmed] = useState(0);
    useLayoutEffect(() => {
        const node = inputRef?.current;
        if (!armed || !node) return;
        node.setSelectionRange(node.value.length, node.value.length);
    }, [armed, inputRef]);
    return (
        <button
            type="button"
            data-testid="set-edit"
            onClick={() => {
                onSet();
                setArmed(count => count + 1);
            }}
        />
    );
};

const Harness = ({
    initial = '',
    onValue,
    ...props
}: Omit<RichMessageInputProps, 'value' | 'onChange'> & { initial?: string; onValue?: (value: string) => void }) => {
    const [value, setValue] = useState(initial);
    return (
        <>
            <RichMessageInput
                {...props}
                value={value}
                onChange={next => {
                    setValue(next);
                    onValue?.(next);
                }}
            />
            <button type="button" data-testid="clear" onClick={() => setValue('')} />
            <SetAndMove onSet={() => setValue('**hello** world')} inputRef={props.inputRef} />
            <output data-testid="value">{value}</output>
        </>
    );
};

const mount = (props: Parameters<typeof Harness>[0] = {}) => {
    const inputRef = createRef<HTMLTextAreaElement>();
    const view = render(<Harness inputRef={inputRef} label="Message" {...props} />);
    const root = view.container.querySelector('[contenteditable]') as EditableRoot;
    const editor = root.__lexicalEditor;
    act(() => editor.update(() => $getRoot().selectEnd(), { discrete: true }));

    const type = (text: string) => {
        for (const char of text) {
            act(() =>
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
    const press = (key: string, init: KeyboardEventInit = {}) =>
        act(() => {
            fireEvent.keyDown(root, { key, code: key, ...init });
        });
    const value = () => view.getByTestId('value').textContent;
    return { ...view, root, editor, inputRef, type, press, value };
};

describe('RichMessageInput', () => {
    it.each([
        ['- a', 'ul > li', '- a'],
        ['* a', 'ul > li', '- a'],
        ['1. a', 'ol > li', '1. a'],
    ])('turns %j into a list as it is typed', (typed, selector, wire) => {
        const box = mount();
        box.type(typed);

        expect(box.root.querySelectorAll(selector)).toHaveLength(1);
        expect(box.value()).toBe(wire);
    });

    it.each(['+ a', '2026. a'])('leaves %j as text', typed => {
        const box = mount();
        box.type(typed);

        expect(box.root.querySelector('ul, ol')).toBeNull();
        expect(box.value()).toBe(typed);
    });

    it('continues the list on enter and leaves it on an empty item', () => {
        const box = mount({ onEnterKey: () => false });
        box.type('- a');
        box.press('Enter');
        box.type('b');
        expect(box.root.querySelectorAll('ul > li')).toHaveLength(2);
        box.press('Enter');
        box.press('Enter');
        box.type('c');

        expect(box.value()).toBe('- a\n- b\nc');
    });

    it('continues the list on shift+enter when enter sends', () => {
        const box = mount({ onEnterKey: event => !event.shiftKey });
        box.type('- a');
        box.press('Enter', { shiftKey: true });
        box.type('b');

        expect(box.value()).toBe('- a\n- b');
    });

    it('hands enter to the page and inserts nothing when the page takes it', () => {
        const onEnterKey = jest.fn((event: KeyboardEvent) => {
            event.preventDefault();
            return true;
        });
        const box = mount({ onEnterKey });
        box.type('hi');
        box.press('Enter');

        expect(onEnterKey).toHaveBeenCalledTimes(1);
        expect(box.root.querySelectorAll('p')).toHaveLength(1);
        expect(box.value()).toBe('hi');
    });

    it('shows a bold draft as bold and starts the next line plain', () => {
        const box = mount({ initial: '**b**', onEnterKey: () => false });
        expect(box.root.querySelector('strong')).toHaveTextContent('b');
        box.press('Enter');
        box.type('x');

        expect(box.value()).toBe('**b**\nx');
    });

    it('starts a new list item plain after a bold one', () => {
        const box = mount({ initial: '- **b**', onEnterKey: () => false });
        box.press('Enter');
        box.type('x');

        expect(box.value()).toBe('- **b**\n- x');
    });

    it('drops a style the caret carries onto an empty line', () => {
        const box = mount({ initial: 'a', onEnterKey: () => false });
        act(() =>
            box.editor.update(
                () => {
                    const line = $createParagraphNode();
                    $getRoot().append(line);
                    line.select();
                    const selection = $getSelection();
                    if ($isRangeSelection(selection)) selection.setFormat(1);
                },
                { discrete: true }
            )
        );
        box.type('x');

        expect(box.value()).toBe('a\nx');
    });

    it('empties when the page clears the value and reads a restored draft', async () => {
        const box = mount({ initial: '- one\n- two' });
        expect(box.root.querySelectorAll('ul > li')).toHaveLength(2);

        await act(async () => {
            fireEvent.click(box.getByTestId('clear'));
        });

        expect(box.root.textContent).toBe('');
        expect(box.value()).toBe('');
    });

    it('answers the textarea reads and caret moves the mention picker makes', () => {
        const box = mount({ initial: '**hi** @jo' });
        const field = box.inputRef.current;

        expect(field?.value).toBe('**hi** @jo');
        expect(field?.selectionStart).toBe(10);

        act(() => field?.setSelectionRange(3, 3));
        expect(field?.selectionStart).toBe(3);
    });

    it('puts the caret at the end of a value the page sets and moves the caret to at once', () => {
        const box = mount();
        const field = box.inputRef.current;
        act(() => {
            fireEvent.click(box.getByTestId('set-edit'));
        });

        expect(field?.value).toBe('**hello** world');
        expect(field?.selectionStart).toBe(15);
    });

    it('sends the trimmed markdown from the send button', () => {
        const onSend = jest.fn();
        const box = mount({ initial: '- a', onSend });
        fireEvent.click(box.getByRole('button', { name: 'Send' }));

        expect(onSend).toHaveBeenCalledWith('- a');
    });

    describe('after a send on iOS', () => {
        const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';

        const sendFromFocusedField = async (userAgent = IPHONE) => {
            jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
            const box = mount({ initial: '가', onSend: jest.fn() });
            const focus = { active: box.root as Element };
            jest.spyOn(document, 'activeElement', 'get').mockImplementation(() => focus.active);
            const blur = jest.spyOn(box.root, 'blur').mockImplementation(() => {
                focus.active = document.body;
            });
            const refocus = jest.spyOn(box.root, 'focus').mockImplementation(() => {
                focus.active = box.root;
            });
            const editorFocus = jest.spyOn(box.editor, 'focus');
            await act(async () => {
                fireEvent.click(box.getByRole('button', { name: 'Send' }));
                await Promise.resolve();
            });
            return { box, focus, blur, refocus, editorFocus };
        };

        beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask'] }));
        afterEach(() => {
            jest.restoreAllMocks();
            jest.useRealTimers();
        });

        it('restarts the keyboard input so no syllable carries over', async () => {
            const { box, blur, refocus, editorFocus } = await sendFromFocusedField();
            expect(blur).toHaveBeenCalledTimes(1);
            expect(refocus).not.toHaveBeenCalled();

            act(() => jest.runOnlyPendingTimers());
            expect(refocus).toHaveBeenCalled();
            expect(editorFocus).toHaveBeenCalled();
            expect(document.activeElement).toBe(box.root);
        });

        it('does not take the focus back from what the send opened', async () => {
            const { focus, refocus } = await sendFromFocusedField();
            focus.active = document.createElement('button');

            act(() => jest.runOnlyPendingTimers());
            expect(refocus).not.toHaveBeenCalled();
        });

        it('does nothing once the field is gone', async () => {
            const { box, refocus } = await sendFromFocusedField();
            box.unmount();

            act(() => jest.runOnlyPendingTimers());
            expect(refocus).not.toHaveBeenCalled();
        });

        it('leaves the focus alone when the field did not have it', async () => {
            jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
            const box = mount({ initial: 'hi', onSend: jest.fn() });
            const blur = jest.spyOn(box.root, 'blur');
            await act(async () => {
                fireEvent.click(box.getByRole('button', { name: 'Send' }));
                await Promise.resolve();
            });

            expect(blur).not.toHaveBeenCalled();
        });

        it('leaves the focus alone off iOS', async () => {
            const { blur } = await sendFromFocusedField(
                'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131'
            );
            expect(blur).not.toHaveBeenCalled();
        });
    });

    describe('backspace', () => {
        const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15';
        const originalModify = Object.getOwnPropertyDescriptor(Selection.prototype, 'modify');
        const backspace = (root: HTMLElement) => {
            const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
            act(() => {
                root.dispatchEvent(event);
            });
            return event;
        };
        const onIPhone = () => jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);

        beforeAll(() => {
            Object.assign(Selection.prototype, { modify: () => undefined });
        });
        afterAll(() => {
            if (originalModify) Object.defineProperty(Selection.prototype, 'modify', originalModify);
            else delete (Selection.prototype as { modify?: unknown }).modify;
        });
        afterEach(() => jest.restoreAllMocks());

        it('lets the key through after a Hangul letter on iOS and deletes nothing itself', () => {
            onIPhone();
            const box = mount();
            box.type('안녕');

            const event = backspace(box.root);

            expect(event.defaultPrevented).toBe(false);
            expect(box.value()).toBe('안녕');
        });

        it('cancels the key itself after a Latin letter that follows Hangul on iOS', () => {
            onIPhone();
            const box = mount();
            box.type('안a');

            expect(backspace(box.root).defaultPrevented).toBe(true);
        });

        it('cancels the key itself over a selection on iOS', () => {
            onIPhone();
            const box = mount();
            box.type('안녕');
            act(() => box.editor.update(() => $getRoot().select(0, $getRoot().getChildrenSize()), { discrete: true }));

            expect(backspace(box.root).defaultPrevented).toBe(true);
        });

        it('cancels the key itself after Hangul off iOS', () => {
            const box = mount();
            box.type('안녕');

            expect(backspace(box.root).defaultPrevented).toBe(true);
        });
    });

    it('reads the value once per editor state however often the page asks', () => {
        const box = mount({ initial: '**hi** @jo' });
        const field = box.inputRef.current;
        readSpy.mockClear();

        for (let i = 0; i < 5; i++) {
            expect(field?.value).toBe('**hi** @jo');
            expect(field?.selectionStart).toBe(10);
        }
        expect(readSpy).toHaveBeenCalledTimes(1);

        box.type('x');
        readSpy.mockClear();
        expect(field?.value).toBe('**hi** @jox');
        expect(field?.value).toBe('**hi** @jox');
        expect(readSpy).toHaveBeenCalledTimes(1);
    });
});
