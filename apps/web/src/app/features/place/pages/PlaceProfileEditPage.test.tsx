import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import type { DomainProfile } from '@chatic/runtime-react';

import type { PlaceProfileFormProps } from '../../../ui/components/PlaceProfileForm';

const navigate = jest.fn();
const setMyPlaceProfile = jest.fn();
let mockProfile: Partial<DomainProfile> | null = null;
let mockAbsent: boolean | undefined = false;
const saveWorkEmail = jest.fn();
let mockWorkEmail = { status: 'ready', email: '', save: saveWorkEmail, retry: jest.fn() };
let mockCloudId = 'c1';
let mockForm: PlaceProfileFormProps | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('react-router-dom', () => ({ useLocation: () => ({ state: null }) }));
jest.mock('@chatic/runtime-react', () => ({
    recordAvatar: (record: { thumbnail?: string } | null) => ({ src: record?.thumbnail }),
    runtime: {
        data: { useMyWorkEmail: () => mockWorkEmail, isValidWorkEmail: (v: string) => v === '' || v.includes('@') },
        session: {
            useSessionSelection: () => ({ selectedCloudId: mockCloudId }),
            useSessionIdentity: () => ({ userId: 'me' }),
        },
    },
}));
jest.mock('../components/WorkEmailField', () => ({
    WorkEmailField: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
        <input aria-label="work-email" value={value} onChange={event => onChange(event.target.value)} />
    ),
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../hooks', () => ({
    useMyProfile: () => ({ profile: mockProfile }),
    usePlaceProfileAbsent: () => ({ absent: mockAbsent, markPresent: jest.fn() }),
    useSetMyPlaceProfile: () => setMyPlaceProfile,
}));
jest.mock('../../../ui', () => ({
    PageHeader: ({ title }: { title: string }) => <div>header:{title}</div>,
    InlineAction: ({ label, onClick }: { label: string; onClick: () => void }) => (
        <button onClick={onClick}>{label}</button>
    ),
}));
jest.mock('../../../ui/components/PlaceProfileForm', () => ({
    PlaceProfileForm: (props: PlaceProfileFormProps) => {
        mockForm = props;
        return (
            <div>
                <span>form</span>
                <span>seeded-nick:{props.initialNick}</span>
                <span>seeded-thumb:{(props.initialAvatar as { src?: string } | undefined)?.src}</span>
                {props.extra?.field(false)}
            </div>
        );
    },
}));

import { PlaceProfileEditPage } from './PlaceProfileEditPage';

beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = null;
    mockAbsent = false;
    mockCloudId = 'c1';
    mockWorkEmail = { status: 'ready', email: '', save: saveWorkEmail, retry: jest.fn() };
    saveWorkEmail.mockResolvedValue('');
    setMyPlaceProfile.mockResolvedValue(undefined);
});

const headerOnly = () => {
    expect(screen.getByText('header:workEmail.editTitle')).toBeInTheDocument();
    expect(screen.queryByText('form')).not.toBeInTheDocument();
};

describe('PlaceProfileEditPage — 렌더 게이트', () => {
    it('판정이 아직 안 났으면 헤더만 보여준다', () => {
        mockAbsent = undefined;
        render(<PlaceProfileEditPage />);

        headerOnly();
    });

    it('프로필이 있다고 판정됐지만 아직 도착하지 않았으면 폼을 올리지 않는다', () => {
        mockAbsent = false;
        mockProfile = null;
        render(<PlaceProfileEditPage />);

        headerOnly();
    });

    it('프로필이 도착하면 그 값으로 seed한다', () => {
        mockAbsent = false;
        mockProfile = { nick: '기존이름', thumbnail: 'data:image/png;base64,AAA' };
        render(<PlaceProfileEditPage />);

        expect(screen.getByText('seeded-nick:기존이름')).toBeInTheDocument();
        expect(screen.getByText('seeded-thumb:data:image/png;base64,AAA')).toBeInTheDocument();
    });

    it('프로필이 없다고 확정되면 행이 없어도 빈 폼을 올린다', () => {
        mockAbsent = true;
        mockProfile = null;
        render(<PlaceProfileEditPage />);

        expect(screen.getByText('form')).toBeInTheDocument();
        expect(screen.getByText('seeded-nick:')).toBeInTheDocument();
    });
});

describe('PlaceProfileEditPage — the work email in the form', () => {
    const typeEmail = (value: string) => fireEvent.change(screen.getByLabelText('work-email'), { target: { value } });

    beforeEach(() => {
        mockAbsent = true;
    });

    it('saves the profile through the shared active-place write', async () => {
        render(<PlaceProfileEditPage />);
        await mockForm?.onSubmit({ nick: 'Raine' });
        expect(setMyPlaceProfile).toHaveBeenCalledWith({ nick: 'Raine' });
    });

    it('is dirty once the address differs from the stored one, and saves what was typed', async () => {
        render(<PlaceProfileEditPage />);
        expect(mockForm?.extra?.dirty).toBe(false);
        typeEmail('kim@company.com');
        expect(mockForm?.extra).toMatchObject({ dirty: true, valid: true });

        await mockForm?.extra?.save();
        expect(saveWorkEmail).toHaveBeenCalledWith('kim@company.com');
    });

    it('is clean again once the address is stored, so a retry sends the profile alone', () => {
        const { rerender } = render(<PlaceProfileEditPage />);
        typeEmail(' kim@company.com ');
        mockWorkEmail = { ...mockWorkEmail, email: 'kim@company.com' };
        rerender(<PlaceProfileEditPage />);
        expect(mockForm?.extra?.dirty).toBe(false);
    });

    it('drops the typed address when the cloud changes under the page', () => {
        const { rerender } = render(<PlaceProfileEditPage />);
        typeEmail('kim@company.com');
        mockCloudId = 'c2';
        rerender(<PlaceProfileEditPage />);
        expect(mockForm?.extra?.dirty).toBe(false);
        expect(screen.getByLabelText('work-email')).toHaveValue('');
    });

    it('refuses a malformed address and lets an emptied one through as a delete', () => {
        mockWorkEmail = { ...mockWorkEmail, email: 'kim@company.com' };
        render(<PlaceProfileEditPage />);
        typeEmail('kim');
        expect(mockForm?.extra).toMatchObject({ dirty: true, valid: false });
        typeEmail('');
        expect(mockForm?.extra).toMatchObject({ dirty: true, valid: true });
    });

    it('says the email is what failed', async () => {
        saveWorkEmail.mockRejectedValue(new Error('x'));
        render(<PlaceProfileEditPage />);
        await expect(mockForm?.extra?.save()).rejects.toMatchObject({ userMessage: 'workEmail.saveError' });
    });

    it.each(['unavailable', 'loading'])('has no email field while the email is %s', status => {
        mockWorkEmail = { ...mockWorkEmail, status };
        render(<PlaceProfileEditPage />);
        expect(mockForm?.extra).toBeUndefined();
    });

    it('says the email could not be read, offers a retry, and leaves the profile editable', () => {
        mockWorkEmail = { ...mockWorkEmail, status: 'error' };
        render(<PlaceProfileEditPage />);

        expect(screen.queryByLabelText('work-email')).not.toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('workEmail.loadError');
        expect(mockForm?.extra).toMatchObject({ dirty: false, valid: true });
        fireEvent.click(screen.getByRole('button', { name: 'workEmail.retry' }));
        expect(mockWorkEmail.retry).toHaveBeenCalledTimes(1);
    });
});
