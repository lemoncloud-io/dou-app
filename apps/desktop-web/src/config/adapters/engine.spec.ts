import type { RuntimeEngine } from '@chatic/runtime/engine';
import type { WebHostFacts } from '@chatic/runtime-hybrid-web';

import { engineDesktopMirror } from './engine';

const offered = { runtimeOffer: { contracts: [1], sessionOwner: 'native', held: false } } as unknown as WebHostFacts;
const core = { id: 'core' } as unknown as RuntimeEngine;

describe('engineDesktopMirror', () => {
    it('declares the shared mirror candidates', () => {
        expect(engineDesktopMirror({}).id).toBe('engine.mirror');
    });

    it('runs the page runtime when VITE_SESSION_MIRROR_DISABLED is true, even with an offer', async () => {
        const buildCore = vi.fn(async () => core);
        const outcome = await engineDesktopMirror({ VITE_SESSION_MIRROR_DISABLED: 'true' }).create({
            facts: offered,
            core: buildCore,
        });
        expect(buildCore).toHaveBeenCalledTimes(1);
        expect(outcome).toEqual({ engine: core, owner: { sessionOwner: 'web' } });
    });
});
