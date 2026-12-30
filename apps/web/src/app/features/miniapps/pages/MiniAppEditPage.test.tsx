import '@testing-library/jest-dom';

import { fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks, ME } from '../testing/v2Mocks';
import { MiniAppEditPage } from './MiniAppEditPage';

import type { DomainMiniApp } from '@chatic/runtime-react';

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
        avatar: {
            AvatarSource: ({ avatar, children }: { avatar?: { src?: string }; children: (src?: string) => unknown }) =>
                children(avatar?.src),
            uploadPublicImage: (...args: unknown[]) => mockV2.upload(...args),
        },
    })
);
jest.mock('../../../hooks', () => ({ useInvitedClouds: () => ({ invitedClouds: mockV2.invited }) }));
jest.mock('../../../hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockV2.owned, hasCloudCatalog: true }),
}));

const mockBake = jest.fn();
jest.mock('../utils/bakeMiniAppImage', () => ({ bakeMiniAppImage: (...args: unknown[]) => mockBake(...args) }));
jest.mock('@chatic/host-web-browser', () => ({
    ...jest.requireActual('@chatic/host-web-browser'),
    decodeImage: async () => ({ image: {}, width: 1600, height: 1200 }),
}));

const FULL = miniApp('lunch', {
    addedBy: ME,
    uploadId: 'up-old',
    coverUploadId: 'cover-old',
    summary: 'Pick lunch',
    description: 'About it',
});
const BARE = miniApp('lunch', { addedBy: ME });
const HELD = { ...FULL, status: 'held' as const };

const refused = (code: string) => Object.assign(new Error('save refused'), { name: 'MiniAppSaveRefused', code });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const nameField = () => screen.getByLabelText('miniApps.register.nameLabel') as HTMLInputElement;
const summaryField = () => screen.getByLabelText('miniApps.details.summaryLabel') as HTMLInputElement;
const makePrivate = () => fireEvent.click(screen.getByRole('radio', { name: 'miniApps.visibility.private' }));

const at = (apps: DomainMiniApp[], id = 'lunch') => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    return renderAt(<MiniAppEditPage />, `/miniapps/edit/${id}`, { route: '/miniapps/edit/:id' });
};
const edit = async (app: DomainMiniApp) => {
    at([app], app.id);
    await waitFor(() => expect(nameField()).toBeTruthy());
};

const pickImage = async (slot: 'thumbnail' | 'cover', size = 10) => {
    const file = new File(['x'], `${slot}.png`, { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: size });
    fireEvent.change(screen.getByTestId(`${slot}-album-input`), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('button', { name: 'miniApps.image.cropDone' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'miniApps.image.cropDone' })).toBeNull());
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
    mockBake.mockImplementation(async (_file: File, _edit: unknown, slot: string) => new File(['y'], `${slot}.jpg`));
    mockV2.repo.updateMiniApp.mockImplementation(async (id: string) => miniApp(id, { addedBy: ME }));
    mockV2.repo.removeMiniApp.mockResolvedValue(undefined);
});

