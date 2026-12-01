import { runCli } from '../cli';
import type { Boot } from '../boot';

const googleLogin = jest.fn();
jest.mock('./google', () => ({
    ...jest.requireActual('./google'),
    googleLogin: (context: unknown) => googleLogin(context),
}));

const pairNode = jest.fn();
jest.mock('@chatic/host-node', () => ({
    ...jest.requireActual('@chatic/host-node'),
    pairNode: (options: unknown) => pairNode(options),
}));

const harness = () => {
    const out: string[] = [];
    const err: string[] = [];
    const boot: Boot = jest.fn(async () => ({ stop: async () => undefined }));
    const service = {
        platform: 'linux' as NodeJS.Platform,
        home: '/tmp/dou-route-home',
        uid: 501,
        exec: jest.fn(async () => ({ code: 1, stdout: '', stderr: '' })),
        execPath: '/tmp/dou-route-home/dou',
        argv1: undefined,
    };
    return { out, err, boot, service, io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) } };
};

describe('login --method google', () => {
    it('runs the Google sign-in with the stage, the env and --json, and never pairs', async () => {
        const h = harness();
        googleLogin.mockResolvedValueOnce(0);
        await expect(
            runCli(['--dev', 'login', '--method', 'google', '--json'], {
                ...h,
                presets: { dev: { VITE_SOCIAL_OAUTH_ENDPOINT: 'https://relay.example' } },
            })
        ).resolves.toBe(0);
        expect(googleLogin).toHaveBeenCalledWith(
            expect.objectContaining({
                stage: 'dev',
                json: true,
                env: expect.objectContaining({ VITE_SOCIAL_OAUTH_ENDPOINT: 'https://relay.example' }),
            })
        );
        expect(pairNode).not.toHaveBeenCalled();
    });

    it('is the third choice in the terminal menu', async () => {
        const h = harness();
        googleLogin.mockResolvedValueOnce(1);
        const prompter = { ask: jest.fn(async () => '3'), close: jest.fn() };
        await expect(runCli(['login'], { ...h, presets: {}, prompter: () => prompter })).resolves.toBe(1);
        expect(googleLogin).toHaveBeenCalledWith(expect.objectContaining({ stage: 'prod', json: false }));
    });
});
