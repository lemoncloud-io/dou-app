import type { StoreProduct, StorePurchase, StorePurchaseError } from '@chatic/ports';

export type IapProductSubscription = StoreProduct;

export type PurchasePayload = {
    id: string;

    offerToken?: string;

    oldPlanId?: string;

    newPlanId?: string;
};

export type FetchProductsPayload = {};

export type FetchCurrentPurchasesPayload = {};

export type OpenSubscriptionManagementPayload = {};

export type OnPurchasePayload = {};

export type OnOpenSubscriptionManagementPayload = {};

export type FinishPurchaseTransactionPayload = {
    purchase: StorePurchase;
};

export type OnFetchProductsPayload = {
    products: IapProductSubscription[];
};

export type OnFetchCurrentPurchasesPayload = {
    purchases: StorePurchase[];
};

export type OnPurchaseSuccessPayload = {
    purchase: StorePurchase;
};

export type OnPurchaseErrorPayload = {
    error: StorePurchaseError;
};

export type OnFinishPurchaseTransactionPayload = {
    purchase: StorePurchase;
};
