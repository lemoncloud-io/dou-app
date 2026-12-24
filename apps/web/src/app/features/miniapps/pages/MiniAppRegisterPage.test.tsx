import '@testing-library/jest-dom';

import { fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks } from '../testing/v2Mocks';
import { MiniAppRegisterPage } from './MiniAppRegisterPage';

import { MiniAppMetaUnreachable } from '@chatic/mini-app-host';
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
jest.mock('../utils/miniAppMeta', () => ({
    ...jest.requireActual('../utils/miniAppMeta'),
    readMiniAppMeta: (...args: unknown[]) => mockV2.readMeta(...args),
    readMiniAppIcon: (...args: unknown[]) => mockV2.readIcon(...args),
}));

const LINK = 'https://lunch.example/';
const urlField = () => screen.getByLabelText('miniApps.register.urlLabel') as HTMLInputElement;
const nameField = () => screen.getByLabelText('miniApps.register.nameLabel') as HTMLInputElement;
const refused = (code: string) => Object.assign(new Error('save refused'), { name: 'MiniAppSaveRefused', code });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const step = () => screen.getByText('miniApps.register.step').textContent;

const open = () => {
    mockV2.repo.listMiniApps.mockResolvedValue([]);
    return renderAt(<MiniAppRegisterPage />, '/miniapps/register');
};

const typeLink = (value: string) => fireEvent.change(urlField(), { target: { value } });

const reachDetails = async (meta: object | null = { name: 'Lunch', description: 'Pick a place', permissions: [] }) => {
    mockV2.readMeta.mockResolvedValue(meta);
    open();
    typeLink(LINK);
    fireEvent.click(button('miniApps.register.next'));
    await waitFor(() => expect(nameField()).toBeTruthy());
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
    ])('refuses %s under the field without reading it, until the link changes', (link, message) => {
        open();
        typeLink(link);
        fireEvent.click(button('miniApps.register.next'));

        expect(screen.getByText(message)).toBeTruthy();
        expect(button('miniApps.register.next')).toBeDisabled();
        expect(mockV2.readMeta).not.toHaveBeenCalled();

        typeLink(LINK);
        expect(screen.queryByText(message)).toBeNull();
        expect(button('miniApps.register.next')).toBeEnabled();
    });

    it('says it is reading and holds Next while the link is read', async () => {
        let finish: (meta: object | null) => void = () => undefined;
        mockV2.readMeta.mockReturnValue(new Promise(resolve => (finish = resolve)));
        open();
        typeLink(LINK);
        fireEvent.click(button('miniApps.register.next'));

        expect(screen.getByText('miniApps.register.reading')).toBeTruthy();
        expect(button('miniApps.register.next')).toBeDisabled();

        finish({ name: 'Lunch', permissions: [] });
        await waitFor(() => expect(nameField().value).toBe('Lunch'));
        expect(mockV2.readMeta).toHaveBeenCalledWith(LINK);
    });

    it.each([
        ['the page declares nothing', () => mockV2.readMeta.mockResolvedValue(null)],
        ['the page cannot be reached', () => mockV2.readMeta.mockRejectedValue(new MiniAppMetaUnreachable('x'))],
    ])('offers entering by hand when %s, and opens empty details', async (_case, arrange) => {
        arrange();
        open();
        typeLink(LINK);
        fireEvent.click(button('miniApps.register.next'));

        await waitFor(() => expect(screen.getByText('miniApps.register.readFailed')).toBeTruthy());
        fireEvent.click(button('miniApps.register.manual'));

        expect(step()).toBe('miniApps.register.step');
        expect(nameField().value).toBe('');
        expect(urlField().value).toBe(LINK);
        expect(screen.queryByTestId('mini-app-preview')).toBeNull();
    });

    it('drops a read that finishes after the link was changed', async () => {
        let finish: (meta: object | null) => void = () => undefined;
        mockV2.readMeta.mockReturnValue(new Promise(resolve => (finish = resolve)));
        open();
        typeLink(LINK);
        fireEvent.click(button('miniApps.register.next'));
        typeLink('https://other.example/');

        finish({ name: 'Lunch', permissions: [] });
        await Promise.resolve();

        expect(screen.queryByLabelText('miniApps.register.nameLabel')).toBeNull();
        expect(button('miniApps.register.next')).toBeEnabled();
    });
});

describe('MiniAppRegisterPage — the details step', () => {
    it('fills the name from the link and shows its icon and description as a preview', async () => {
        await reachDetails({ name: 'Lunch', description: 'Pick a place', icon: '/icon.png', permissions: [] });

        expect(nameField().value).toBe('Lunch');
        expect(urlField().readOnly).toBe(true);
        expect(screen.getByText('Pick a place')).toBeTruthy();
        expect(screen.getByTestId('mini-app-preview').querySelector('img')).toBeTruthy();
        expect(mockV2.readIcon).toHaveBeenCalledWith('/icon.png', LINK);
    });

    it('registers the name and the link only, then goes back to the tab and says so', async () => {
        await reachDetails();
        fireEvent.change(nameField(), { target: { value: '  Lunch picker ' } });
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() =>
            expect(mockV2.repo.addMiniApp).toHaveBeenCalledWith('c1', { name: 'Lunch picker', url: LINK })
        );
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.register.done' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps', { replace: true });
    });

    it('keeps a name that is too long as read, and refuses it instead of cutting it', async () => {
        const long = 'L'.repeat(31);
        await reachDetails({ name: long, permissions: [] });

        expect(nameField().value).toBe(long);
        fireEvent.click(button('miniApps.register.submit'));

        expect(screen.getByText('miniApps.error.nameTooLong')).toBeTruthy();
        expect(mockV2.repo.addMiniApp).not.toHaveBeenCalled();
    });

    it('shows the server’s refusal under its field and stays on the step', async () => {
        mockV2.repo.addMiniApp.mockRejectedValue(refused('tooMany'));
        await reachDetails();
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

    it('goes from the details back to the link, keeping it', async () => {
        await reachDetails();
        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));

        expect(urlField().readOnly).toBe(false);
        expect(urlField().value).toBe(LINK);
        expect(mockV2.navigate).not.toHaveBeenCalled();
    });

    it('has nothing to register on the home cloud and returns to the tab', async () => {
        mockV2.selection = { selectedCloudId: null, selectedSiteId: 'p1' };
        open();

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
    });
});
