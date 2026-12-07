import '@testing-library/jest-dom';

import { render, screen } from '@testing-library/react';

let merged: unknown = null;

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${o.count}` : k) }),
}));
jest.mock('@chatic/design-system-patterns-mobile', () => ({
    CollapsibleSection: ({ children, footer, count }: Record<string, React.ReactNode>) => (
        <section>
            <span>count {count}</span>
            {children}
            {footer}
        </section>
    ),
}));
jest.mock('./InviteCloudItem', () => ({
    InviteCloudItem: ({ inviteCloud, tag }: { inviteCloud: { name?: string }; tag?: string }) => (
        <div>
            {inviteCloud.name}
            {tag && <span>{tag}</span>}
        </div>
    ),
}));
jest.mock('../../../invite/components/GuestCloudRowActions', () => ({
    GuestCloudRowActions: ({ cloudId }: { cloudId: string }) => <button>save {cloudId}</button>,
}));
jest.mock('../../../invite/hooks/useJoinedCloudRows', () => ({ useJoinedCloudRows: () => merged }));

import { InvitedCloudSection, MergedInvitedCloudSection } from './InvitedCloudSection';

const common = { selectedId: null, isSwitching: false, hasUnread: () => false, onSelectCloud: jest.fn() };

describe('InvitedCloudSection', () => {
    it('H1 H4: lists the device clouds with no tag and no save button when the flag is off', () => {
        render(
            <InvitedCloudSection
                {...common}
                rows={[{ cloud: { id: 'c1', cid: 'c1', name: 'One' }, deviceOnly: false }]}
            />
        );

        expect(screen.getByText('One')).toBeInTheDocument();
        expect(screen.queryByText('guestCloud.kind.deviceOnly')).not.toBeInTheDocument();
        expect(screen.queryByText(/^save/)).not.toBeInTheDocument();
    });

    it('E1 E2: tags a device-only cloud and offers to save it, next to the server ones', () => {
        merged = {
            hiddenSavedCount: 0,
            rows: [
                { cloud: { id: 's1', cid: 's1', name: 'Server' }, deviceOnly: false },
                { cloud: { id: 'c1', cid: 'c1', name: 'Device' }, deviceOnly: true },
            ],
        };
        render(<MergedInvitedCloudSection {...common} deviceClouds={[]} catalogClouds={[]} />);

        expect(screen.getByText('count 2')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.kind.deviceOnly')).toBeInTheDocument();
        expect(screen.getByText('save c1')).toBeInTheDocument();
        expect(screen.queryByText('save s1')).not.toBeInTheDocument();
    });

    it('C2 E7: says how many saved clouds come back after signing in', () => {
        merged = { hiddenSavedCount: 2, rows: [] };
        render(<MergedInvitedCloudSection {...common} deviceClouds={[]} catalogClouds={[]} />);

        expect(screen.getByText('guestCloud.list.hiddenSaved 2')).toBeInTheDocument();
    });
});
