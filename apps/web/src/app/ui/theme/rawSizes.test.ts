import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const ROOT = resolve(__dirname, '../../../../../..');
const SOURCES = [
    'apps/web/src/app',
    'libs/design-system/chat/mobile/src',
    'libs/design-system/components/mobile/src',
    'libs/design-system/patterns/mobile/src',
];
const SKIPPED = 'apps/web/src/app/features/debug';
const RAW = {
    text: /(?<![\w-])text-(?:\[\d[\d.]*(?:px|r?em)\]|(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-]))/g,
    radius: /(?<![\w-])rounded(?:-(?:[trbl]|[tb][lr]|[se]{1,2}))?-\[\d/g,
    shadow: /(?<![\w-])(?:drop-)?shadow-\[/g,
};
type Counts = [text: number, radius: number, shadow: number];

const HAIRLINE = 'the rounded end of a bar a few pixels thick';
const SMALL = 'a box too small for the first corner step';
const CUTOUT = 'the veil or the edge around a cut-out, drawn as a shadow';

const PILL = 'a pill whose corner animates to the 2xl step';
const GLOW = 'a glow or a wide soft edge no other surface has';
const CODE = 'a pairing code read off one screen and typed on another';

const APP = 'apps/web/src/app/features';
const DS = 'libs/design-system';
const KEPT: Record<string, [...Counts, why: string]> = {
    [`${APP}/channels/components/EmojiPickerSheet.tsx`]: [1, 0, 0, 'an emoji drawn as a picture'],
    [`${APP}/channels/components/RichMessageInput.tsx`]: [0, 1, 0, PILL],
    [`${APP}/channels/hooks/useVoiceMessage.tsx`]: [1, 0, 0, 'the clock of a recording, the only thing on the sheet'],
    [`${APP}/home/components/ChannelCreateMenu.tsx`]: [0, 0, 1, GLOW],
    [`${APP}/home/components/cloud-session/CloudKindTag.tsx`]: [0, 1, 0, SMALL],
    [`${APP}/mypage/pages/CloudManagePage.tsx`]: [1, 0, 0, 'an emoji drawn as a picture'],
    [`${APP}/mypage/pages/CloudUsagePage.tsx`]: [0, 2, 0, SMALL],
    [`${APP}/pairing/pages/PairingApprovePage.tsx`]: [1, 0, 0, CODE],
    [`${APP}/pairing/pages/PairingCodePage.tsx`]: [1, 0, 0, CODE],
    [`${APP}/pairing/components/QrScannerSheet.tsx`]: [0, 0, 1, CUTOUT],
    [`${APP}/permissions/components/PermissionArtwork.tsx`]: [0, 1, 0, HAIRLINE],
    [`${APP}/subscription/components/cards/PlanCompareCard.tsx`]: [0, 0, 1, GLOW],
    [`${DS}/chat/mobile/src/CodeBlock.tsx`]: [1, 0, 0, 'code follows the size of the text around it'],
    [`${DS}/components/mobile/src/audio/AudioSeekBar.tsx`]: [0, 2, 0, HAIRLINE],
    [`${DS}/components/mobile/src/audio/PlaybackRateChip.tsx`]: [0, 1, 0, SMALL],
    [`${DS}/components/mobile/src/badge/CloudStatusBadge.tsx`]: [0, 1, 0, SMALL],
    [`${DS}/components/mobile/src/input/MessageInput.tsx`]: [0, 1, 0, PILL],
    [`${DS}/components/mobile/src/meter/ChartLegend.tsx`]: [0, 1, 0, SMALL],
    [`${DS}/components/mobile/src/meter/StackedBars.tsx`]: [0, 1, 0, HAIRLINE],
    [`${DS}/patterns/mobile/src/error/NotFoundPage.tsx`]: [1, 0, 0, 'the 404 is a picture made of digits'],
    [`${DS}/patterns/mobile/src/media/GridScrubber.tsx`]: [0, 0, 1, CUTOUT],
    [`${DS}/patterns/mobile/src/media/PhotoCropStage.tsx`]: [0, 0, 1, CUTOUT],
    [`${DS}/patterns/mobile/src/media/PhotoEditor.tsx`]: [0, 1, 0, SMALL],
    [`${DS}/patterns/mobile/src/media/Waveform.tsx`]: [0, 1, 0, HAIRLINE],
    [`${DS}/patterns/mobile/src/navigation/FloatingTabBar.tsx`]: [0, 0, 2, 'the lit inner edge of the glass bar'],
    [`${DS}/patterns/mobile/src/overlay/BottomSheet.tsx`]: [0, 1, 0, HAIRLINE],
    [`${DS}/patterns/mobile/src/overlay/DocumentViewer.tsx`]: [0, 1, 0, 'the corner of a sheet of paper'],
    [`${DS}/patterns/mobile/src/overlay/RisingSheet.tsx`]: [0, 1, 0, HAIRLINE],
};

const filesUnder = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return relative(ROOT, path) === SKIPPED ? [] : filesUnder(path);
        return /\.tsx?$/.test(entry.name) && !/\.(?:test|spec|stories)\./.test(entry.name) ? [path] : [];
    });

const countsIn = (path: string): Counts => {
    const source = readFileSync(path, 'utf8');
    return Object.values(RAW).map(pattern => source.match(pattern)?.length ?? 0) as Counts;
};
const FILES = SOURCES.flatMap(source => filesUnder(join(ROOT, source)));

describe('sizes written straight into a mobile screen', () => {
    it('are in no file but the ones listed with a reason', () => {
        const found = FILES.filter(path => countsIn(path).some(count => count > 0)).map(path => relative(ROOT, path));
        expect(found.filter(path => !(path in KEPT))).toEqual([]);
    });

    it('are as many as listed in each of those files', () => {
        const found = Object.fromEntries(Object.keys(KEPT).map(path => [path, countsIn(join(ROOT, path))]));
        const listed = Object.fromEntries(Object.entries(KEPT).map(([path, kept]) => [path, kept.slice(0, 3)]));
        expect(found).toEqual(listed);
    });
});
