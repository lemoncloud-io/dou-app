import { webClient } from '@chatic/bridge-client';
import { mobileShellStoreCheckout } from '@chatic/host-web-mobile-shell';

export const storeCheckout = mobileShellStoreCheckout(webClient);
