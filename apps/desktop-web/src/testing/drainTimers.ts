import { afterAll } from 'vitest';

const realSetTimeout = globalThis.setTimeout;

afterAll(() => new Promise<void>(resolve => void realSetTimeout(resolve, 0)));
