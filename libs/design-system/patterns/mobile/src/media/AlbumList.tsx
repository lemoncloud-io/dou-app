import { cn } from '@chatic/design-system-primitives';

import { PreviewImage } from './PreviewImage';
import type { PhotoAlbum } from './types';

export interface AlbumListProps {
    albums: PhotoAlbum[];
    onSelect: (id: string) => void;
    formatCount?: (count: number) => string;
    className?: string;
}

export const AlbumList = ({ albums, onSelect, formatCount = count => String(count), className }: AlbumListProps) => (
    <ul className={cn('flex w-full flex-col gap-0.5 px-4 py-1', className)}>
        {albums.map(album => (
            <li key={album.id}>
                <button
                    type="button"
                    onClick={() => onSelect(album.id)}
                    className="flex w-full items-center gap-4 py-[7px] text-left"
                >
                    <span className="relative size-16 shrink-0 overflow-hidden rounded-sm bg-muted">
                        <PreviewImage src={album.coverSrc ?? ''} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1 font-medium leading-[1.5]">
                        <span className="truncate text-body tracking-[-0.08px] text-foreground">{album.title}</span>
                        <span className="text-footnote tracking-[-0.07px] text-muted-foreground">
                            {formatCount(album.count)}
                        </span>
                    </span>
                </button>
            </li>
        ))}
    </ul>
);
