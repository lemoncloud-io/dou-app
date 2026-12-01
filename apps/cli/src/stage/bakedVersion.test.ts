import { createRequire } from 'node:module';

const load = createRequire(__filename);
const { versionDefine } = load('../../scripts/bundle-options.cjs') as {
    versionDefine: (env: Record<string, string | undefined>) => Record<string, string>;
};

describe('baked version', () => {
    it('bakes nothing when no release version is given', () => {
        expect(versionDefine({})).toEqual({});
    });

    it('bakes the release version as a string literal', () => {
        expect(versionDefine({ DOU_VERSION: '0.1.0' })).toEqual({ 'process.env.DOU_BUILD_VERSION': '"0.1.0"' });
    });
});
