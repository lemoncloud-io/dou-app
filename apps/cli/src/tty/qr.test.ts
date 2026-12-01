import jsQR from 'jsqr';

import { renderQr } from './qr';

const SCALE = 6;

const LIGHT: Record<string, [boolean, boolean]> = {
    '█': [true, true],
    '▀': [true, false],
    '▄': [false, true],
    ' ': [false, false],
};

const decode = (lines: string[]): string | null => {
    const columns = [...lines[0]].length;
    const width = columns * SCALE;
    const height = lines.length * 2 * SCALE;
    const data = new Uint8ClampedArray(width * height * 4);
    lines.forEach((line, lineIndex) => {
        [...line].forEach((char, col) => {
            const halves = LIGHT[char];
            halves.forEach((light, half) => {
                const value = light ? 255 : 0;
                for (let dy = 0; dy < SCALE; dy++) {
                    for (let dx = 0; dx < SCALE; dx++) {
                        const y = (lineIndex * 2 + half) * SCALE + dy;
                        const index = (y * width + col * SCALE + dx) * 4;
                        data[index] = value;
                        data[index + 1] = value;
                        data[index + 2] = value;
                        data[index + 3] = 255;
                    }
                }
            });
        });
    });
    return jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data ?? null;
};

describe('terminal QR', () => {
    it('draws a code that a scanner reads back as the same eight digits', () => {
        const lines = renderQr('80703969');
        expect(lines.every(line => [...line].every(char => char in LIGHT))).toBe(true);
        expect(decode(lines)).toBe('80703969');
    });

    it('keeps every line the same width', () => {
        const lines = renderQr('12345678');
        expect(new Set(lines.map(line => [...line].length)).size).toBe(1);
    });
});
