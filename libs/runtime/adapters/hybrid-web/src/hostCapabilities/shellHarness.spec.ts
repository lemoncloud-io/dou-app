import {
    hybridWebCheckout,
    readShellHarness,
    SHELL_HARNESS_GLOBAL,
    shellCheckoutUrl,
    shellWebCheckout,
} from './shellHarness';

const page = (value: unknown) => ({ [SHELL_HARNESS_GLOBAL]: value });

describe('readShellHarness', () => {
    it('reads what the virtual shell injected', () => {
        expect(readShellHarness(page({ version: 1, sandbox: true }), { productionBuild: false })).toEqual({
            version: 1,
            sandbox: true,
        });
        expect(
            readShellHarness(page({ version: 1, sandbox: false, subscriptionWeb: 'http://localhost:5004/x' }), {
                productionBuild: false,
            })
        ).toEqual({ version: 1, sandbox: false, subscriptionWeb: 'http://localhost:5004' });
    });

    it('ignores the values in a production build, even when they are there', () => {
        expect(readShellHarness(page({ version: 1, sandbox: true }), { productionBuild: true })).toBeNull();
    });

    it('reads nothing on a host that injected nothing, as the mobile app', () => {
        expect(readShellHarness({}, { productionBuild: false })).toBeNull();
        expect(readShellHarness(undefined, { productionBuild: false })).toBeNull();
    });

    it('ignores a shape it does not know, and an origin that is not http', () => {
        expect(readShellHarness(page({ version: 2, sandbox: true }), { productionBuild: false })).toBeNull();
        expect(readShellHarness(page({ version: 1, sandbox: 'yes' }), { productionBuild: false })).toBeNull();
        expect(
            readShellHarness(page({ version: 1, sandbox: false, subscriptionWeb: 'javascript:alert(1)' }), {
                productionBuild: false,
            })
        ).toEqual({ version: 1, sandbox: false });
    });
});

describe('shellCheckoutUrl', () => {
    const plans = 'https://app-dev.chatic.io/subscription/plans';

    it('keeps the deployed address when no local subscription website answered', () => {
        expect(shellCheckoutUrl(plans, { version: 1, sandbox: false })).toBe(plans);
    });

    it('moves the page onto the local subscription website, and asks it for the sandbox', () => {
        expect(
            shellCheckoutUrl(`${plans}?from=app`, {
                version: 1,
                sandbox: true,
                subscriptionWeb: 'http://localhost:5004',
            })
        ).toBe('http://localhost:5004/subscription/plans?from=app&sandbox=1');
    });
});

describe('hybridWebCheckout', () => {
    const web = () => ({ kind: 'web' as const, open: jest.fn() });

    it('hands back the given web checkout in a production build, even with harness values', () => {
        const given = web();
        expect(
            hybridWebCheckout({ page: page({ version: 1, sandbox: true }), productionBuild: true, web: given })
        ).toBe(given);
    });

    it('hands back the given web checkout when the host injected no harness values, as the mobile app', () => {
        const given = web();
        expect(hybridWebCheckout({ page: {}, productionBuild: false, web: given })).toBe(given);
    });

    it('carries the shell sandbox when the virtual shell injected one', () => {
        const checkout = hybridWebCheckout({
            page: page({ version: 1, sandbox: true }),
            productionBuild: false,
            web: web(),
        });
        expect(checkout).toMatchObject({ kind: 'web', sandbox: true });
    });
});

describe('shellWebCheckout', () => {
    it('carries the shell sandbox for the in-app checkout', () => {
        const web = { kind: 'web' as const, open: jest.fn() };
        expect(shellWebCheckout({ version: 1, sandbox: true }, web).sandbox).toBe(true);
        expect(shellWebCheckout({ version: 1, sandbox: false }, web).sandbox).toBe(false);
    });

    it('leaves for the local subscription website with the sandbox, for what stays there', () => {
        const web = { kind: 'web' as const, open: jest.fn() };
        shellWebCheckout({ version: 1, sandbox: true, subscriptionWeb: 'http://localhost:5004' }, web).open(
            'https://app-dev.chatic.io/subscription'
        );
        expect(web.open).toHaveBeenCalledWith('http://localhost:5004/subscription?sandbox=1', { replace: false });
    });
});
