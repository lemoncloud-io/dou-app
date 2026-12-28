import { leaveForWeb, webCheckout } from './webCheckout';

describe('webCheckout', () => {
    it('is the web kind of checkout, and opening leaves for the page', () => {
        expect(webCheckout()).toEqual({ kind: 'web', open: leaveForWeb });
    });
});
