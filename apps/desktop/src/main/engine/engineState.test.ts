import type { EngineOutcome } from './engineHost';
import { trackEngineState } from './engineState';

const hostAnswering = (outcome: EngineOutcome) => ({
    start: jest.fn(async () => outcome),
    stop: jest.fn(async () => undefined),
    onExit: jest.fn(() => () => undefined),
});

describe('trackEngineState', () => {
    it('reports serving while the engine holds the session, and starting before it decided', async () => {
        const tracker = trackEngineState(hostAnswering({ status: 'serving', userId: 'u', deviceId: 'd' }));
        expect(tracker.state('undecided')).toEqual({ kind: 'starting' });
        await tracker.host.start();
        expect(tracker.state('starting')).toEqual({ kind: 'starting' });
        expect(tracker.state('native')).toEqual({ kind: 'serving' });
    });

    it('names why the page kept the session', async () => {
        const declined = trackEngineState(hostAnswering({ status: 'declined', reason: 'not-moved' }));
        await declined.host.start();
        expect(declined.state('web')).toEqual({ kind: 'page', reason: 'not-moved' });

        const failed = trackEngineState(hostAnswering({ status: 'failed', reason: 'timeout' }));
        await failed.host.start();
        expect(failed.state('web')).toEqual({ kind: 'page', reason: 'timeout' });

        const gaveUp = trackEngineState(hostAnswering({ status: 'serving', userId: 'u', deviceId: 'd' }));
        await gaveUp.host.start();
        gaveUp.log('engine.gave_up');
        expect(gaveUp.state('web')).toEqual({ kind: 'page', reason: 'gave-up' });

        const released = trackEngineState(hostAnswering({ status: 'serving', userId: 'u', deviceId: 'd' }));
        await released.host.start();
        released.log('engine.released_to_page');
        expect(released.state('web')).toEqual({ kind: 'page', reason: 'released' });
    });

    it('reports starting while a lost engine restarts', async () => {
        const tracker = trackEngineState(hostAnswering({ status: 'serving', userId: 'u', deviceId: 'd' }));
        await tracker.host.start();
        tracker.log('engine.lost');
        expect(tracker.state('native')).toEqual({ kind: 'starting' });
        tracker.log('engine.restarted');
        expect(tracker.state('native')).toEqual({ kind: 'serving' });
    });

    it('forgets an old reason once the engine serves again', async () => {
        const host = hostAnswering({ status: 'serving', userId: 'u', deviceId: 'd' });
        const tracker = trackEngineState(host);
        tracker.log('engine.gave_up');
        await tracker.host.start();
        expect(tracker.state('web')).toEqual({ kind: 'page', reason: 'unknown' });
    });
});
