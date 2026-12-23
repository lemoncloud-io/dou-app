import type { UrlMetadata } from '@chatic/ports';

export type FetchUrlMetadataPayload = {
    url: string;
};

export type OnFetchUrlMetadataPayload = UrlMetadata;
