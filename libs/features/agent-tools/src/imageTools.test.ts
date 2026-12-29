import type { AgentImage } from './backend';
import { createAgentTools } from './registry';
import type { Settings } from './settings';
import { fakeBackend, findTool } from './testing';
import type { FakeBackendOptions } from './testing';
import { POSTS } from './toolTypes';

const settings = (overrides: Partial<Settings> = {}): Settings => ({
    tier: 'write',
    allowRooms: ['r1'],
    rateLimit: { perMinute: 1, perHour: 100 },
    ...overrides,
});

const setup = (config: Settings = settings(), options: FakeBackendOptions = {}) => {
    const backend = fakeBackend(options);
    const read = jest.fn(
        async (paths: readonly string[]): Promise<AgentImage[]> =>
            paths.map(path => ({ file: new File([path], path, { type: 'image/png' }), width: 1, height: 1 }))
    );
    const images = { isAbsolute: (path: string) => path.startsWith('/'), read };
    const { tools } = createAgentTools({ backend, getSettings: () => config, images, now: () => 0 });
    const call = (params: unknown) => findTool(tools, 'image_send').handler(params);
    return { backend, read, call, tools };
};

describe('image_send', () => {
    it('is a post, and is listed only with a file port and a backend that can upload', () => {
        expect(findTool(setup().tools, 'image_send').annotations).toEqual(POSTS);
        const images = { isAbsolute: () => true, read: async () => [] };
        const names = (options: Partial<Parameters<typeof createAgentTools>[0]>) =>
            createAgentTools({ backend: fakeBackend(), getSettings: () => settings(), ...options }).tools.map(
                tool => tool.name
            );
        expect(names({})).not.toContain('image_send');
        expect(names({ images, backend: { ...fakeBackend(), sendImages: undefined } })).not.toContain('image_send');
        expect(names({ images })).toContain('image_send');
    });

    it('hands the backend the files in order with text, thread and mentions', async () => {
        const { backend, call } = setup();
        const sent = await call({
            channelId: 'r1',
            paths: ['/b.png', '/a.png'],
            text: 'look',
            parentId: 'r1:2',
            userIds: ['u2'],
        });
        expect(backend.sentImages).toHaveLength(1);
        expect(backend.sentImages[0].images.map(image => image.file.name)).toEqual(['/b.png', '/a.png']);
        expect(backend.sentImages[0]).toMatchObject({
            cloudId: 'cloud1',
            channelId: 'r1',
            text: 'look',
            parentId: 'r1:2',
            mentionUserIds: ['u2'],
        });
        expect(sent).toMatchObject({ channelId: 'r1', parentId: 'r1:2', images: 2, failed: [] });
    });

    it('names the images that were left out by their place in paths', async () => {
        const { call } = setup(settings(), { failedImageIndexes: [1] });
        await expect(call({ channelId: 'r1', paths: ['/a.png', '/b.png'] })).resolves.toMatchObject({
            images: 1,
            failed: [{ index: 1, reason: 'upload_failed' }],
        });
    });

    it.each<[string, Partial<Settings>, string]>([
        ['tier_off', { tier: 'off' }, 'r1'],
        ['tier_read_only', { tier: 'read' }, 'r1'],
        ['room_not_allowed', {}, 'r9'],
        ['room_read_only', { allowRooms: ['r1'], writeRooms: [] }, 'r1'],
    ])('opens no file when the gate answers %s', async (code, overrides, channelId) => {
        const { backend, read, call } = setup(settings(overrides));
        await expect(call({ channelId, paths: ['/a.png'] })).rejects.toMatchObject({ code });
        expect(read).not.toHaveBeenCalled();
        expect(backend.sentImages).toEqual([]);
    });

    it.each<[string, Record<string, unknown>]>([
        ['no paths', {}],
        ['an empty list', { paths: [] }],
        ['eleven files', { paths: Array.from({ length: 11 }, (_, index) => `/${index}.png`) }],
        ['a relative path', { paths: ['/a.png', 'b.png'] }],
        ['a home path', { paths: ['~/a.png'] }],
        ['a path that is not text', { paths: [1] }],
        ['mentions without text', { paths: ['/a.png'], userIds: ['u2'] }],
        ['mentions with blank text', { paths: ['/a.png'], text: ' ', userIds: ['u2'] }],
        ['a thread that is not text', { paths: ['/a.png'], parentId: 5 }],
        ['text that is not text', { paths: ['/a.png'], text: 5 }],
        ['mentions that are not a list', { paths: ['/a.png'], text: 'x', userIds: 'u2' }],
        ['a thread of another room', { paths: ['/a.png'], parentId: 'r2:1' }],
    ])('refuses %s without reading a file or spending the budget', async (_name, params) => {
        const { read, call } = setup();
        await expect(call({ channelId: 'r1', ...params })).rejects.toMatchObject({ code: 'bad_params' });
        expect(read).not.toHaveBeenCalled();
        await call({ channelId: 'r1', paths: ['/a.png'] });
    });

    it('sends to the cloud the write was allowed in, although the active cloud changed while the files were read', async () => {
        const cloud = { id: 'cloud1', me: 'u1' };
        const { backend, read, call } = setup(settings(), { cloud });
        read.mockImplementationOnce(async () => {
            cloud.id = 'cloud2';
            return [];
        });
        await call({ channelId: 'r1', paths: ['/a.png'] });
        expect(backend.sentImages[0].cloudId).toBe('cloud1');
    });

    it('counts one write for one message, however many images it has', async () => {
        const { call } = setup(settings({ rateLimit: { perMinute: 2, perHour: 100 } }));
        await call({ channelId: 'r1', paths: ['/a.png', '/b.png', '/c.png'] });
        await call({ channelId: 'r1', paths: ['/a.png'] });
        await expect(call({ channelId: 'r1', paths: ['/a.png'] })).rejects.toMatchObject({ code: 'rate_limited' });
    });

    it('sends nothing when a file is refused', async () => {
        const { backend, read, call } = setup();
        read.mockRejectedValueOnce(new Error('refused'));
        await expect(call({ channelId: 'r1', paths: ['/a.png'] })).rejects.toThrow('refused');
        expect(backend.sentImages).toEqual([]);
    });
});
