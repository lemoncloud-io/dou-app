import type { AppMessageData, WebMessageResponse } from '@chatic/bridge-messages';
import type { ProviderSignInOutcome, StorePurchase } from '@chatic/ports';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const same = <T extends true>(): T => true as T;

describe('host port domain types match the composed bridge messages the adapters pass through', () => {
    it('checkout', () => {
        expect(
            same<Same<StorePurchase, WebMessageResponse<'FetchCurrentPurchases'>['data']['purchases'][number]>>()
        ).toBe(true);
    });

    it('signIn', () => {
        expect(same<Same<ProviderSignInOutcome, AppMessageData<'OnOAuthLogin'>>>()).toBe(true);
    });
});
