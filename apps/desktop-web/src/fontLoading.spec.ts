import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

const tokens = join(__dirname, '../../../libs/design-system/tokens');
const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
const styles = readFileSync(join(__dirname, 'styles.css'), 'utf8');
const entry = readFileSync(join(tokens, 'desktop/src/tokens.css'), 'utf8');
const facesFile = join(tokens, 'desktop/src/fonts.css');
const facesCss = readFileSync(facesFile, 'utf8');
const css = [styles, entry, facesCss, readFileSync(join(tokens, 'src/fontStack.css'), 'utf8')].join('\n');

const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => body ?? '');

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

    it('declares the weights the UI uses, with font-display swap', () => {
        expect(entry).toContain("@import './fonts.css';");
        expect(faces).toHaveLength(1);
        expect(faces[0]).toMatch(/font-family: 'DoU Pretendard';/);
        expect(faces[0]).toMatch(/font-weight: 400 800;/);
        expect(faces[0]).toMatch(/font-display: swap;/);
    });

    it('loads the full file from this repository, not a part, because the parts have no U+200B glyph', () => {
        const file = faces[0]?.match(/src: url\('([^':]+)'\) format\('woff2'\);/)?.[1] ?? 'no file';
        expect(file).toMatch(/\/PretendardVariable\.woff2$/);
        expect(existsSync(join(dirname(facesFile), file))).toBe(true);
        expect(faces[0]).not.toMatch(/unicode-range/);
    });

    it('opens no connection to a font host from the document head', () => {
        expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/);
    });
});
