import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const tokens = join(__dirname, '../../../libs/design-system/tokens');
const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
const styles = readFileSync(join(__dirname, 'styles.css'), 'utf8');
const entry = readFileSync(join(tokens, 'mobile/src/tokens.css'), 'utf8');
const facesFile = join(tokens, 'mobile/src/fonts.css');
const facesCss = readFileSync(facesFile, 'utf8');
const css = [styles, entry, facesCss, readFileSync(join(tokens, 'src/fontStack.css'), 'utf8')].join('\n');

const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => body);
const fileOf = (body: string) => body.match(/src: url\('([^':]+)'\) format\('woff2'\);/)?.[1] ?? 'no file';

describe('font loading', () => {
    it('does not @import a remote stylesheet, which would block the first paint', () => {
        expect(css).not.toMatch(/@import\s+(url\()?['"]?(https?:)?\/\//);
    });

    it('never asks for an installed Pretendard, by name or through local()', () => {
        expect(entry).toContain("@import '../../src/fontStack.css';");
        expect(css).toMatch(/--font-ui: 'DoU Pretendard', -apple-system,/);
        expect(styles).toMatch(/html\s*{\s*font-family: var\(--font-ui\);/);
        expect(css).not.toMatch(/(?<!DoU )Pretendard( Variable)?['"]?\s*[,;]/);
        expect(css).not.toMatch(/local\(/);
    });

    it('asks for the DoU font only once the root is marked with it', () => {
        expect(css).toMatch(/:root {\s*--font-ui: -apple-system,/);
        expect(css).toMatch(/:root\[data-font='dou'\] {\s*--font-ui: 'DoU Pretendard',/);
    });

    it('loads every face from a file in this repository, with font-display swap', () => {
        expect(entry).toContain("@import './fonts.css';");
        expect(faces.length).toBeGreaterThan(0);
        for (const body of faces) {
            expect(body).toMatch(/font-family: 'DoU Pretendard';/);
            expect(body).toMatch(/font-weight: 400 800;/);
            expect(body).toMatch(/font-display: swap;/);
            expect(existsSync(join(dirname(facesFile), fileOf(body)))).toBe(true);
        }
    });

    it('splits the font by Unicode range, so a phone downloads only the parts its text needs', () => {
        for (const body of faces) expect(body).toMatch(/unicode-range:\s+U\+/);
        expect(new Set(faces.map(fileOf)).size).toBe(faces.length);
    });

    it('opens no connection to a font host from the document head', () => {
        expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/);
    });
});
