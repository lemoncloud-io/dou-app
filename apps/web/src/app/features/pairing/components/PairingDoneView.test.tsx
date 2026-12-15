import { fireEvent, render, screen } from '@testing-library/react';

import { PairingDoneView } from './PairingDoneView';

let mockCatalog: Array<{ id: string; name?: string }> = [];
let mockCatalogRead = true;
let mockJoined: Array<{ id: string; name?: string }> = [];

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }),
}));
jest.mock('@chatic/runtime-react', () => require('@chatic/runtime-react/testing').fakeRuntimeModule({}));
jest.mock('../../../hooks', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockCatalog, hasCloudCatalog: mockCatalogRead }),
    usePairingCloudName: () => (id?: string) =>
        [...mockCatalog, ...mockJoined].find(cloud => cloud.id === id)?.name || (id ? `cached-${id}` : ''),
}));

const rows = () => screen.getByTestId('pairing-done-clouds').querySelectorAll('li');

beforeEach(() => {
    jest.clearAllMocks();
    mockCatalog = [];
    mockCatalogRead = true;
    mockJoined = [];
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
        render(<PairingDoneView target={{ type: 'cloud', cloudId: 'c1' }} onStart={jest.fn()} />);

        expect(screen.getByTestId('pairing-done-title').textContent).toBe(
            'pairing.done.cloudTitle:{"cloud":"cached-c1"}'
        );
        expect(screen.getByText('pairing.done.cloudBody')).not.toBeNull();
        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['Ccached-c1']);
    });

    it('counts the clouds of a cloud-only approval and names the first one it entered', () => {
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
        expect(screen.getByText('pairing.done.cloudsBody:{"cloud":"cached-c1"}')).not.toBeNull();
        expect(rows()).toHaveLength(3);
    });

    it('labels no cloud as created or joined before the cloud list is read', () => {
        mockCatalogRead = false;
        render(
            <PairingDoneView
                target={{ type: 'relay' }}
                targets={[{ type: 'relay' }, { type: 'cloud', cloudId: 'own' }]}
                onStart={jest.fn()}
            />
        );

        expect(Array.from(rows()).map(row => row.textContent)).toEqual(['Dpairing.done.home', 'Ccached-own']);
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
