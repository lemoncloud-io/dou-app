import { fireEvent, render, screen } from '@testing-library/react';

import { FontSelectSheet } from './FontSelectSheet';

const mockHaptic = jest.fn();
const setFont = jest.fn();
const onClose = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../hooks/useFontChoice', () => ({ useFontChoice: () => ({ font: 'dou', setFont }) }));
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));

beforeEach(() => jest.clearAllMocks());

describe('FontSelectSheet', () => {
    it('sets the device font with a tick, then closes', () => {
        render(<FontSelectSheet isOpen onClose={onClose} />);
        fireEvent.click(screen.getByText('mypage.font.system'));

        expect(setFont).toHaveBeenCalledWith('system');
        expect(onClose).toHaveBeenCalled();
        expect(mockHaptic.mock.calls).toEqual([['selection']]);
    });
});
