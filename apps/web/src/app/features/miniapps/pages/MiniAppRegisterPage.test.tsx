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

const LINK = 'https://lunch.example/';
const urlField = () => screen.getByLabelText('miniApps.register.urlLabel') as HTMLInputElement;
const nameField = () => screen.getByLabelText('miniApps.register.nameLabel') as HTMLInputElement;
const summaryField = () => screen.getByLabelText('miniApps.details.summaryLabel') as HTMLInputElement;
const descriptionField = () => screen.getByLabelText('miniApps.details.descriptionLabel') as HTMLTextAreaElement;
const refused = (code: string) => Object.assign(new Error('save refused'), { name: 'MiniAppSaveRefused', code });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

const open = () => {
    mockV2.repo.listMiniApps.mockResolvedValue([]);
    return renderAt(<MiniAppRegisterPage />, '/miniapps/register');
};

const typeLink = (value: string) => fireEvent.change(urlField(), { target: { value } });

const reachDetails = (name = 'Lunch') => {
    const view = open();
    typeLink(LINK);
    fireEvent.click(button('miniApps.register.next'));
    fireEvent.change(nameField(), { target: { value: name } });
    return view;
};

const pickImage = async (slot: 'thumbnail' | 'cover', size = 10) => {
    const file = new File(['x'], `${slot}.png`, { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: size });
    fireEvent.change(screen.getByTestId(`${slot}-album-input`), { target: { files: [file] } });
    fireEvent.click(await screen.findByRole('button', { name: 'miniApps.image.cropDone' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'miniApps.image.cropDone' })).toBeNull());
};

const fillDetails = async () => {
    await pickImage('thumbnail');
    await pickImage('cover');
    fireEvent.change(summaryField(), { target: { value: 'Pick lunch together' } });
    fireEvent.change(descriptionField(), { target: { value: 'One line\nand another' } });
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
    mockBake.mockImplementation(async (_file: File, _edit: unknown, slot: string) => new File(['y'], `${slot}.jpg`));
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
    it('uploads both images to the open cloud, then registers every field and says so on the tab', async () => {
        mockV2.upload.mockResolvedValueOnce('up-thumb').mockResolvedValueOnce('up-cover');
        reachDetails('  Lunch picker ');
        await fillDetails();
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() =>
            expect(mockV2.repo.addMiniApp).toHaveBeenCalledWith('c1', {
                name: 'Lunch picker',
                url: LINK,
                uploadId: 'up-thumb',
                coverUploadId: 'up-cover',
                summary: 'Pick lunch together',
                description: 'One line\nand another',
                enabled: true,
            })
        );
        expect(mockV2.upload.mock.calls.map(([file, to]) => [file.name, to])).toEqual([
            ['thumbnail.jpg', { cid: 'c1' }],
            ['cover.jpg', { cid: 'c1' }],
        ]);
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.register.done' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/detail/lunch', { replace: true });
    });

    it('registers a private one when private is chosen', async () => {
        reachDetails();
        await fillDetails();
        expect(screen.getByRole('radio', { name: 'miniApps.visibility.public' })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'miniApps.visibility.private' }));
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() => expect(mockV2.repo.addMiniApp.mock.calls[0][1]).toMatchObject({ enabled: false }));
    });

    it('keeps Register off until every field is filled', async () => {
        reachDetails();
        await pickImage('thumbnail');
        await pickImage('cover');
        fireEvent.change(summaryField(), { target: { value: 'Pick lunch' } });
        expect(button('miniApps.register.submit')).toBeDisabled();

        fireEvent.change(descriptionField(), { target: { value: '   ' } });
        expect(button('miniApps.register.submit')).toBeDisabled();
        fireEvent.change(descriptionField(), { target: { value: 'About it' } });
        expect(button('miniApps.register.submit')).toBeEnabled();
    });

    it('says a field is missing only once it was left empty', () => {
        reachDetails();
        expect(screen.queryByText('miniApps.details.missing.summary')).toBeNull();
        fireEvent.blur(summaryField());

        expect(screen.getByText('miniApps.details.missing.summary')).toBeTruthy();
        expect(screen.queryByText('miniApps.details.missing.description')).toBeNull();
    });

    it.each([
        ['name', nameField, 30],
        ['summary', summaryField, 30],
        ['description', descriptionField, 500],
    ])('keeps a %s that is too long, says so while typing and refuses it', async (_name, field, max) => {
        reachDetails();
        await fillDetails();
        fireEvent.change(field(), { target: { value: '🥕'.repeat(max) } });
        expect(button('miniApps.register.submit')).toBeEnabled();

        const long = 'L'.repeat(max + 1);
        fireEvent.change(field(), { target: { value: long } });
        expect(field().value).toBe(long);
        expect(screen.getByText('miniApps.details.tooLong')).toBeTruthy();
        expect(button('miniApps.register.submit')).toBeDisabled();
    });

    it('registers nothing when an image fails to upload, and lets it be tried again', async () => {
        mockV2.upload.mockResolvedValueOnce('up-thumb').mockRejectedValueOnce(new Error('no'));
        reachDetails();
        await fillDetails();
        fireEvent.click(button('miniApps.register.submit'));

        await waitFor(() => expect(screen.getByText('miniApps.image.uploadFailed')).toBeTruthy());
        expect(mockV2.repo.addMiniApp).not.toHaveBeenCalled();
        expect(button('miniApps.register.submit')).toBeEnabled();
    });

    it('registers nothing when the cloud changed during the upload', async () => {
        let finish: (id: string) => void = () => undefined;
        mockV2.upload.mockReturnValue(new Promise(resolve => (finish = resolve)));
        const view = reachDetails();
        await fillDetails();
        fireEvent.click(button('miniApps.register.submit'));
        await waitFor(() => expect(mockV2.upload).toHaveBeenCalled());

        mockV2.selection = { selectedCloudId: 'c2', selectedSiteId: 'p1' };
        view.rerenderWith(<MiniAppRegisterPage />);
        finish('up-1');

        await waitFor(() => expect(screen.getByText('miniApps.error.failed')).toBeTruthy());
        expect(mockV2.repo.addMiniApp).not.toHaveBeenCalled();
    });

    it('refuses a photo over 10MB under its field', () => {
        reachDetails();
        const file = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(file, 'size', { value: 10 * 1024 * 1024 + 1 });
        fireEvent.change(screen.getByTestId('cover-album-input'), { target: { files: [file] } });

        expect(screen.getByText('miniApps.image.tooLarge')).toBeTruthy();
    });

    it('shows the server’s refusal under its field and stays on the step', async () => {
        mockV2.repo.addMiniApp.mockRejectedValue(refused('tooMany'));
        reachDetails();
        await fillDetails();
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