describe('MiniAppEditPage — saving', () => {
    it('fills the form with what is stored, locks the link and sends only what changed', async () => {
        await edit(FULL);
        expect(summaryField().value).toBe('Pick lunch');
        expect(screen.getByLabelText('miniApps.register.urlLabel')).toBeDisabled();
        expect(screen.getByText('miniApps.edit.urlLocked')).toBeTruthy();
        expect(button('miniApps.edit.save')).toBeDisabled();

        fireEvent.change(nameField(), { target: { value: 'Lunch picker' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { name: 'Lunch picker' }));
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.saved' }));
        expect(mockV2.navigate).toHaveBeenCalledWith(-1);
        expect(mockV2.upload).not.toHaveBeenCalled();
    });

    it('uploads and sends only the image that was replaced', async () => {
        await edit(FULL);
        await pickImage('cover');
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { coverUploadId: 'up-1' }));
        expect(mockV2.upload).toHaveBeenCalledTimes(1);
    });

    it('saves one registered before images and descriptions existed without asking for them', async () => {
        await edit(BARE);
        fireEvent.change(nameField(), { target: { value: 'Lunch picker' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { name: 'Lunch picker' }));
    });

    it('lets a description be emptied, but not the name', async () => {
        await edit(FULL);
        fireEvent.change(nameField(), { target: { value: '' } });
        fireEvent.blur(nameField());
        expect(screen.getByText('miniApps.details.missing.name')).toBeTruthy();
        expect(button('miniApps.edit.save')).toBeDisabled();

        fireEvent.change(nameField(), { target: { value: FULL.name } });
        fireEvent.change(summaryField(), { target: { value: '' } });
        fireEvent.click(button('miniApps.edit.save'));
        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { summary: '' }));
    });

    it('asks before turning private, and sends it only on the answer', async () => {
        await edit(FULL);
        makePrivate();
        fireEvent.click(button('miniApps.edit.save'));
        expect(screen.getByText('miniApps.edit.private.title')).toBeTruthy();
        expect(mockV2.repo.updateMiniApp).not.toHaveBeenCalled();

        fireEvent.click(button('miniApps.edit.private.confirm'));
        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { enabled: false }));
    });

    it('locks who can see a held one', async () => {
        await edit(HELD);

        expect(screen.getByRole('radio', { name: 'miniApps.visibility.private' })).toBeDisabled();
        expect(screen.getByText('miniApps.sheet.heldNotice')).toBeTruthy();
    });

    it('shows the server’s refusal and stays', async () => {
        mockV2.repo.updateMiniApp.mockRejectedValue(refused('notAllowed'));
        await edit(FULL);
        fireEvent.change(nameField(), { target: { value: 'Lunch picker' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(screen.getByText('miniApps.error.notAllowed')).toBeTruthy());
        expect(mockV2.navigate).not.toHaveBeenCalled();
    });
});

describe('MiniAppEditPage — leaving', () => {
    it('asks only when something changed', async () => {
        await edit(FULL);
        fireEvent.click(button('common.back'));
        expect(mockV2.navigate).toHaveBeenCalledTimes(1);

        fireEvent.change(nameField(), { target: { value: 'Other' } });
        fireEvent.click(button('common.back'));
        expect(screen.getByText('miniApps.edit.leave.title')).toBeTruthy();
        expect(mockV2.navigate).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['someone else registered it', [miniApp('lunch', { addedBy: 'someone' })]],
        ['it is not in the list', []],
    ])('returns to the tab when %s', async (_why, apps) => {
        at(apps);

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
    });

    it('offers to read again when the list cannot be read', async () => {
        mockV2.repo.listMiniApps.mockRejectedValue(new Error('no'));
        renderAt(<MiniAppEditPage />, '/miniapps/edit/lunch', { route: '/miniapps/edit/:id' });

        await waitFor(() => expect(button('miniApps.state.retry')).toBeTruthy());
    });
});

describe('MiniAppEditPage — deleting', () => {
    it('asks first, naming the mini app, and deletes nothing on cancel', async () => {
        await edit(FULL);
        fireEvent.click(button('miniApps.sheet.remove'));

        expect(screen.getByText('miniApps.edit.remove.title:Lunch')).toBeTruthy();
        fireEvent.click(button('common.cancel'));
        expect(mockV2.repo.removeMiniApp).not.toHaveBeenCalled();
    });

    it('deletes on the answer, says so and goes back', async () => {
        await edit(FULL);
        fireEvent.click(button('miniApps.sheet.remove'));
        fireEvent.click(button('miniApps.edit.remove.confirm'));

        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.removed' }));
        expect(mockV2.repo.removeMiniApp).toHaveBeenCalledWith('lunch');
        expect(mockV2.navigate).toHaveBeenCalledWith(-1);
    });

    it('says who may delete when the server refuses, and stays', async () => {
        mockV2.repo.removeMiniApp.mockRejectedValue(refused('notAllowed'));
        await edit(FULL);
        fireEvent.click(button('miniApps.sheet.remove'));
        fireEvent.click(button('miniApps.edit.remove.confirm'));

        await waitFor(() =>
            expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.error.notAllowed', variant: 'destructive' })
        );
        expect(nameField()).toBeTruthy();
    });
});
