import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve, sep } from 'path';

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

const LEFT: Record<string, Counts> = {
    'apps/web/src/app/features/account': [16, 5, 1],
    'apps/web/src/app/features/appUpdate': [6, 1, 1],
    'apps/web/src/app/features/auth': [24, 3, 0],
    'apps/web/src/app/features/channels': [123, 13, 3],
    'apps/web/src/app/features/feedback': [2, 0, 0],
    'apps/web/src/app/features/help': [8, 0, 0],
    'apps/web/src/app/features/home': [37, 8, 3],
    'apps/web/src/app/features/invite': [49, 3, 1],
    'apps/web/src/app/features/miniapps': [49, 14, 0],
    'apps/web/src/app/features/mypage': [117, 13, 6],
    'apps/web/src/app/features/notifications': [10, 0, 0],
    'apps/web/src/app/features/onboarding': [7, 0, 0],
    'apps/web/src/app/features/pairing': [42, 0, 1],
    'apps/web/src/app/features/permissions': [9, 9, 1],
    'apps/web/src/app/features/place': [26, 2, 2],
    'apps/web/src/app/features/search': [16, 0, 0],
    'apps/web/src/app/features/share': [20, 2, 0],
    'apps/web/src/app/features/subscription': [79, 9, 6],
    'apps/web/src/app/ui/components': [18, 2, 2],
    'libs/design-system/chat/mobile': [46, 14, 5],
    'libs/design-system/components/mobile': [47, 21, 2],
    'libs/design-system/patterns/mobile': [117, 28, 9],
};

const filesUnder = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return relative(ROOT, path) === SKIPPED ? [] : filesUnder(path);
        return /\.tsx?$/.test(entry.name) && !/\.(?:test|spec|stories)\./.test(entry.name) ? [path] : [];
    });

const groupOf = (path: string): string => {
    const parts = relative(ROOT, path).split(sep);
    return parts.slice(0, parts[0] === 'apps' ? 6 : 4).join('/');
};

describe('sizes written straight into a mobile screen', () => {
    it('match the count left in each folder', () => {
        const found: Record<string, Counts> = {};
        for (const path of SOURCES.flatMap(source => filesUnder(join(ROOT, source)))) {
            const source = readFileSync(path, 'utf8');
            const counts = Object.values(RAW).map(pattern => source.match(pattern)?.length ?? 0);
            if (counts.every(count => count === 0)) continue;
            const group = groupOf(path);
            found[group] = (found[group] ?? [0, 0, 0]).map((sum, index) => sum + counts[index]) as Counts;
        }
        expect(found).toEqual(LEFT);
    });
});
