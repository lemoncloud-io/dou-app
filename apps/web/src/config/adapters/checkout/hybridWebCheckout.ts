import { webCheckout } from '@chatic/host-web-browser';
import { hybridWebCheckout as hybridWebCheckoutOf, type WebCheckout } from '@chatic/runtime-hybrid-web';

export const isProductionBuild = (env: string | undefined = import.meta.env.VITE_ENV): boolean =>
    env !== 'DEV' && env !== 'LOCAL';

export const hybridWebCheckout = (page: object | undefined = globalThis.window): WebCheckout =>
    hybridWebCheckoutOf({ page, productionBuild: isProductionBuild(), web: webCheckout() });
