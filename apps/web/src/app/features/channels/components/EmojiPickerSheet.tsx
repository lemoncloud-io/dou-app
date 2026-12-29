import {
    memo,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
    type TouchEvent as ReactTouchEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';
import { IconSearch } from '@chatic/design-system-assets/icons';
import { RisingSheet, type RisingSheetHandle } from '@chatic/design-system-patterns-mobile';
import {
    CarFront,
    Clock,
    Heart,
    Leaf,
    Lightbulb,
    Smile,
    ThumbsUp,
    User,
    Utensils,
    Volleyball,
    type LucideIcon,
} from 'lucide-react';

import { useRecentEmojiStore } from '../stores/useRecentEmojiStore';
import { EMOJI_CATEGORIES, emojiNameKey } from '../utils/emoji';
import { reactionKey, type ReactionTally } from '../utils/foldReactions';
import { LONG_PRESS_DELAY_MS, MOVE_CANCEL_PX } from '../utils/longPress';
import { emojiSearchEntry, searchEmoji } from '../utils/searchEmoji';

const COLUMNS = 7;
const CELL_PX = 48;
const ROW_GAP_PX = 2;
const SECTION_TITLE_PX = 40;
const JUMP_MS = 600;
const RECENT = 'recent';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
    [RECENT]: Clock,
    smileys: Smile,
    gestures: ThumbsUp,
    people: User,
    nature: Leaf,
    food: Utensils,
    activity: Volleyball,
    travel: CarFront,
    objects: Lightbulb,
    symbols: Heart,
};

const ALL_EMOJIS = EMOJI_CATEGORIES.flatMap(category => category.emojis);

const categoryLabelKey = (key: string): string => (key === RECENT ? 'emoji.recent' : `emoji.cat.${key}`);

interface EmojiPickerSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onPick: (emoji: string) => void;
    tallies?: ReactionTally[];
}

interface EmojiPress {
    start: (event: ReactPointerEvent<HTMLButtonElement>, emoji: string, name: string) => void;
    move: (event: ReactPointerEvent<HTMLButtonElement>) => void;
    end: () => void;
    contextMenu: (event: ReactMouseEvent<HTMLButtonElement>, emoji: string, name: string) => void;
    pick: (event: ReactMouseEvent<HTMLButtonElement>, emoji: string) => void;
}

const useEmojiPress = (open: boolean, onPick: (emoji: string) => void) => {
    const [held, setHeld] = useState<HeldEmoji | null>(null);
    const onPickRef = useRef(onPick);
    onPickRef.current = onPick;
    const timerRef = useRef<number | null>(null);

    const press = useMemo<EmojiPress>(() => {
        let origin: { x: number; y: number } | null = null;
        let longPressFired = false;

        const clearTimer = () => {
            if (timerRef.current !== null) window.clearTimeout(timerRef.current);
            timerRef.current = null;
        };
        const showName = (target: HTMLElement, emoji: string, name: string) => {
            if (!name) return;
            longPressFired = true;
            const rect = target.getBoundingClientRect();
            setHeld({ emoji, name, x: rect.left + rect.width / 2, y: rect.top });
        };

        return {
            start: (event, emoji, name) => {
                clearTimer();
                longPressFired = false;
                origin = { x: event.clientX, y: event.clientY };
                const target = event.currentTarget;
                timerRef.current = window.setTimeout(() => {
                    timerRef.current = null;
                    showName(target, emoji, name);
                }, LONG_PRESS_DELAY_MS);
            },
            move: event => {
                if (!origin) return;
                if (
                    Math.abs(event.clientX - origin.x) > MOVE_CANCEL_PX ||
                    Math.abs(event.clientY - origin.y) > MOVE_CANCEL_PX
                ) {
                    clearTimer();
                    setHeld(null);
                }
            },
            end: () => {
                clearTimer();
                setHeld(null);
            },
            contextMenu: (event, emoji, name) => {
                event.preventDefault();
                clearTimer();
                showName(event.currentTarget, emoji, name);
            },
            pick: (event, emoji) => {
                const swallowed = event.detail !== 0 && longPressFired;
                longPressFired = false;
                if (!swallowed) onPickRef.current(emoji);
            },
        };
    }, []);

    useEffect(() => press.end, [open, press]);

    return { held, press };
};

