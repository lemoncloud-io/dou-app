import type { RuntimePorts } from '@chatic/runtime/engine';

type AuthPorts = RuntimePorts['auth'];

export type PageLocation = Pick<Location, 'search' | 'origin' | 'replace'>;

export const webAuthPorts = (location: PageLocation = window.location): AuthPorts => ({
    currentSearch: () => location.search,
    leaveToHome: query => {
        const target = new URL('/', location.origin);
        target.search = query;
        location.replace(target.toString());
    },
});
