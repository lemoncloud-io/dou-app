import * as qrcodeModule from 'qrcode-generator';

interface QrCode {
    addData(data: string): void;
    make(): void;
    getModuleCount(): number;
    isDark(row: number, col: number): boolean;
}

type QrFactory = (typeNumber: number, level: 'L' | 'M' | 'Q' | 'H') => QrCode;

const loaded = qrcodeModule as unknown as QrFactory & { default?: QrFactory };
const qrcode: QrFactory = loaded.default ?? loaded;

export const QR_MARGIN = 2;

export interface QrMatrix {
    size: number;
    dark(row: number, col: number): boolean;
}

export const qrMatrix = (text: string): QrMatrix => {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    const modules = code.getModuleCount();
    const size = modules + QR_MARGIN * 2;
    const inside = (n: number): boolean => n >= QR_MARGIN && n < QR_MARGIN + modules;
    return {
        size,
        dark: (row, col) => inside(row) && inside(col) && code.isDark(row - QR_MARGIN, col - QR_MARGIN),
    };
};

const CELL = { both: '█', top: '▀', bottom: '▄', none: ' ' } as const;

const cell = (topLight: boolean, bottomLight: boolean): string => {
    if (topLight && bottomLight) return CELL.both;
    if (topLight) return CELL.top;
    if (bottomLight) return CELL.bottom;
    return CELL.none;
};

export const renderQr = (text: string): string[] => {
    const matrix = qrMatrix(text);
    const light = (row: number, col: number): boolean => row < matrix.size && !matrix.dark(row, col);
    const lines: string[] = [];
    for (let row = 0; row < matrix.size; row += 2) {
        let line = '';
        for (let col = 0; col < matrix.size; col++) line += cell(light(row, col), light(row + 1, col));
        lines.push(line);
    }
    return lines;
};
