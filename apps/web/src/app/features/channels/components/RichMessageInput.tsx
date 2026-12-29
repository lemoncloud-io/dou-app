import * as React from 'react';
import { $isListItemNode } from '@lexical/list';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { $findMatchingParent, IS_APPLE_WEBKIT, IS_IOS, IS_SAFARI, mergeRegister } from '@lexical/utils';
import {
    $createParagraphNode,
    $createTextNode,
    $getRoot,
    $getSelection,
    $isElementNode,
    $isRangeSelection,
    $isTextNode,
    CLEAR_HISTORY_COMMAND,
    COMMAND_PRIORITY_HIGH,
    type EditorState,
    INSERT_PARAGRAPH_COMMAND,
    KEY_DOWN_COMMAND,
    KEY_ENTER_COMMAND,
    type LexicalEditor,
} from 'lexical';

import {
    $exportComposerMarkdown,
    $importComposerMarkdown,
    $importComposerMarkdownAt,
    COMPOSER_BASE_NODES,
    COMPOSER_THEME,
    COMPOSER_TRANSFORMERS,
    type ComposerMarkdownWithCaret,
    readComposerMarkdownWithCaret,
} from '@chatic/design-system-chat-core';
import { Loader2 } from 'lucide-react';

import { IconSend } from '@chatic/design-system-assets/icons';
import type { MessageInputProps } from '@chatic/design-system-components-mobile';
import { cn } from '@chatic/design-system-primitives';

import { isAppleTouchWebKit } from '../utils/attachSources';
import { applyKeyboardEdit, type HangulCarry, type KeyboardEdit, startHangulCarry } from '../utils/hangulCarry';

const COMPOSER_FONT = IS_SAFARI || IS_IOS || IS_APPLE_WEBKIT ? undefined : '[font-family:system-ui,sans-serif]';

export interface RichMessageInputProps extends Omit<MessageInputProps, 'onKeyDown'> {
    onEnterKey?: (event: KeyboardEvent) => boolean;
    sendBusyLabel?: string;
}

const PILL_MAX_HEIGHT = 48;

const $selectionInListItem = (): boolean => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return false;
    return $findMatchingParent(selection.anchor.getNode(), $isListItemNode) !== null;
};

interface CarriedSyllable {
    carry: HangulCarry;
    shown: string;
    deletedAt: number | null;
}

type CarryRef = React.MutableRefObject<CarriedSyllable | null>;

const KEYBOARD_REWRITE_MS = 30;

const $plainText = (): string => $getRoot().getTextContent();

const $textBeforeCaret = (): string => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) return '';
    const node = selection.anchor.getNode();
    return $isTextNode(node) ? node.getTextContent().slice(0, selection.anchor.offset) : '';
};

const holdKeyboardSyllable = (editor: LexicalEditor, pending: CarryRef) => {
    const root = editor.getRootElement();
    if (!root || root.ownerDocument.activeElement !== root || !editor.isEditable() || !isAppleTouchWebKit()) return;
    const carry = startHangulCarry(editor.getEditorState().read($textBeforeCaret));
    pending.current = carry ? { carry, shown: '', deletedAt: null } : null;
};

const toKeyboardEdit = (event: InputEvent, deletedAt: number | null): KeyboardEdit | null => {
    if (event.inputType === 'deleteContentBackward') return { kind: 'delete' };
    if (event.inputType !== 'insertText' || !event.data) return null;
    const replacing = deletedAt !== null && event.timeStamp - deletedAt < KEYBOARD_REWRITE_MS;
    return { kind: 'insert', text: event.data, replacing };
};

