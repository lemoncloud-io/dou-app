import type { AuthPort } from '@chatic/ports';

export interface NodeAuthOptions {
    search?: string;
    leaveToHome?: (params: URLSearchParams) => void;
}

export const nodeAuthPorts = ({ search = '', leaveToHome = () => undefined }: NodeAuthOptions = {}): AuthPort => ({
    currentSearch: () => search,
    leaveToHome: query => leaveToHome(new URLSearchParams(query)),
});
