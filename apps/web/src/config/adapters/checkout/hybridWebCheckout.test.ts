import { leaveForWeb } from '@chatic/host-web-browser';
import { SHELL_HARNESS_GLOBAL } from '@chatic/runtime-hybrid-web';

import { hybridWebCheckout, isProductionBuild } from './hybridWebCheckout';

const harnessed = { [SHELL_HARNESS_GLOBAL]: { version: 1, sandbox: true } };

describe('isProductionBuild', () => {
    it('reads harness values only in a dev or local build', () => {
        expect(isProductionBuild('DEV')).toBe(false);
        expect(isProductionBuild('LOCAL')).toBe(false);
        expect(isProductionBuild('PROD')).toBe(true);
        expect(isProductionBuild(undefined)).toBe(true);
    });
});

describe('hybridWebCheckout', () => {
    it('ignores the harness values in a production build and leaves for the website as before', () => {
        const checkout = hybridWebCheckout(harnessed);
        expect(checkout).not.toHaveProperty('sandbox');
        expect(checkout.open).toBe(leaveForWeb);
    });

    it('leaves for the website when the host injected no harness values, as the mobile app', () => {
        expect(hybridWebCheckout({})).toEqual({ kind: 'web', open: leaveForWeb });
    });
});
