import { webCheckout } from '@chatic/host-web-browser';
import { checkoutFromHost } from '@chatic/runtime-hybrid-web';

import { hybridWebCheckout } from './hybridWebCheckout';
import { storeCheckout } from './storeCheckout';

export { hybridWebCheckout } from './hybridWebCheckout';
export { storeCheckout } from './storeCheckout';

export const checkoutAsDeclared = checkoutFromHost({ store: storeCheckout, web: webCheckout });

export const checkoutAsDeclaredInHybrid = checkoutFromHost({ store: storeCheckout, web: () => hybridWebCheckout() });
