import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';

import { useShareSheetRequest } from '../../../stores/useShareSheetRequest';
import { ShareSheetHost } from './ShareSheetHost';

jest.mock('../pages/SharePage', () => ({ SharePage: () => <div>share sheet</div> }));

beforeEach(() => {
    jest.useFakeTimers();
    useShareSheetRequest.setState({ search: '?id=a' });
});

afterEach(() => jest.useRealTimers());

describe('ShareSheetHost', () => {
    it('keeps the share open through a development remount', () => {
        const { getByText } = render(
            <StrictMode>
                <ShareSheetHost />
            </StrictMode>
        );
        act(() => jest.runOnlyPendingTimers());

        expect(useShareSheetRequest.getState().search).toBe('?id=a');
        expect(getByText('share sheet')).toBeTruthy();
    });

    it('forgets the share when the signed-in shell goes away', () => {
        const { unmount } = render(<ShareSheetHost />);

        unmount();
        act(() => jest.runOnlyPendingTimers());

        expect(useShareSheetRequest.getState().search).toBeNull();
    });
});