interface EmojiCellProps {
    emoji: string;
    name: string;
    mine: boolean;
    press: EmojiPress;
}

const EmojiCell = memo(({ emoji, name, mine, press }: EmojiCellProps) => (
    <button
        type="button"
        onClick={event => press.pick(event, emoji)}
        onPointerDown={event => press.start(event, emoji, name)}
        onPointerMove={press.move}
        onPointerUp={press.end}
        onPointerLeave={press.end}
        onPointerCancel={press.end}
        onContextMenu={event => press.contextMenu(event, emoji, name)}
        aria-label={name || undefined}
        aria-pressed={mine}
        className={cn(
            'flex h-12 w-full select-none items-center justify-center rounded-2xl border-[1.5px] text-[30px] leading-none transition-transform duration-100 [-webkit-touch-callout:none] active:scale-[0.84] motion-reduce:transition-none motion-reduce:active:scale-100',
            mine ? 'border-main-accent bg-main-accent/[0.12]' : 'border-transparent'
        )}
    >
        {emoji}
    </button>
));
EmojiCell.displayName = 'EmojiCell';

interface EmojiGridProps {
    title: string;
    emojis: string[];
    nameOf: (emoji: string) => string;
    mineKeys: ReadonlySet<string>;
    press: EmojiPress;
    sectionKey?: string;
}

const sectionHeight = (count: number): number =>
    SECTION_TITLE_PX + Math.ceil(count / COLUMNS) * (CELL_PX + ROW_GAP_PX) - ROW_GAP_PX;

const EmojiGrid = ({ title, emojis, nameOf, mineKeys, press, sectionKey }: EmojiGridProps) => (
    <section
        aria-label={title}
        data-emoji-section={sectionKey}
        style={
            sectionKey
                ? { contentVisibility: 'auto', containIntrinsicSize: `auto ${sectionHeight(emojis.length)}px` }
                : undefined
        }
    >
        <h3 className="flex h-10 items-end px-1 pb-1.5 text-caption font-semibold leading-[18px] text-muted-foreground">
            {title}
        </h3>
        <div className="grid grid-cols-7 gap-0.5">
            {emojis.map(emoji => (
                <EmojiCell
                    key={emoji}
                    emoji={emoji}
                    name={nameOf(emoji)}
                    mine={mineKeys.has(reactionKey(emoji))}
                    press={press}
                />
            ))}
        </div>
    </section>
);

interface EmojiListProps {
    query: string;
    recent: string[];
    mineKeys: ReadonlySet<string>;
    press: EmojiPress;
}

