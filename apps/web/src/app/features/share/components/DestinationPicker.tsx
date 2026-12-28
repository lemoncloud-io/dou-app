import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@chatic/design-system-primitives/components/ui/use-toast';
import { ProfileAvatar, SearchInput } from '@chatic/design-system-components-mobile';
import { FLIP_KEY_ATTRIBUTE, GroupLabel, SelectableUserItem, useFlipList } from '@chatic/design-system-patterns-mobile';
import { IconClose, IconSpinner } from '@chatic/design-system-assets/icons';

import { runtime } from '@chatic/runtime-react';

import { haptics } from '../../../bridge/haptics';
import { matchDestinations, type ShareDestination } from '../hooks/useShareDestinations';
import { enterChip, popCheck, shakeRow } from '../lib/pickMotion';

export const SHARE_DESTINATION_MAX = 5;

interface DestinationPickerProps {
    destinations: ShareDestination[];
    isLoading: boolean;
    selected: string[];
    sent?: string[];
    onChange: (ids: string[]) => void;
    max?: number;
    disabled?: boolean;
}

const ROW_ATTRIBUTE = 'data-destination-id';

const withAttribute = (root: Element | null, name: string, value: string): Element | undefined =>
    root ? Array.from(root.querySelectorAll(`[${name}]`)).find(node => node.getAttribute(name) === value) : undefined;

const PickedChips = ({
    items,
    onRemove,
    removeLabel,
    disabled,
}: {
    items: ShareDestination[];
    onRemove: (id: string) => void;
    removeLabel: string;
    disabled: boolean;
}) => {
    const listRef = useRef<HTMLDivElement>(null);
    const keys = items.map(item => item.id);
    const seen = useRef(new Set(keys));
    useFlipList(listRef, keys);
    useLayoutEffect(() => {
        const list = listRef.current;
        const next = new Set(keys);
        for (const key of keys) {
            if (seen.current.has(key)) continue;
            enterChip(withAttribute(list, FLIP_KEY_ATTRIBUTE, key));
        }
        seen.current = next;
    });
    if (items.length === 0) return null;
    return (
        <div
            ref={listRef}
            className="mt-3 flex gap-2 overflow-x-auto rounded-[8px] bg-secondary px-3 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            {items.map(item => (
                <div
                    key={item.id}
                    {...{ [FLIP_KEY_ATTRIBUTE]: item.id }}
                    className="flex w-[60px] shrink-0 flex-col items-center gap-1"
                >
                    <div className="relative">
                        <runtime.avatar.AvatarSource avatar={item.avatar}>
                            {src => <ProfileAvatar src={src} size={48} />}
                        </runtime.avatar.AvatarSource>
                        <button
                            type="button"
                            aria-label={`${removeLabel}: ${item.title}`}
                            disabled={disabled}
                            onClick={() => onRemove(item.id)}
                            className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full border border-background bg-control-idle/90 text-foreground transition-transform active:scale-90 disabled:opacity-50"
                        >
                            <IconClose className="size-3" strokeWidth={2.5} />
                        </button>
                    </div>
                    <span className="w-full truncate text-center text-[13px] font-medium leading-[18px] text-foreground">
                        {item.title}
                    </span>
                </div>
            ))}
        </div>
    );
};

export const DestinationPicker = ({
    destinations,
    isLoading,
    selected,
    sent = [],
    onChange,
    max = SHARE_DESTINATION_MAX,
    disabled = false,
}: DestinationPickerProps) => {
    const { t } = useTranslation();
    const { toast } = useToast();
    const [query, setQuery] = useState('');
    const listRef = useRef<HTMLDivElement>(null);

    const byId = useMemo(() => new Map(destinations.map(destination => [destination.id, destination])), [destinations]);
    const visible = useMemo(() => matchDestinations(destinations, query), [destinations, query]);
    const people = visible.filter(destination => destination.kind !== 'group');
    const groups = visible.filter(destination => destination.kind === 'group');
    const picked = selected.flatMap(id => byId.get(id) ?? []);

    const rowOf = (id: string) => withAttribute(listRef.current, ROW_ATTRIBUTE, id);

    const toggle = (id: string, next: boolean) => {
        if (!next) {
            onChange(selected.filter(pickedId => pickedId !== id));
            return;
        }
        if (selected.includes(id) || sent.includes(id)) return;
        if (selected.length >= max) {
            shakeRow(rowOf(id));
            haptics.play('warning');
            toast({ title: t('share.limit', { max }) });
            return;
        }
        haptics.play('selection');
        onChange([...selected, id]);
        requestAnimationFrame(() => popCheck(rowOf(id)?.querySelector('button > span:last-child')));
    };

    const row = (destination: ShareDestination) => {
        const alreadySent = sent.includes(destination.id);
        return (
            <div key={destination.id} {...{ [ROW_ATTRIBUTE]: destination.id }}>
                <runtime.avatar.AvatarSource avatar={destination.avatar}>
                    {src => (
                        <SelectableUserItem
                            name={destination.title}
                            {...(alreadySent ? { subtitle: t('share.alreadySent') } : {})}
                            avatarSrc={src}
                            checked={selected.includes(destination.id)}
                            onToggle={next => toggle(destination.id, next)}
                            disabled={disabled || alreadySent}
                        />
                    )}
                </runtime.avatar.AvatarSource>
            </div>
        );
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-4 pt-2">
                <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder={t('share.searchPlaceholder')}
                    label={t('share.searchPlaceholder')}
                />
                <PickedChips
                    items={picked}
                    onRemove={id => toggle(id, false)}
                    disabled={disabled}
                    removeLabel={t('share.removeDestination')}
                />
            </div>

            <div ref={listRef} className="flex flex-1 flex-col px-2 pb-2 pt-2">
                {visible.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center py-10">
                        {isLoading ? (
                            <div role="status" className="text-description">
                                <IconSpinner className="size-6 animate-spin" />
                                <span className="sr-only">{t('share.loadingDestinations')}</span>
                            </div>
                        ) : (
                            <p className="text-center text-[16px] text-description">
                                {query.trim() ? t('share.noResults') : t('share.noDestinations')}
                            </p>
                        )}
                    </div>
                ) : (
                    <>
                        {people.length > 0 && <GroupLabel label={t('share.groupPeople')} />}
                        {people.map(row)}
                        {groups.length > 0 && <GroupLabel label={t('share.groupChannels')} />}
                        {groups.map(row)}
                    </>
                )}
            </div>
        </div>
    );
};
