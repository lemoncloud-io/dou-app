import { NO_DEV_PRESET, builtPresets, stageEnv } from './presets';

const prod = { VITE_ENV: 'prod', VITE_HOST: 'https://prod.example.com' };
const dev = { VITE_ENV: 'dev', VITE_HOST: 'https://dev.example.com' };

describe('stage presets', () => {
    it('picks the preset of the stage', () => {
        expect(stageEnv({ stage: 'prod', presets: { prod, dev }, processEnv: {} })).toEqual(prod);
        expect(stageEnv({ stage: 'dev', presets: { prod, dev }, processEnv: {} })).toEqual(dev);
    });

    it('lets the process environment override the preset and the env file override both', () => {
        const env = stageEnv({
            stage: 'prod',
            presets: { prod },
            processEnv: { VITE_HOST: 'https://process.example.com', PATH: '/bin' },
            fileEnv: { VITE_HOST: 'https://file.example.com' },
        });
        expect(env).toEqual({ VITE_ENV: 'prod', VITE_HOST: 'https://file.example.com', PATH: '/bin' });
    });

    it('refuses --dev in a build that baked only the prod preset', () => {
        expect(() => stageEnv({ stage: 'dev', presets: { prod }, processEnv: {} })).toThrow(NO_DEV_PRESET);
    });

    it('accepts --dev without a dev preset when an env file is given', () => {
        expect(stageEnv({ stage: 'dev', presets: { prod }, processEnv: {}, fileEnv: dev })).toEqual(dev);
    });

    it('keeps the old behaviour in a build with no presets at all', () => {
        expect(stageEnv({ stage: 'dev', presets: {}, processEnv: { A: '1' } })).toEqual({ A: '1' });
        expect(stageEnv({ stage: 'prod', presets: {}, processEnv: { A: '1' } })).toEqual({ A: '1' });
    });

    it('reads no presets when the build baked none', () => {
        expect(builtPresets()).toEqual({});
    });
});