const EmojiList = memo(({ query, recent, mineKeys, press }: EmojiListProps) => {
    const { t } = useTranslation();
    const { t: tName } = useTranslation('emoji', { useSuspense: false });
    const { t: tKeywords } = useTranslation('emoji-keywords', { useSuspense: false });
    const nameOf = useCallback((emoji: string) => tName(emojiNameKey(emoji), { defaultValue: '' }), [tName]);
    const entries = useMemo(
        () =>
            ALL_EMOJIS.map(emoji =>
                emojiSearchEntry(emoji, nameOf(emoji), tKeywords(emojiNameKey(emoji), { defaultValue: '' }))
            ),
        [nameOf, tKeywords]
    );
    const searching = query.trim() !== '';
    const found = useMemo(() => (searching ? searchEmoji(entries, query) : []), [entries, query, searching]);

    if (searching) {
        return (
            <div className="px-4">
                {found.length > 0 ? (
                    <EmojiGrid
                        title={t('emoji.results', { total: found.length })}
                        emojis={found}
                        nameOf={nameOf}
                        mineKeys={mineKeys}
                        press={press}
                    />
                ) : (
                    <p role="status" className="py-10 text-center text-callout text-muted-foreground">
                        {t('emoji.noResults')}
                    </p>
                )}
            </div>
        );
    }

    return (
        <div className="px-4">
            {recent.length > 0 && (
                <EmojiGrid
                    title={t('emoji.recent')}
                    emojis={recent}
                    nameOf={nameOf}
                    mineKeys={mineKeys}
                    press={press}
                    sectionKey={RECENT}
                />
            )}
            {EMOJI_CATEGORIES.map(category => (
                <EmojiGrid
                    key={category.key}
                    title={t(categoryLabelKey(category.key))}
                    emojis={category.emojis}
                    nameOf={nameOf}
                    mineKeys={mineKeys}
                    press={press}
                    sectionKey={category.key}
                />
            ))}
        </div>
    );
});
EmojiList.displayName = 'EmojiList';

interface CategoryBarProps {
    categories: string[];
    active: string;
    onJump: (key: string) => void;
}

const CategoryBar = ({ categories, active, onJump }: CategoryBarProps) => {
    const { t } = useTranslation();
    const index = Math.max(0, categories.indexOf(active));
    return (
        <nav aria-label={t('chat.room.pickEmoji')} className="relative mx-3 flex border-b border-border">
            <span
                aria-hidden
                style={{ width: `${100 / categories.length}%`, transform: `translateX(${index * 100}%)` }}
                className="absolute left-0 top-1 h-9 rounded-xl bg-muted transition-transform duration-200 ease-out motion-reduce:transition-none"
            />
            {categories.map(key => {
                const Icon = CATEGORY_ICONS[key];
                const current = key === categories[index];
                return (
                    <button
                        key={key}
                        type="button"
                        aria-label={t(categoryLabelKey(key))}
                        aria-current={current || undefined}
                        onClick={() => onJump(key)}
                        className={cn(
                            'relative flex h-11 min-w-0 flex-1 items-center justify-center',
                            current ? 'text-foreground' : 'text-muted-foreground'
                        )}
                    >
                        <Icon size={22} strokeWidth={1.8} aria-hidden />
                    </button>
                );
            })}
        </nav>
    );
};

