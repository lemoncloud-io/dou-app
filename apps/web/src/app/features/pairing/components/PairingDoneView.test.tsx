import { fireEvent, render, screen } from '@testing-library/react';

import { PairingDoneView } from './PairingDoneView';

let mockCatalog: Array<{ id: string; name?: string; email?: string }> = [];
let mockCatalogRead = true;
let mockJoined: Array<{ id: string; name?: string }> = [];
let mockPaired: Record<string, string> = {};

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));
jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule({}));
jest.mock('../../../hooks', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockCatalog, hasCloudCatalog: mockCatalogRead }),
    useKnownPairingCloudName: () => (id?: string) =>
        [...mockCatalog, ...mockJoined].find(cloud => cloud.id === id)?.name || mockPaired[id ?? ''] || '',
}));

const rows = () => screen.getByTestId('pairing-done-clouds').querySelectorAll('li');

beforeEach(() => {
    jest.clearAllMocks();
    mockCatalog = [];
    mockCatalogRead = true;
    mockJoined = [];
    mockPaired = {};
});

describe('PairingDoneView', () => {
    it('says whose account came in and lists DoU Home, the created clouds and the joined ones', () => {
        mockCatalog = [
            { id: 'default', name: 'DoU' },
            { id: 'own', name: 'Mine' },
        ];
        mockJoined = [{ id: 'joined', name: 'Lime' }];
        render(
            <PairingDoneView
                target={{ type: 'relay' }}
                targets={[{ type: 'relay' }, { type: 'cloud', cloudId: 'own' }, { type: 'cloud', cloudId: 'joined' }]}
                approverName="Developer"
                onStart={jest.fn()}
            />
        );

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.title:{"name":"Developer"}');
        expect(screen.getByText('pairing.done.body')).not.toBeNull();
        expect(Array.from(rows()).map(row => row.textContent)).toEqual([
            'Dpairing.done.home',
            'MMinepairing.done.owned',
            'LLimepairing.done.joined',
        ]);
    });

    it('lists the created clouds after an older approval of the account alone', () => {
        mockCatalog = [{ id: 'own', name: 'Mine' }];
        render(<PairingDoneView target={{ type: 'relay' }} onStart={jest.fn()} />);

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.titleUnnamed');
        expect(rows()).toHaveLength(2);
    });

    it('names the one cloud a cloud approval opened, without DoU Home', () => {
        mockPaired = { c1: 'Lime' };
        render(<PairingDoneView target={{ type: 'cloud', cloudId: 'c1' }} onStart={jest.fn()} />);

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.cloudTitle:{"cloud":"Lime"}');
        expect(screen.getByText('pairing.done.cloudBody')).not.toBeNull();
        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['LLime']);
    });

    it('counts the clouds of a cloud-only approval and names the first one it entered', () => {
        mockPaired = { c1: 'Lime', c2: 'Pine', c3: 'Hiking' };
        render(
            <PairingDoneView
                target={{ type: 'cloud', cloudId: 'c1' }}
                targets={[
                    { type: 'cloud', cloudId: 'c1' },
                    { type: 'cloud', cloudId: 'c2' },
                    { type: 'cloud', cloudId: 'c3' },
                ]}
                onStart={jest.fn()}
            />
        );

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.cloudsTitle:{"count":3}');
        expect(screen.getByText('pairing.done.cloudsBody:{"cloud":"Lime"}')).not.toBeNull();
        expect(rows()).toHaveLength(3);
    });

    it('says one cloud is linked without its number, and names it in place once the name arrives', () => {
        const view = <PairingDoneView target={{ type: 'cloud', cloudId: '1000004' }} onStart={jest.fn()} />;
        const { rerender } = render(view);

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.cloudTitleUnnamed');
        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['pairing.done.unnamedCloud']);
        expect(screen.getByTestId('pairing-done').textContent).not.toContain('1000004');

        mockPaired = { '1000004': 'Lime' };
        rerender(<PairingDoneView target={{ type: 'cloud', cloudId: '1000004' }} onStart={jest.fn()} />);

        expect(screen.getByTestId('pairing-done-title').textContent).toBe('pairing.done.cloudTitle:{"cloud":"Lime"}');
        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['LLime']);
    });

    it('counts several clouds without their numbers, and keeps counting the ones left unnamed', () => {
        const clouds = ['1000004', '1000005', '1000006'].map(cloudId => ({ type: 'cloud' as const, cloudId }));
        const { rerender } = render(<PairingDoneView target={clouds[0]} targets={clouds} onStart={jest.fn()} />);

        expect(screen.getByText('pairing.done.cloudsBodyUnnamed')).not.toBeNull();
        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['pairing.done.unnamedClouds:{"count":3}']);
        expect(screen.getByTestId('pairing-done').textContent).not.toContain('100000');

        mockPaired = { '1000004': 'Lime' };
        rerender(<PairingDoneView target={clouds[0]} targets={clouds} onStart={jest.fn()} />);

        expect(screen.getByText('pairing.done.cloudsBody:{"cloud":"Lime"}')).not.toBeNull();
        expect(Array.from(rows()).map(row => row.textContent)).toEqual([
            'LLime',
            'pairing.done.moreClouds:{"count":2}',
        ]);
    });

    it('counts the unnamed clouds of an account approval beside DoU Home', () => {
        mockCatalog = [{ id: 'own', name: 'Mine' }];
        render(
            <PairingDoneView
                target={{ type: 'relay' }}
                targets={[{ type: 'relay' }, { type: 'cloud', cloudId: '1000004' }]}
                onStart={jest.fn()}
            />
        );

        expect(Array.from(rows()).map(row => row.textContent)).toEqual([
            'Dpairing.done.home',
            'MMinepairing.done.owned',
            'pairing.done.moreClouds:{"count":1}',
        ]);
    });

    it('names a created cloud without a name by its recovery email, as home does', () => {
        mockCatalog = [{ id: 'own', email: 'mina@example.test' }];
        render(<PairingDoneView target={{ type: 'relay' }} onStart={jest.fn()} />);

        expect(Array.from(rows()).map(row => row.textContent)).toEqual([
            'Dpairing.done.home',
            'Mminapairing.done.owned',
        ]);
    });

    it('labels no cloud as created or joined before the cloud list is read', () => {
        mockCatalogRead = false;
        mockPaired = { own: 'Mine' };
        render(
            <PairingDoneView
                target={{ type: 'relay' }}
                targets={[{ type: 'relay' }, { type: 'cloud', cloudId: 'own' }]}
                onStart={jest.fn()}
            />
        );

        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['Dpairing.done.home', 'MMine']);
    });

    it('explains in a tip that it signs out with the phone, and starts', () => {
        const onStart = jest.fn();
        render(<PairingDoneView target={{ type: 'relay' }} onStart={onStart} />);

        fireEvent.click(screen.getByRole('button', { name: 'pairing.done.linkedWhy' }));
        expect(screen.getByRole('tooltip').textContent).toBe('pairing.done.linkedTip');

        fireEvent.click(screen.getByTestId('pairing-done-start'));
        expect(onStart).toHaveBeenCalled();
    });
});
