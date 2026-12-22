import type { ShareDestinationsSnapshot, WebMessageData } from '@chatic/bridge-messages';
import type { IShareIntakeBridge } from '../../bridge';
import type { ILogService } from '../../services';

import { createShareDestinationsHandler, SHARE_DESTINATIONS_MAX } from './shareDestinationsHandler';

jest.mock('../../bridge', () => ({}));

const createLoggerMock = (): jest.Mocked<ILogService> =>
    ({
        subscribe: jest.fn(),
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    }) as unknown as jest.Mocked<ILogService>;

const createBridge = (saveDestinations = jest.fn().mockResolvedValue(undefined)) =>
    ({
        isAvailable: true,
        fetch: jest.fn(),
        release: jest.fn(),
        canSaveDestinations: true,
        saveDestinations,
    }) as jest.Mocked<IShareIntakeBridge>;

const snapshot: ShareDestinationsSnapshot = {
    version: 1,
    cid: 'c1',
    siteId: 's1',
    placeName: 'Home',
    savedAt: 1_700_000_000_000,
    rooms: [
        { id: 'self-1', cid: 'c1', kind: 'self', title: 'Me' },
        { id: 'dm-1', cid: 'c1', kind: 'dm', title: 'Mina', avatarUrl: 'https://cdn.example.com/mina.png' },
    ],
};

const credential = { cid: 'c1', token: 'jwt' };
const readCredential = jest.fn();

beforeEach(() => readCredential.mockReset().mockResolvedValue(credential));

const save = (data: unknown) =>
    ({ type: 'SaveShareDestinations', data }) as unknown as WebMessageData<'SaveShareDestinations'>;

describe('createShareDestinationsHandler', () => {
    it('hands the snapshot to native code as JSON', async () => {
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        const reply = await handleSaveShareDestinations(save({ snapshot }));

        expect(reply).toEqual({ type: 'OnSaveShareDestinations', success: true, data: {} });
        expect(JSON.parse(bridge.saveDestinations.mock.calls[0][0] as string)).toEqual(snapshot);
        expect(JSON.parse(bridge.saveDestinations.mock.calls[0][1] as string)).toEqual(credential);
        expect(readCredential).toHaveBeenCalledWith(snapshot);
    });

    it('still saves the rooms without a credential, so the extension falls back to the app', async () => {
        readCredential.mockResolvedValue(null);
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        await handleSaveShareDestinations(save({ snapshot }));

        expect(bridge.saveDestinations).toHaveBeenCalledWith(expect.any(String), null);
    });

    it('drops fields a row does not have, so nothing else the web adds reaches the extension', async () => {
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        await handleSaveShareDestinations(
            save({ snapshot: { ...snapshot, rooms: [{ ...snapshot.rooms[0], token: 'secret' }] } })
        );

        expect(bridge.saveDestinations.mock.calls[0][0]).not.toContain('secret');
    });

    it('clears the snapshot when the web sends null', async () => {
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        const reply = await handleSaveShareDestinations(save({ snapshot: null }));

        expect(reply.success).toBe(true);
        expect(bridge.saveDestinations).toHaveBeenCalledWith(null, null);
        expect(readCredential).not.toHaveBeenCalled();
    });

    it.each([
        ['no snapshot field', {}],
        ['another version', { snapshot: { ...snapshot, version: 2 } }],
        ['a room with an unknown kind', { snapshot: { ...snapshot, rooms: [{ ...snapshot.rooms[0], kind: 'bot' }] } }],
        [
            'an avatar that is not https',
            { snapshot: { ...snapshot, rooms: [{ ...snapshot.rooms[1], avatarUrl: 'file:///etc/passwd' }] } },
        ],
        [
            'too many rooms',
            { snapshot: { ...snapshot, rooms: Array(SHARE_DESTINATIONS_MAX + 1).fill(snapshot.rooms[0]) } },
        ],
    ])('refuses %s as INVALID without touching native code', async (_, data) => {
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        const reply = await handleSaveShareDestinations(save(data));

        expect(reply).toMatchObject({ success: false, error: { code: 'INVALID' } });
        expect(bridge.saveDestinations).not.toHaveBeenCalled();
    });

    it('answers INTERNAL when native code fails, without logging room titles', async () => {
        const logger = createLoggerMock();
        const bridge = createBridge(jest.fn().mockRejectedValue(new Error('disk full')));
        const { handleSaveShareDestinations } = createShareDestinationsHandler(bridge, logger, readCredential);

        const reply = await handleSaveShareDestinations(save({ snapshot }));

        expect(reply).toMatchObject({ success: false, error: { code: 'INTERNAL' } });
        expect(JSON.stringify([logger.info.mock.calls, logger.warn.mock.calls])).not.toMatch(/Mina|jwt/);
    });
    it('writes saves and clears in the order they came, even when a credential read is slow', async () => {
        const order: string[] = [];
        const bridge = createBridge(jest.fn(async (json: string | null) => void order.push(json ? 'save' : 'clear')));
        let release: (value: object) => void = () => undefined;
        const slow = new Promise<object>(resolve => (release = resolve));
        readCredential.mockImplementationOnce(() => slow);
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        const saved = handleSaveShareDestinations(save({ snapshot }));
        const cleared = handleSaveShareDestinations(save({ snapshot: null }));
        await new Promise(resolve => setTimeout(resolve, 0));
        release(credential);
        await Promise.all([saved, cleared]);

        expect(order).toEqual(['save', 'clear']);
    });

    it('refuses a room of another cloud', async () => {
        const bridge = createBridge();
        const { handleSaveShareDestinations } = createShareDestinationsHandler(
            bridge,
            createLoggerMock(),
            readCredential
        );

        const result = await handleSaveShareDestinations(
            save({ snapshot: { ...snapshot, rooms: [{ id: 'r1', cid: 'c2', kind: 'dm', title: 'Other' }] } })
        );

        expect(result.success).toBe(false);
        expect(bridge.saveDestinations).not.toHaveBeenCalled();
    });
});