const registerHangulCarry = (editor: LexicalEditor, pending: CarryRef) => {
    let host: HTMLElement | null = null;

    const show = (edit: KeyboardEdit, at: number) => {
        const held = pending.current;
        if (!held) return;
        const step = applyKeyboardEdit(held.carry, edit);
        const deletedAt = edit.kind === 'delete' ? at : null;
        pending.current = step.carry ? { carry: step.carry, shown: step.text, deletedAt } : null;
        editor.update(
            () => {
                const paragraph = $createParagraphNode();
                if (step.text) paragraph.append($createTextNode(step.text));
                $getRoot().clear().append(paragraph);
                paragraph.selectEnd();
            },
            { discrete: true }
        );
    };

    const fieldMatches = (held: CarriedSyllable) => editor.getEditorState().read($plainText) === held.shown;

    const onBeforeInput = (event: Event) => {
        const held = pending.current;
        if (!held || !(event instanceof InputEvent)) return;
        const edit = toKeyboardEdit(event, held.deletedAt);
        if (!edit || !fieldMatches(held)) {
            pending.current = null;
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        show(edit, event.timeStamp);
    };

    const onInput = (event: Event) => {
        const held = pending.current;
        if (!held || !(event instanceof InputEvent) || event.inputType !== 'deleteContentBackward') return;
        if (held.shown !== '') {
            pending.current = null;
            return;
        }
        event.stopImmediatePropagation();
        show({ kind: 'delete' }, event.timeStamp);
    };

    const onBlur = () => {
        pending.current = null;
    };

    const detach = () => {
        host?.removeEventListener('beforeinput', onBeforeInput, true);
        host?.removeEventListener('input', onInput, true);
        host?.removeEventListener('focusout', onBlur, true);
        host = null;
    };

    return mergeRegister(
        editor.registerRootListener(root => {
            detach();
            host = root?.parentElement ?? null;
            host?.addEventListener('beforeinput', onBeforeInput, true);
            host?.addEventListener('input', onInput, true);
            host?.addEventListener('focusout', onBlur, true);
        }),
        detach
    );
};

const registerPlainEmptyLine = (editor: LexicalEditor) =>
    editor.registerUpdateListener(({ editorState }) => {
        if (editor.isComposing()) return;
        const stale = editorState.read(() => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
            if (selection.anchor.type !== 'element') return false;
            const block = selection.anchor.getNode();
            if (!$isElementNode(block) || block.getTextContentSize() > 0) return false;
            return selection.format !== 0 || selection.style !== '' || block.getTextFormat() !== 0;
        });
        if (!stale) return;
        editor.update(
            () => {
                const selection = $getSelection();
                if (!$isRangeSelection(selection)) return;
                const block = selection.anchor.getNode();
                if ($isElementNode(block)) {
                    block.setTextFormat(0);
                    block.setTextStyle('');
                }
                selection.setFormat(0);
                selection.setStyle('');
            },
            { tag: 'history-merge' }
        );
    });

const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uA960-\uA97F\uAC00-\uD7FF\uFFA0-\uFFDC]$/;

const $hangulBeforeCaret = (): boolean => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
    const node = selection.anchor.getNode();
    if (!$isTextNode(node) || selection.anchor.offset === 0) return false;
    return HANGUL.test(node.getTextContent().slice(0, selection.anchor.offset));
};

const registerKeyboardBackspace = (editor: LexicalEditor) =>
    editor.registerCommand(
        KEY_DOWN_COMMAND,
        event => event.key === 'Backspace' && isAppleTouchWebKit() && $hangulBeforeCaret(),
        COMMAND_PRIORITY_HIGH
    );

const registerEnterKey = (editor: LexicalEditor, onEnterKey: () => RichMessageInputProps['onEnterKey']) =>
    editor.registerCommand(
        KEY_ENTER_COMMAND,
        event => {
            if (!event) return false;
            if (onEnterKey()?.(event)) return true;
            if (!event.shiftKey || !$selectionInListItem()) return false;
            event.preventDefault();
            return event.isComposing || editor.dispatchCommand(INSERT_PARAGRAPH_COMMAND, undefined);
        },
        COMMAND_PRIORITY_HIGH
    );

