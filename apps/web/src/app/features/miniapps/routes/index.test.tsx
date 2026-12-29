import { screen, waitFor } from '@testing-library/react';

import { renderAt } from '../testing/setup';
import { MiniAppRoutes } from './index';

let mockMiniAppTab = false;
let mockIconGrid = false;

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        settings: {
            useConfigValue: (key: string) =>
                key === 'feature.miniApp.tab'
                    ? mockMiniAppTab
                    : key === 'feature.miniApp.tabV2'
                      ? mockIconGrid
                      : undefined,
        },
    })
);
jest.mock('../pages/MiniAppsPage', () => ({ MiniAppsPage: () => <p>tab</p> }));
jest.mock('../pages/MiniAppManagePage', () => ({ MiniAppManagePage: () => <p>manage</p> }));
jest.mock('../pages/MiniAppGridPage', () => ({ MiniAppGridPage: () => <p>grid</p> }));
jest.mock('../pages/MyMiniAppsPage', () => ({ MyMiniAppsPage: () => <p>mine</p> }));
jest.mock('../pages/MiniAppSearchPage', () => ({ MiniAppSearchPage: () => <p>search</p> }));
jest.mock('../pages/MiniAppRegisterPage', () => ({ MiniAppRegisterPage: () => <p>register</p> }));

const at = (path: string) => renderAt(<MiniAppRoutes />, path, { route: '/miniapps/*' });

describe('MiniAppRoutes', () => {
    beforeEach(() => {
        mockIconGrid = false;
    });

    it.each(['/miniapps', '/miniapps/manage'])('sends %s home while the toggle is off', async path => {
        mockMiniAppTab = false;
        at(path);

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
        expect(screen.queryByText('tab')).toBeNull();
        expect(screen.queryByText('manage')).toBeNull();
    });

    it.each([
        ['/miniapps', 'tab'],
        ['/miniapps/manage', 'manage'],
    ])('opens %s while the toggle is on', (path, screenName) => {
        mockMiniAppTab = true;
        at(path);

        expect(screen.getByText(screenName)).toBeTruthy();
    });

    it.each([
        ['/miniapps', 'grid'],
        ['/miniapps/manage', 'mine'],
        ['/miniapps/register', 'register'],
        ['/miniapps/search', 'search'],
    ])('opens %s as the icon grid screens while that toggle is on too', (path, screenName) => {
        mockMiniAppTab = true;
        mockIconGrid = true;
        at(path);

        expect(screen.getByText(screenName)).toBeTruthy();
    });

    it.each(['register', 'search'])('has no %s address while the icon grid toggle is off', async screenName => {
        mockMiniAppTab = true;
        at(`/miniapps/${screenName}`);

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
        expect(screen.queryByText(screenName)).toBeNull();
    });

    it('sends every address home when the tab is off, whatever the icon grid toggle says', async () => {
        mockMiniAppTab = false;
        mockIconGrid = true;
        at('/miniapps/register');

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
    });

    it('sends an unknown address under the tab back to the tab', async () => {
        mockMiniAppTab = true;
        at('/miniapps/elsewhere');

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
    });
});
