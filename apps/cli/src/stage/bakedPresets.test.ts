import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const load = createRequire(__filename);
const { presetDefine } = load('../../scripts/bundle-options.cjs') as {
    presetDefine: (env: Record<string, string | undefined>) => Record<string, string>;
};

const baked = (define: Record<string, string>) =>
    JSON.parse(JSON.parse(define['process.env.DOU_BUILD_PRESETS'])) as Record<string, Record<string, string>>;

describe('baked presets', () => {
    let directory: string;
    let prodFile: string;
    let devFile: string;
    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), 'dou-presets-'));
        prodFile = join(directory, 'prod.env');
        devFile = join(directory, 'dev.env');
        writeFileSync(
            prodFile,
            'VITE_ENV=prod\nVITE_HOST=https://prod.example.com\nVITE_DEBUG_CODE=secret\nVITE_FIREBASE_API_KEY=x\n'
        );
        writeFileSync(devFile, 'VITE_ENV=dev\nVITE_HOST=https://dev.example.com\n');
    });
    afterEach(() => rmSync(directory, { recursive: true, force: true }));

    it('bakes nothing when no preset file is named', () => {
        expect(presetDefine({})).toEqual({});
    });

    it('keeps only the allowed keys, so the debug code never lands in a build', () => {
        const presets = baked(presetDefine({ DOU_PRESET_PROD_ENV_FILE: prodFile }));
        expect(presets).toEqual({ prod: { VITE_ENV: 'prod', VITE_HOST: 'https://prod.example.com' } });
        expect(JSON.stringify(presets)).not.toContain('VITE_DEBUG_CODE');
    });

    it('gives a public build no dev preset and an internal build both', () => {
        expect(Object.keys(baked(presetDefine({ DOU_PRESET_PROD_ENV_FILE: prodFile })))).toEqual(['prod']);
        const both = baked(presetDefine({ DOU_PRESET_PROD_ENV_FILE: prodFile, DOU_PRESET_DEV_ENV_FILE: devFile }));
        expect(Object.keys(both).sort()).toEqual(['dev', 'prod']);
    });
});