const registerMarkdownChange = (
    editor: LexicalEditor,
    emitted: React.MutableRefObject<string>,
    onChange: () => (value: string) => void
) =>
    editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        const markdown = editorState.read(() => $exportComposerMarkdown());
        if (markdown === emitted.current) return;
        emitted.current = markdown;
        onChange()(markdown);
    });

const registerTextareaShim = (
    editor: LexicalEditor,
    inputRef: MessageInputProps['inputRef'],
    emitted: React.MutableRefObject<string>,
    latestValue: React.MutableRefObject<string>,
    pendingValue: React.MutableRefObject<string | null>
) =>
    editor.registerRootListener(root => {
        if (!root) {
            if (inputRef) inputRef.current = null;
            return;
        }
        let lastRead: { state: EditorState; result: ComposerMarkdownWithCaret } | null = null;
        const read = (): ComposerMarkdownWithCaret => {
            const pending = pendingValue.current;
            if (pending !== null) return { markdown: pending, caret: pending.length };
            const state = editor.getEditorState();
            if (lastRead?.state !== state) {
                lastRead = { state, result: readComposerMarkdownWithCaret(editor, COMPOSER_BASE_NODES) };
            }
            return lastRead.result;
        };
        Object.defineProperties(root, {
            value: { configurable: true, get: () => read().markdown },
            selectionStart: { configurable: true, get: () => read().caret },
            selectionEnd: { configurable: true, get: () => read().caret },
            setSelectionRange: {
                configurable: true,
                value: (start: number) => {
                    const markdown = latestValue.current;
                    emitted.current = markdown;
                    pendingValue.current = null;
                    editor.update(() => $importComposerMarkdownAt(markdown, start), { discrete: true });
                    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
                },
            },
        });
        if (inputRef) inputRef.current = root as unknown as HTMLTextAreaElement;
    });

