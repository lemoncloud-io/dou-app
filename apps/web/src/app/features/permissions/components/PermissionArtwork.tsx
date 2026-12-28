import { cn } from '@chatic/design-system-primitives';

import type { PermissionKind } from '../lib/permissionDecision';

const BARS = [10, 18, 28, 16, 30, 22, 12, 26, 18, 8, 20, 12];
const TILES = [
    'from-glyph-cyan/50 to-glyph-cyan/20',
    'from-destructive/40 to-glyph-indigo/40',
    'from-glyph-green/50 to-glyph-green/20',
    'from-glyph-indigo/60 to-glyph-indigo/20',
    'from-glyph-cyan/30 to-glyph-green/40',
    'from-glyph-indigo/30 to-destructive/30',
];
const PICKED_TILES: Record<number, number> = { 1: 1, 3: 2 };
const PEOPLE = ['bg-glyph-cyan/50', 'bg-glyph-green/50', 'bg-glyph-indigo/50'];

const Pick = ({ order, className }: { order: number; className?: string }) => (
    <span
        data-guide-part="pick"
        className={cn(
            'flex size-[18px] items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground',
            className
        )}
    >
        {order}
    </span>
);

const CameraArt = () => (
    <div
        data-guide-part="viewfinder"
        className="relative flex h-[130px] w-[150px] items-end justify-center overflow-hidden rounded-[14px] bg-gradient-to-br from-glyph-cyan/50 to-glyph-green/30 pb-2.5"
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
                className={cn('relative size-14 rounded-[9px] bg-gradient-to-br', tile)}
            >
                {PICKED_TILES[at] && <Pick order={PICKED_TILES[at]} className="absolute right-1 top-1" />}
            </span>
        ))}
    </div>
);

const MicrophoneArt = () => (
    <div className="flex h-14 items-center gap-[5px] rounded-[20px] bg-brand-ink px-[18px]">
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
        className="w-[230px] rounded-[14px] bg-background px-3.5 py-3 text-[14px] leading-[1.5] shadow-[0_4px_16px_rgba(0,0,0,0.12)]"
    >
        <p className="truncate font-semibold text-foreground">{sender}</p>
        <p className="truncate text-description">{message}</p>
    </div>
);

const ContactsArt = () => (
    <div className="flex w-[190px] flex-col gap-2.5">
        {PEOPLE.map((person, at) => (
            <span
                key={person}
                data-guide-part="person"
                className="flex items-center gap-2.5 rounded-[12px] bg-background px-3 py-2"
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
