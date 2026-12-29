import '@testing-library/jest-dom';

import { fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks } from '../testing/v2Mocks';
import { MiniAppRegisterPage } from './MiniAppRegisterPage';

const mockV2 = makeV2Mocks(() => jest.fn());

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key),
    }),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockV2.toast }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockV2.navigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionSelection: () => mockV2.selection,
            useUidInCloud: (cloudId: string) => (cloudId ? `uid-${cloudId}` : null),
        },
        data: { useRuntimeRepositories: () => ({ cloud: mockV2.repo }) },
    })
);
jest.mock('../../../hooks', () => ({ useInvitedClouds: () => ({ invitedClouds: mockV2.invited }) }));
jest.mock('../../../hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockV2.owned, hasCloudCatalog: true }),
}));

const LINK = 'https://lunch.example/';
const urlField = () => screen.getByLabelText('miniApps.register.urlLabel') as HTMLInputElement;
const nameField = () => screen.getByLabelText('miniApps.register.nameLabel') as HTMLInputElement;
const refused = (code: string) => Object.assign(new Error('save refused'), { name: 'MiniAppSaveRefused', code });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

const open = () => {
    mockV2.repo.listMiniApps.mockResolvedValue([]);
    return renderAt(<MiniAppRegisterPage />, '/miniapps/register');
};

const typeLink = (value: string) => fireEvent.change(urlField(), { target: { value } });

const reachDetails = (name = 'Lunch') => {
    open();
    typeLink(LINK);
    fireEvent.click(button('miniApps.register.next'));
    fireEvent.change(nameField(), { target: { value: name } });
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockV2.repo.addMiniApp.mockResolvedValue(miniApp('lunch'));
});

describe('MiniAppRegisterPage — the link step', () => {
    it('keeps Next off until a link is typed', () => {
        open();

        expect(button('miniApps.register.next')).toBeDisabled();
        typeLink(LINK);
        expect(button('miniApps.register.next')).toBeEnabled();
    });

    it.each([
        ['http://lunch.example/', 'miniApps.register.urlInvalid'],
        ['https://apps.chatic.io/', 'miniApps.error.hubUrl'],
    ])('refuses %s under the field until the link changes', (link, message) => {
        open();
        typeLink(link);
        fireEvent.click(button('miniApps.register.next'));

        expect(screen.getByText(message)).toBeTruthy();
        expect(button('miniApps.register.next')).toBeDisabled();
        expect(screen.queryByLabelText('miniApps.register.nameLabel')).toBeNull();

        typeLink(LINK);
        expect(screen.queryByText(message)).toBeNull();
        expect(button('miniApps.register.next')).toBeEnabled();
    });

    it('goes straight to an empty name and asks the site for nothing', () => {
        const fetched = jest.fn();
        const original = globalThis.fetch;
        globalThis.fetch = fetched as unknown as typeof fetch;
        open();
        typeLink(LINK);
        fireEvent.click(button('miniApps.register.next'));

        expect(nameField().value).toBe('');
        expect(urlField().value).toBe(LINK);
        expect(urlField().readOnly).toBe(true);
        expect(button('miniApps.register.submit')).toBeDisabled();
        expect(fetched).not.toHaveBeenCalled();
        globalThis.fetch = original;
    });
});

describe('MiniAppRegisterPage — the details step', () => {
    it('registers the name and the link only, then goes back to the tab and says so', async () => {
        reachDetails();
        fireEvent.change(nameField(), { target: { value: '  Lunch picker ' } });
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() =>
            expect(mockV2.repo.addMiniApp).toHaveBeenCalledWith('c1', { name: 'Lunch picker', url: LINK })
        );
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.register.done' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps', { replace: true });
    });

    it('keeps a name that is too long, and refuses it instead of cutting it', async () => {
        const long = 'L'.repeat(31);
        reachDetails(long);

        expect(nameField().value).toBe(long);
        fireEvent.click(button('miniApps.register.submit'));

        expect(screen.getByText('miniApps.error.nameTooLong')).toBeTruthy();
        expect(mockV2.repo.addMiniApp).not.toHaveBeenCalled();
    });

    it('shows the server’s refusal under its field and stays on the step', async () => {
        mockV2.repo.addMiniApp.mockRejectedValue(refused('tooMany'));
        reachDetails();
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() => expect(screen.getByText('miniApps.error.tooMany')).toBeTruthy());
        expect(mockV2.navigate).not.toHaveBeenCalled();
        expect(button('miniApps.register.submit')).toBeEnabled();
    });
});

describe('MiniAppRegisterPage — leaving', () => {
    it('leaves at once when nothing was typed', () => {
        open();
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));

        expect(mockV2.navigate).toHaveBeenCalledWith(-1);
    });

    it('asks before leaving with a typed link, and leaves only on the answer', () => {
        open();
        typeLink(LINK);
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));

        expect(screen.getByText('miniApps.register.leave.title')).toBeTruthy();
        expect(mockV2.navigate).not.toHaveBeenCalled();

        fireEvent.click(button('miniApps.register.leave.leave'));
        expect(mockV2.navigate).toHaveBeenCalledWith(-1);
    });

    it('goes from the details back to the link, keeping it and the name', () => {
        reachDetails();
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));

        expect(urlField().readOnly).toBe(false);
        expect(urlField().value).toBe(LINK);
        fireEvent.click(button('miniApps.register.next'));
        expect(nameField().value).toBe('Lunch');
        expect(mockV2.navigate).not.toHaveBeenCalled();
    });

    it('has nothing to register on the home cloud and returns to the tab', async () => {
        mockV2.selection = { selectedCloudId: null, selectedSiteId: 'p1' };
        open();

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
    });
});
