import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import type { CloudGrantView } from '../lib/cloudGrants';
import type { MyCloudGrants } from '../hooks/useCloudGrants';
import { MyKeysPage } from './MyKeysPage';

let mine: { data?: MyCloudGrants; isLoading: boolean; isError: boolean; refetch: jest.Mock };

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../hooks/useCloudGrants', () => ({ useMyCloudGrants: () => mine }));

const key = (id: string, status: CloudGrantView['status']): CloudGrantView =>
    ({ id, name: id, status, userId: 'U1', cloudId: 'CL1', expiresAt: Date.now() + 3600 * 1000 }) as CloudGrantView;

beforeEach(() => {
    mine = {
        data: { groups: [{ cloud: { id: 'CL1', name: 'Lemon' }, grants: [key('k1', 'active')] }], partial: false },
        isLoading: false,
        isError: false,
        refetch: jest.fn(),
    };
});

describe('MyKeysPage', () => {
    it('lists my keys under each cloud with the Claude Code hint', () => {
        render(<MyKeysPage />);

        expect(screen.getByText('Lemon')).toBeInTheDocument();
        expect(screen.getByText('k1')).toBeInTheDocument();
        expect(screen.getByText('mypage.myKeys.howTo')).toBeInTheDocument();
        expect(screen.queryByText('mypage.myKeys.partial')).not.toBeInTheDocument();
    });

    it('says some clouds could not be read', () => {
        mine.data = { ...(mine.data as MyCloudGrants), partial: true };

        render(<MyKeysPage />);

        expect(screen.getByText('mypage.myKeys.partial')).toBeInTheDocument();
    });

    it('says there are no keys', () => {
        mine.data = { groups: [], partial: false };

        render(<MyKeysPage />);

        expect(screen.getByText('mypage.myKeys.empty')).toBeInTheDocument();
    });

    it('offers a retry when the list fails', () => {
        mine = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };

        render(<MyKeysPage />);
        fireEvent.click(screen.getByText('mypage.cloudManage.retry'));

        expect(mine.refetch).toHaveBeenCalled();
    });
});
