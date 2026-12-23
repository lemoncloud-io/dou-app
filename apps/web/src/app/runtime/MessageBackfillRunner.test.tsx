import { act, render } from '@testing-library/react';

import { runtime } from '@chatic/runtime-react';

import { useOnBackgroundStatusChanged } from '../bridge';
import { MessageBackfillRunner } from './MessageBackfillRunner';

jest.mock('@chatic/runtime-react', () => ({ runtime: { data: { useBackfill: jest.fn() } } }));
jest.mock('../bridge', () => ({ useOnBackgroundStatusChanged: jest.fn() }));
jest.mock('./useSyncedRooms', () => ({ useSyncedRooms: () => [{ id: 'c1' }] }));

const useBackfill = runtime.data.useBackfill as jest.Mock;
const isForeground = () => useBackfill.mock.lastCall[0].isForeground;

const tellApp = (inFront: boolean) =>
    act(() => (useOnBackgroundStatusChanged as jest.Mock).mock.lastCall[0]({ data: { isForeground: inFront } }));

const showPage = (state: DocumentVisibilityState) => {
    jest.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
};

describe('MessageBackfillRunner', () => {
    afterEach(() => jest.restoreAllMocks());

    it('hands over the synced rooms while the app is in front', () => {
        const { container } = render(<MessageBackfillRunner />);

        expect(useBackfill).toHaveBeenLastCalledWith({ channels: [{ id: 'c1' }], isForeground: true });
        expect(container.innerHTML).toBe('');
    });

    it('ends on the last state however fast the app or the page goes back and forth', () => {
        render(<MessageBackfillRunner />);

        tellApp(false);
        tellApp(true);
        tellApp(false);
        expect(isForeground()).toBe(false);
        tellApp(true);
        expect(isForeground()).toBe(true);

        showPage('hidden');
        showPage('visible');
        showPage('hidden');
        expect(isForeground()).toBe(false);
    });
});
