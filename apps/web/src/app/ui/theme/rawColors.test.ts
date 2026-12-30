import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const ROOT = resolve(__dirname, '../../../../../..');
const SOURCES = [
    'apps/web/src/app',
    'libs/design-system/assets/src',
    'libs/design-system/chat/mobile/src',
    'libs/design-system/components/mobile/src',
    'libs/design-system/patterns/mobile/src',
];
const PALETTE =
    'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const UTILITY = '(?:bg|text|border(?:-[trblxy])?|from|via|to|ring|fill|stroke|divide|outline|accent|placeholder)';
const RAW_COLOR = new RegExp(
    [
        `\\b${UTILITY}-(?:white|black)(?![\\w-])`,
        `\\b${UTILITY}-(?:${PALETTE})-\\d{2,3}\\b`,
        `\\b${UTILITY}-\\[[^\\]\\s]*(?:#[0-9a-fA-F]{3,8}|rgba?\\()`,
        `\\b(?:fill|stroke|stopColor|color|background\\w*)[=:]\\s*\\{?["'](?:white|black|rgba?\\()`,
        `["']#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})["']`,
    ].join('|'),
    'g'
);

const OVER_MEDIA = 'over a photo, a video, a page of a document or the camera';
const VEIL = 'white on a black veil that covers the screen while work runs';
const BRAND = 'the sign-in button of another company';
const IDENTITY = 'tells one item from another by its name or its kind';
const ARTWORK = 'a picture of a system dialog';
const SCANNED = 'the white ground a QR code is read on';
const THUMB = 'a thumb over two tracks, set apart by its shadow';
const SHADE = 'black and white laid over a token to shade it';
const NOT_DRAWN = 'a mask, an exported file or the browser bar without a skin';

const KEPT: Record<string, [count: number, reason: string]> = {
    'apps/web/src/app/features/channels/components/SaveShareButtons.tsx': [1, OVER_MEDIA],
    'apps/web/src/app/features/pairing/components/QrScannerSheet.tsx': [3, OVER_MEDIA],
    'libs/design-system/chat/mobile/src/MessageMediaTiles.tsx': [11, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/GridScrubber.tsx': [2, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/PhotoCropScreen.tsx': [5, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/PhotoCropStage.tsx': [10, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/PhotoEditor.tsx': [21, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/PhotoGridTile.tsx': [3, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/RecentPhotoStrip.tsx': [3, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/RoomMediaGrid.tsx': [3, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/SelectedPhotoStrip.tsx': [2, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/media/VideoMark.tsx': [3, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/overlay/DocumentViewer.tsx': [10, OVER_MEDIA],
    'libs/design-system/patterns/mobile/src/overlay/MediaViewer.tsx': [15, OVER_MEDIA],
    'apps/web/src/app/features/subscription/pages/SubscriptionConfirmPage.tsx': [3, VEIL],
    'libs/design-system/patterns/mobile/src/error/GlobalLoader.tsx': [5, VEIL],
    'apps/web/src/app/features/mypage/components/SocialProviderIcons.tsx': [4, BRAND],
    'apps/web/src/app/features/miniapps/components/MiniAppParts.tsx': [8, IDENTITY],
    'libs/design-system/components/mobile/src/avatar/CloudAvatar.tsx': [9, IDENTITY],
    'libs/design-system/assets/src/icons/FileKindIcons.tsx': [1, IDENTITY],
    'apps/web/src/app/features/permissions/components/PermissionArtwork.tsx': [4, ARTWORK],
    'apps/web/src/app/features/permissions/components/PermissionGuideScreen.tsx': [1, ARTWORK],
    'apps/web/src/app/features/pairing/pages/PairingCodePage.tsx': [1, SCANNED],
    'libs/design-system/components/mobile/src/switch/Switch.tsx': [1, THUMB],
    'apps/web/src/app/features/channels/utils/bakePhotoEdit.ts': [1, NOT_DRAWN],
    'apps/web/src/app/features/miniapps/utils/bakeMiniAppImage.ts': [1, NOT_DRAWN],
    'libs/design-system/assets/src/icons/IconMyCloud.tsx': [3, SHADE],
    'libs/design-system/assets/src/icons/SwipeActionGlyphs.tsx': [2, NOT_DRAWN],
    'apps/web/src/app/runtime/ThemeApplier.tsx': [2, NOT_DRAWN],
};

const PICTURE = /from '([^']*\.(?:svg|png|jpe?g|webp|gif)|@chatic\/design-system-assets\/images|@chatic\/assets)'/g;
const CHARACTER = 'the DoU cloud character, which has no colour of the theme in it';
const SCREENSHOT = 'a screenshot of the app';
const KEPT_PICTURES: Record<string, string> = {
    'apps/web/src/app/features/account/components/DouLogo.tsx': CHARACTER,
    'apps/web/src/app/features/home/components/cloud-session/DouHomeItem.tsx': CHARACTER,
    'apps/web/src/app/features/onboarding/hooks/useOnboardingSteps.ts': SCREENSHOT,
    'apps/web/src/app/ui/components/CloudLogo.tsx': CHARACTER,
    'libs/design-system/assets/src/images/index.ts': CHARACTER,
    'libs/design-system/components/mobile/src/brand/BrandMark.tsx': CHARACTER,
    'libs/design-system/patterns/mobile/src/error/ErrorFallback.tsx': CHARACTER,
    'libs/design-system/patterns/mobile/src/error/GlobalLoader.tsx': CHARACTER,
    'libs/design-system/patterns/mobile/src/error/RouterErrorFallback.tsx': CHARACTER,
    'libs/design-system/patterns/mobile/src/layout/PullToRefresh.tsx': CHARACTER,
    'apps/web/src/app/features/subscription/pages/CloudGuidePage.tsx': SCREENSHOT,
    'libs/design-system/components/mobile/src/avatar/ProfileAvatar.tsx': CHARACTER,
};

const filesUnder = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return entry.name === 'debug' ? [] : filesUnder(path);
        return /\.tsx?$/.test(entry.name) && !/\.(test|spec|stories)\.tsx?$/.test(entry.name) ? [path] : [];
    });

describe('colours written straight into a screen', () => {
    const found = Object.fromEntries(
        SOURCES.flatMap(source => filesUnder(join(ROOT, source)))
            .map(path => [relative(ROOT, path), readFileSync(path, 'utf8').match(RAW_COLOR)?.length ?? 0] as const)
            .filter(([, count]) => count > 0)
    );

    it('stay only where a skin must not reach, with the reason on record', () => {
        const kept = Object.fromEntries(Object.entries(KEPT).map(([path, [count]]) => [path, count]));
        expect(found).toEqual(kept);
    });

    it('do not hide in a picture file, which no skin can recolour', () => {
        const drawn = SOURCES.flatMap(source => filesUnder(join(ROOT, source)))
            .filter(path => readFileSync(path, 'utf8').match(PICTURE))
            .map(path => relative(ROOT, path));
        expect(drawn.sort()).toEqual(Object.keys(KEPT_PICTURES).sort());
    });
});