const Field = ({
    value,
    onChange,
    onSend,
    onEnterKey,
    placeholder = 'Enter a message',
    disabled = false,
    maxHeight = 279,
    label,
    sendLabel = 'Send',
    inputRef,
    leadingSlot,
    sendReady = false,
    sendBusyLabel,
    className,
    emitted,
}: RichMessageInputProps & { emitted: React.MutableRefObject<string> }) => {
    const [editor] = useLexicalComposerContext();
    const containerRef = React.useRef<HTMLDivElement>(null);
    const scrollRef = React.useRef<HTMLDivElement>(null);
    const latestValue = React.useRef(value);
    const pendingValue = React.useRef<string | null>(null);
    const carriedSyllable = React.useRef<CarriedSyllable | null>(null);
    const onChangeRef = React.useRef(onChange);
    const onEnterKeyRef = React.useRef(onEnterKey);
    latestValue.current = value;
    pendingValue.current = value === emitted.current ? null : value;
    onChangeRef.current = onChange;
    onEnterKeyRef.current = onEnterKey;

    // ratchet-allow useEffect -- subscribes to the Lexical editor, an external store, and unsubscribes on unmount
    React.useEffect(
        () =>
            mergeRegister(
                registerMarkdownChange(editor, emitted, () => onChangeRef.current),
                registerPlainEmptyLine(editor),
                registerEnterKey(editor, () => onEnterKeyRef.current),
                registerKeyboardBackspace(editor),
                registerTextareaShim(editor, inputRef, emitted, latestValue, pendingValue),
                registerHangulCarry(editor, carriedSyllable)
            ),
        [editor, emitted, inputRef]
    );

    // ratchet-allow useEffect -- pushes the value and disabled props into the Lexical editor after render
    React.useEffect(() => {
        editor.setEditable(!disabled);
        if (value === emitted.current) return;
        emitted.current = value;
        pendingValue.current = null;
        editor.update(() => $importComposerMarkdown(value), { discrete: true });
        editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
    }, [editor, emitted, value, disabled]);

    React.useLayoutEffect(() => {
        const box = containerRef.current;
        const scroller = scrollRef.current;
        if (!box || !scroller) return;
        box.dataset.multiline = String(scroller.scrollHeight > PILL_MAX_HEIGHT);
    });

    const hasText = !disabled && value.trim().length > 0;
    const canSend = hasText || (!disabled && sendReady);
    const isSendBusy = !!sendBusyLabel && !canSend;

    const keepCaretOnField = (event: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
        if (!(event.target instanceof Node && scrollRef.current?.contains(event.target))) event.preventDefault();
    };

    const handleSend = () => {
        if (!canSend) return;
        holdKeyboardSyllable(editor, carriedSyllable);
        onSend?.(value.trim());
    };

    return (
        <div
            ref={containerRef}
            data-multiline="false"
            data-no-autoscroll
            onPointerDown={keepCaretOnField}
            onMouseDown={keepCaretOnField}
            className={cn(
                'touch-manipulation',
                'flex w-full items-center gap-1.5 rounded-[100px] border bg-glass/[0.92] px-1.5 py-2 backdrop-blur-[4px] transition-[border-radius,border-color]',
                'data-[multiline=true]:items-end data-[multiline=true]:rounded-2xl data-[multiline=true]:py-3',
                hasText ? 'border-focus-border' : 'border-input-border',
                className
            )}
        >
            {leadingSlot}
            <div
                ref={scrollRef}
                className={cn('relative mt-0.5 min-w-0 flex-1 self-center overflow-y-auto', COMPOSER_FONT)}
                style={{ maxHeight }}
            >
                <RichTextPlugin
                    contentEditable={
                        <ContentEditable
                            data-testid="composer-input"
                            aria-label={label ?? placeholder}
                            aria-placeholder={placeholder}
                            aria-multiline
                            placeholder={
                                <div className="pointer-events-none absolute left-1.5 top-0 text-[16px] leading-[1.45] tracking-[-0.08px] text-description">
                                    {placeholder}
                                </div>
                            }
                            className={cn(
                                'min-h-[23px] break-words pl-1.5 text-[16px] leading-[1.45] tracking-[-0.08px] text-foreground outline-none',
                                disabled && 'cursor-not-allowed'
                            )}
                        />
                    }
                    ErrorBoundary={LexicalErrorBoundary}
                />
            </div>
            <HistoryPlugin />
            <ListPlugin />
            <MarkdownShortcutPlugin transformers={COMPOSER_TRANSFORMERS} />
            <button
                type="button"
                onClick={handleSend}
                data-testid="composer-send"
                disabled={disabled}
                aria-disabled={!canSend}
                aria-busy={isSendBusy || undefined}
                aria-label={isSendBusy ? sendBusyLabel : sendLabel}
                className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full p-[9px] transition-colors',
                    canSend || isSendBusy ? 'bg-brand-ink' : 'bg-control-idle',
                    !canSend && 'cursor-not-allowed'
                )}
            >
                {isSendBusy ? (
                    <Loader2 className="size-[18px] shrink-0 animate-spin text-brand-foreground" aria-hidden />
                ) : (
                    <IconSend className="size-[18px] text-brand-foreground" strokeWidth={2.5} />
                )}
            </button>
        </div>
    );
};

export const RichMessageInput = (props: RichMessageInputProps) => {
    const emitted = React.useRef(props.value);
    const initialConfig = React.useMemo(
        () => ({
            namespace: 'dou-mobile-composer',
            nodes: COMPOSER_BASE_NODES,
            theme: COMPOSER_THEME,
            onError: (error: Error) => {
                throw error;
            },
            editorState: () => $importComposerMarkdown(emitted.current),
        }),
        []
    );
    return (
        <LexicalComposer initialConfig={initialConfig}>
            <Field {...props} emitted={emitted} />
        </LexicalComposer>
    );
};
