import { describe, expect, it } from 'vitest';

import { savedOpenTarget } from './savedOpenTarget';

const cloud = { cloudId: 'cloud-1', placeIds: ['place-a', 'place-b'] };
const relay = { cloudId: 'default', placeIds: ['P1'] };

describe('savedOpenTarget', () => {
    it('switches to the cloud a message was saved in, with its place', () => {
        expect(savedOpenTarget({ cloudId: 'cloud-2', placeId: 'place-x' }, cloud)).toEqual({
            kind: 'switch-cloud',
            cloudId: 'cloud-2',
            placeId: 'place-x',
        });
    });

    it('switches to the home cloud without a place, whatever site home had when it was saved', () => {
        expect(savedOpenTarget({ cloudId: 'default', placeId: 'P1' }, cloud)).toEqual({
            kind: 'switch-cloud',
            cloudId: 'default',
            placeId: '',
        });
    });

    it('opens a home message in place while on home, naming no place', () => {
        expect(savedOpenTarget({ cloudId: 'default', placeId: 'P9' }, relay)).toEqual({ kind: 'here', placeId: '' });
        expect(savedOpenTarget({ cloudId: 'default' }, relay)).toEqual({ kind: 'here', placeId: '' });
    });

    it('opens a message of this cloud in its place', () => {
        expect(savedOpenTarget({ cloudId: 'cloud-1', placeId: 'place-b' }, cloud)).toEqual({
            kind: 'here',
            placeId: 'place-b',
        });
    });

    it('refuses an item saved before clouds were recorded whose place is not in this cloud', () => {
        expect(savedOpenTarget({ placeId: 'place-of-another-cloud' }, cloud)).toEqual({ kind: 'unavailable' });
        expect(savedOpenTarget({ placeId: 'place-of-another-cloud' }, relay)).toEqual({ kind: 'unavailable' });
    });

    it('refuses a place of this cloud that is no longer listed', () => {
        expect(savedOpenTarget({ cloudId: 'cloud-1', placeId: 'place-gone' }, cloud)).toEqual({ kind: 'unavailable' });
    });

    it('opens an old item whose place is in this cloud', () => {
        expect(savedOpenTarget({ placeId: 'place-a' }, cloud)).toEqual({ kind: 'here', placeId: 'place-a' });
    });

    it('does not refuse while the places are still loading', () => {
        expect(savedOpenTarget({ placeId: 'place-x' }, { cloudId: 'cloud-1', placeIds: null })).toEqual({
            kind: 'here',
            placeId: 'place-x',
        });
    });

    it('refuses a place on a cloud that has loaded with no places', () => {
        expect(savedOpenTarget({ placeId: 'place-x' }, { cloudId: 'cloud-1', placeIds: [] })).toEqual({
            kind: 'unavailable',
        });
    });
});
