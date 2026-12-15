import { PUSH_ENV } from './engine/record';
import { pushTurnedOff } from './runMain';

describe('pushTurnedOff', () => {
    it('turns push off only for the exact off value', () => {
        expect(pushTurnedOff({ [PUSH_ENV]: 'off' })).toBe(true);
        expect(pushTurnedOff({})).toBe(false);
        expect(pushTurnedOff({ [PUSH_ENV]: 'on' })).toBe(false);
        expect(pushTurnedOff({ [PUSH_ENV]: '' })).toBe(false);
    });
});