const EmojiPickerSheetBody = ({ open, onOpenChange, onPick, tallies }: EmojiPickerSheetProps) => {
    const { t } = useTranslation();
    const storedRecent = useRecentEmojiStore(s => s.recent);
    const remember = useRecentEmojiStore(s => s.remember);
    const sheetRef = useRef<RisingSheetHandle>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const fieldRef = useRef<HTMLInputElement>(null);
    const jumpRef = useRef(0);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState('');

    const { held, press } = useEmojiPress(open, emoji => {
        remember(emoji);
        onPick(emoji);
    });

    useEffect(() => {
        if (!open) return;
        jumpRef.current = 0;
        setQuery('');
        setActive('');
    }, [open]);

    const recent = useMemo(() => storedRecent.slice(0, COLUMNS), [storedRecent]);
    const mineKeys = useMemo(() => new Set(tallies?.filter(tally => tally.mine).map(tally => tally.key)), [tallies]);
    const categories = useMemo(
        () => [...(recent.length > 0 ? [RECENT] : []), ...EMOJI_CATEGORIES.map(category => category.key)],
        [recent.length]
    );
    const searching = query.trim() !== '';

    const search = (next: string) => {
        jumpRef.current = 0;
        setQuery(next);
        setActive('');
        sheetRef.current?.toStart();
    };

    const riseThenFocus = (event: ReactTouchEvent<HTMLLabelElement>) => {
        const field = fieldRef.current;
        if (!field || document.activeElement === field || !event.cancelable || event.defaultPrevented) return;
        event.preventDefault();
        sheetRef.current?.rise();
        field.focus({ preventScroll: true });
    };

    const sections = () => Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-emoji-section]') ?? []);

    const trackCategory = () => {
        if (Date.now() < jumpRef.current) return;
        const line = (sheetRef.current?.contentTop() ?? 0) + SECTION_TITLE_PX;
        const reached = sections().filter(section => section.getBoundingClientRect().top <= line);
        const key = reached[reached.length - 1]?.dataset.emojiSection;
        if (key) setActive(key);
    };

    const jumpTo = (key: string) => {
        const section = sections().find(element => element.dataset.emojiSection === key);
        if (!section) return;
        jumpRef.current = Date.now() + JUMP_MS;
        setActive(key);
        sheetRef.current?.scrollToStart(section);
    };

    return (
        <RisingSheet
            open={open}
            onOpenChange={onOpenChange}
            title={t('chat.room.pickEmoji')}
            closeLabel={t('common.close')}
            handleRef={sheetRef}
            onScroll={trackCategory}
            header={
                <>
                    <div className="flex items-center gap-3 px-4 pb-1.5 pt-[21px]">
                        <label
                            onTouchEnd={riseThenFocus}
                            className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-muted px-3.5"
                        >
                            <IconSearch className="size-5 shrink-0 text-foreground" strokeWidth={2} />
                            <input
                                ref={fieldRef}
                                type="text"
                                inputMode="search"
                                enterKeyHint="search"
                                autoComplete="off"
                                value={query}
                                onChange={event => search(event.target.value)}
                                onFocus={() => sheetRef.current?.rise()}
                                aria-label={t('emoji.search')}
                                placeholder={t('emoji.search')}
                                className="min-w-0 flex-1 bg-transparent text-body font-medium text-foreground outline-none placeholder:text-muted-foreground"
                            />
                        </label>
                        {searching && (
                            <button
                                type="button"
                                onClick={() => search('')}
                                className="h-11 shrink-0 text-body font-medium text-foreground"
                            >
                                {t('common.cancel')}
                            </button>
                        )}
                    </div>
                    {!searching && <CategoryBar categories={categories} active={active} onJump={jumpTo} />}
                </>
            }
        >
            <div ref={listRef}>
                <EmojiList query={query} recent={recent} mineKeys={mineKeys} press={press} />
            </div>
            {held && <EmojiNameBubble held={held} />}
        </RisingSheet>
    );
};

export const EmojiPickerSheet = memo(EmojiPickerSheetBody);

interface HeldEmoji {
    emoji: string;
    name: string;
    x: number;
    y: number;
}

const BUBBLE_EDGE_MARGIN_PX = 8;

export const clampBubbleLeft = (centerX: number, width: number, viewportWidth: number): number => {
    const max = viewportWidth - BUBBLE_EDGE_MARGIN_PX - width;
    return Math.max(BUBBLE_EDGE_MARGIN_PX, Math.min(centerX - width / 2, max));
};

const EmojiNameBubble = ({ held }: { held: HeldEmoji }) => {
    const ref = useRef<HTMLDivElement>(null);
    const [left, setLeft] = useState<number | null>(null);

    useLayoutEffect(() => {
        setLeft(clampBubbleLeft(held.x, ref.current?.offsetWidth ?? 0, window.innerWidth));
    }, [held]);

    return createPortal(
        <div
            ref={ref}
            aria-hidden
            data-testid="emoji-name-bubble"
            style={{ left: left ?? 0, top: held.y - 6, visibility: left === null ? 'hidden' : 'visible' }}
            className="pointer-events-none fixed z-[60] flex max-w-[calc(100vw-16px)] -translate-y-full items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-footnote leading-5 text-background shadow-lg"
        >
            <span className="text-heading leading-7">{held.emoji}</span>
            <span className="truncate">{held.name}</span>
        </div>,
        document.body
    );
};
