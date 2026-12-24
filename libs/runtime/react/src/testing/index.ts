import * as headless from '@chatic/runtime';
import { fakeRuntimeOf } from '@chatic/runtime/testing';
import type { RuntimeOverrides as Overrides } from '@chatic/runtime/testing';

import * as facade from '../facade';
import { createChannelMutationsHook } from '../data/hooks/useChannelMutations';
import { createChatFeedHook, type ChatFeedGroups } from '../data/hooks/useChatFeed';
import { createSwitchGuardHook } from '../data/hooks/useSwitchGuard';
import { createCloudCatalogRelayResyncHook } from '../data/hooks/useCloudCatalogRelayResync';
import { createCloudSessionCatalogHook } from '../data/hooks/useCloudSessionCatalog';
import { createMyProfileHook } from '../data/hooks/useMyProfile';
import { createMyWorkEmailHook } from '../data/hooks/useMyWorkEmail';
import { createSaveMyProfileHook } from '../data/hooks/useSaveMyProfile';
import { createStartDmHook } from '../data/hooks/useStartDm';
import type { RuntimeGroups } from '../data/hooks/runtimeGroups';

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
    runHostPortsContract,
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
    const groupsOf = () => (built.runtime ?? facade) as unknown as RuntimeGroups;
    const source = {
        ...facade,
        data: {
            ...facade.data,
            useSwitchGuard: createSwitchGuardHook(sessionOf),
            useChannelMutations: createChannelMutationsHook(channelSourcesOf),
            useMyProfile: createMyProfileHook(groupsOf),
            useMyWorkEmail: createMyWorkEmailHook(groupsOf),
            useSaveMyProfile: createSaveMyProfileHook(groupsOf),
            useCloudSessionCatalog: createCloudSessionCatalogHook(groupsOf),
            useCloudCatalogRelayResync: createCloudCatalogRelayResyncHook(groupsOf),
            useStartDm: createStartDmHook(groupsOf),
            useChatFeed: createChatFeedHook(() => (built.runtime ?? facade) as unknown as ChatFeedGroups),
        },
    };
    built.runtime = fakeRuntimeOf(source as Runtime, overrides);
    return built.runtime;
};

export const fakeRuntimeModule = (overrides: RuntimeOverrides = {}): typeof RuntimeReactModule => ({
    ...headless,
    runtime: fakeRuntime(overrides),
});
