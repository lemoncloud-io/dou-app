import {
    closestCenter,
    DndContext,
    KeyboardCode,
    KeyboardSensor,
    MouseSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type UniqueIdentifier,
} from '@dnd-kit/core';
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@chatic/design-system-primitives';

import type { MiniAppTileEntry } from '../hooks/useMiniAppLauncher';
import { MiniAppGridTile } from './MiniAppGridTile';
import { POP } from './motion';

const HOLD_MS = 200;
const HOLD_SLOP_PX = 8;
const MOUSE_SLOP_PX = 5;
const KEYS = { start: [KeyboardCode.Space], cancel: [KeyboardCode.Esc], end: [KeyboardCode.Space] };
const CELLS = 'grid grid-cols-3 gap-x-2 gap-y-3 px-3';

interface MarkProps {
    label: string;
    adds?: boolean;
    onPress: () => void;
}

const Mark = ({ label, adds, onPress }: MarkProps) => {
    const Icon = adds ? Plus : Minus;
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onPress}
            className="absolute left-[calc(50%-3.25rem)] top-0 flex size-10 items-center justify-center"
        >
            <span
                className={cn(
                    'flex size-5 items-center justify-center rounded-full',
                    adds ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground',
                    POP
                )}
            >
                <Icon aria-hidden="true" size={14} strokeWidth={3} />
            </span>
        </button>
    );
};

interface CellProps {
    tile: MiniAppTileEntry;
    markLabel: string;
    onMark: () => void;
    onPress?: () => void;
}

const SortableCell = ({ tile: { id, ...tile }, markLabel, onMark, onPress }: CellProps) => {
    const { t } = useTranslation();
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id,
        attributes: { roleDescription: t('miniApps.arrange.movable') },
    });
    return (
        <li
            ref={setNodeRef}
            style={{ transform: CSS.Translate.toString(transform), transition }}
            className={cn('relative min-w-0', isDragging && 'z-10 opacity-80')}
        >
            <div
                ref={setActivatorNodeRef}
                {...listeners}
                className="cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] active:cursor-grabbing"
            >
                <MiniAppGridTile
                    tileId={id}
                    {...tile}
                    disabled={false}
                    onPress={onPress}
                    describedBy={attributes['aria-describedby']}
                    roleDescription={attributes['aria-roledescription']}
                />
            </div>
            <Mark label={markLabel} onPress={onMark} />
        </li>
    );
};

interface ArrangeGridProps {
    tiles: MiniAppTileEntry[];
    label: string;
    markLabel: (name: string) => string;
    onMark: (id: string) => void;
    onReorder: (ids: string[]) => void;
    onPress?: (id: string) => (() => void) | undefined;
}

export const MiniAppArrangeGrid = ({ tiles, label, markLabel, onMark, onReorder, onPress }: ArrangeGridProps) => {
    const { t } = useTranslation();
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: MOUSE_SLOP_PX } }),
        useSensor(TouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: HOLD_SLOP_PX } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: KEYS })
    );
    const ids = tiles.map(tile => tile.id);

    const say = (key: string, moved: UniqueIdentifier, at: UniqueIdentifier = moved) =>
        t(`miniApps.arrange.say.${key}`, {
            name: tiles.find(tile => tile.id === moved)?.name ?? '',
            position: ids.indexOf(String(at)) + 1,
            total: ids.length,
        });

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{
                screenReaderInstructions: { draggable: t('miniApps.arrange.say.how') },
                announcements: {
                    onDragStart: ({ active }) => say('lifted', active.id),
                    onDragOver: ({ active, over }) => (over ? say('over', active.id, over.id) : undefined),
                    onDragEnd: ({ active, over }) => say('dropped', active.id, over?.id),
                    onDragCancel: ({ active }) => say('cancelled', active.id),
                },
            }}
            onDragEnd={({ active, over }) => {
                if (!over || active.id === over.id) return;
                onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
            }}
        >
            <SortableContext items={ids} strategy={rectSortingStrategy}>
                <ul className={CELLS} aria-label={label}>
                    {tiles.map(tile => (
                        <SortableCell
                            key={tile.id}
                            tile={tile}
                            markLabel={markLabel(tile.name)}
                            onMark={() => onMark(tile.id)}
                            onPress={onPress?.(tile.id)}
                        />
                    ))}
                </ul>
            </SortableContext>
        </DndContext>
    );
};

interface HiddenGridProps {
    tiles: MiniAppTileEntry[];
    label: string;
    markLabel: (name: string) => string;
    onMark: (id: string) => void;
    onPress: (id: string) => (() => void) | undefined;
}

export const MiniAppHiddenGrid = ({ tiles, label, markLabel, onMark, onPress }: HiddenGridProps) => (
    <ul className={CELLS} aria-label={label}>
        {tiles.map(({ id, ...tile }) => (
            <li key={id} className="relative min-w-0">
                <div className="opacity-50 grayscale">
                    <MiniAppGridTile tileId={id} {...tile} badge={undefined} disabled={false} onPress={onPress(id)} />
                </div>
                <Mark adds label={markLabel(tile.name)} onPress={() => onMark(id)} />
            </li>
        ))}
    </ul>
);
