import * as headless from '@chatic/runtime';
import { fakeRuntimeOf } from '@chatic/runtime/testing';
import type { RuntimeOverrides as Overrides } from '@chatic/runtime/testing';

import * as facade from '../facade';
import { createChannelMutationsHook } from '../data/hooks/useChannelMutations';
import { createSwitchGuardHook } from '../data/hooks/useSwitchGuard';

import type * as RuntimeReactModule from '../index';

type Runtime = typeof facade;

export type RuntimeOverrides = Overrides<Runtime>;

export {
    browserAppShell,
    browserDiagnostics,
    browserFiles,
    browserHostPorts,
    browserLinks,
    browserMedia,
    browserPush,
    browserSignIn,
    publishTestHostPorts,
    resetTestHostPorts,
} from '@chatic/runtime/testing';

export const fakeRuntime = (overrides: RuntimeOverrides = {}): Runtime => {
    const built: { runtime?: Runtime } = {};
    const sessionOf = () => (built.runtime ?? facade).session;
    const channelSourcesOf = () => {
        const runtime = built.runtime ?? facade;
        return {
            useRuntimeRepositories: runtime.data.useRuntimeRepositories,
            useSessionSelection: runtime.session.useSessionSelection,
            useSwitchGuard: runtime.data.useSwitchGuard,
        };
    };
    const source = {
        ...facade,
        data: {
            ...facade.data,
            useSwitchGuard: createSwitchGuardHook(sessionOf),
            useChannelMutations: createChannelMutationsHook(channelSourcesOf),
        },
    };
    built.runtime = fakeRuntimeOf(source as Runtime, overrides);
    return built.runtime;
};

export const fakeRuntimeModule = (overrides: RuntimeOverrides = {}): typeof RuntimeReactModule => ({
    ...headless,
    runtime: fakeRuntime(overrides),
});
