import { cn } from '@chatic/design-system-primitives';

import type { PermissionKind } from '../lib/permissionDecision';

const BARS = [10, 18, 28, 16, 30, 22, 12, 26, 18, 8, 20, 12];
const TILES = [
    'from-glyph-files/50 to-glyph-files/20',
    'from-destructive/40 to-glyph-camera/40',
    'from-glyph-photos/50 to-glyph-photos/20',
    'from-glyph-camera/60 to-glyph-camera/20',
    'from-glyph-files/30 to-glyph-photos/40',
    'from-glyph-camera/30 to-destructive/30',
];
const PICKED_TILES: Record<number, number> = { 1: 1, 3: 2 };
const PEOPLE = ['bg-glyph-files/50', 'bg-glyph-photos/50', 'bg-glyph-camera/50'];

const Pick = ({ order, className }: { order: number; className?: string }) => (
    <span
        data-guide-part="pick"
        className={cn(
            'flex size-[18px] items-center justify-center rounded-full bg-primary text-micro font-semibold text-primary-foreground',
            className
        )}
    >
        {order}
    </span>
);

const CameraArt = () => (
    <div
        data-guide-part="viewfinder"
        className="relative flex h-[130px] w-[150px] items-end justify-center overflow-hidden rounded-tile bg-gradient-to-br from-glyph-files/50 to-glyph-photos/30 pb-2.5"
    >
        <span data-guide-part="shutter" className="size-[30px] rounded-full bg-white ring-[3px] ring-black/20" />
        <span data-guide-part="flash" className="absolute inset-0 bg-white opacity-0" />
    </div>
);

const PhotosArt = () => (
    <div className="grid grid-cols-3 gap-1.5">
        {TILES.map((tile, at) => (
            <span
                key={tile}
                data-guide-part="tile"
                className={cn('relative size-14 rounded-sm bg-gradient-to-br', tile)}
            >
                {PICKED_TILES[at] && <Pick order={PICKED_TILES[at]} className="absolute right-1 top-1" />}
            </span>
        ))}
    </div>
);

const MicrophoneArt = () => (
    <div className="flex h-14 items-center gap-[5px] rounded-panel bg-brand px-[18px]">
        {BARS.map((height, at) => (
            <span
                key={`${at}-${height}`}
                data-guide-part="bar"
                style={{ height }}
                className="w-1 rounded-[2px] bg-white"
            />
        ))}
    </div>
);

const NotificationsArt = ({ sender, message }: { sender: string; message: string }) => (
    <div
        data-guide-part="card"
        className="w-[230px] rounded-tile bg-background px-3.5 py-3 text-footnote leading-[1.5] shadow-popup"
    >
        <p className="truncate font-semibold text-foreground">{sender}</p>
        <p className="truncate text-muted-foreground">{message}</p>
    </div>
);

const ContactsArt = () => (
    <div className="flex w-[190px] flex-col gap-2.5">
        {PEOPLE.map((person, at) => (
            <span
                key={person}
                data-guide-part="person"
                className="flex items-center gap-2.5 rounded-lg bg-background px-3 py-2"
            >
                <span className={cn('size-7 shrink-0 rounded-full', person)} />
                <span className="h-2 flex-1 rounded-full bg-muted" />
                {at < 2 ? <Pick order={at + 1} className="shrink-0" /> : <span className="size-[18px]" />}
            </span>
        ))}
    </div>
);

export interface PermissionArtworkProps {
    kind: PermissionKind;
    sample: { sender: string; message: string };
}

export const PermissionArtwork = ({ kind, sample }: PermissionArtworkProps) => {
    switch (kind) {
        case 'CAMERA':
            return <CameraArt />;
        case 'PHOTO_LIBRARY':
            return <PhotosArt />;
        case 'MICROPHONE':
            return <MicrophoneArt />;
        case 'NOTIFICATIONS':
            return <NotificationsArt {...sample} />;
        default:
            return <ContactsArt />;
    }
};
