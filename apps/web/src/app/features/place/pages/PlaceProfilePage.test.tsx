import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import type { DomainProfile } from '@chatic/runtime-react';

const navigate = jest.fn();
const setMyPlaceProfile = jest.fn();
let mockProfile: Partial<DomainProfile> | null = null;
let mockAbsent: boolean | undefined = false;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../hooks', () => ({
    useMyProfile: () => ({ profile: mockProfile }),
    usePlaceProfileAbsent: () => ({ absent: mockAbsent, markPresent: jest.fn() }),
    useSetMyPlaceProfile: () => setMyPlaceProfile,
}));
jest.mock('../../../ui', () => ({ PageHeader: ({ title }: { title: string }) => <div>header:{title}</div> }));
jest.mock('../../../ui/components/PlaceProfileForm', () => ({
    PlaceProfileForm: ({
        initialNick,
        initialAvatar,
        onSubmit,
    }: {
        initialNick: string;
        initialAvatar?: { src?: string };
        onSubmit: (value: { nick: string }) => Promise<void>;
    }) => (
        <div>
            <span>form</span>
            <button type="button" onClick={() => void onSubmit({ nick: 'Raine' })}>
                submit
            </button>
            <span>seeded-nick:{initialNick}</span>
            <span>seeded-thumb:{initialAvatar?.src}</span>
        </div>
    ),
}));

import { PlaceProfilePage } from './PlaceProfilePage';

beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = null;
    mockAbsent = false;
});

const headerOnly = () => {
    expect(screen.getByText('header:placeProfileEdit.header')).toBeInTheDocument();
    expect(screen.queryByText('form')).not.toBeInTheDocument();
};

describe('PlaceProfilePage — 렌더 게이트', () => {
    it('판정이 아직 안 났으면 헤더만 보여준다', () => {
        mockAbsent = undefined;
        render(<PlaceProfilePage />);

        headerOnly();
    });

    it('프로필이 있다고 판정됐지만 아직 도착하지 않았으면 폼을 올리지 않는다', () => {
        mockAbsent = false;
        mockProfile = null;
        render(<PlaceProfilePage />);

        headerOnly();
    });

    it('프로필이 도착하면 그 값으로 seed한다', () => {
        mockAbsent = false;
        mockProfile = { nick: '기존이름', thumbnail: 'data:image/png;base64,AAA' };
        render(<PlaceProfilePage />);

        expect(screen.getByText('seeded-nick:기존이름')).toBeInTheDocument();
        expect(screen.getByText('seeded-thumb:data:image/png;base64,AAA')).toBeInTheDocument();
    });

    it('프로필이 없다고 확정되면 행이 없어도 빈 폼을 올린다', () => {
        mockAbsent = true;
        mockProfile = null;
        render(<PlaceProfilePage />);

        expect(screen.getByText('form')).toBeInTheDocument();
        expect(screen.getByText('seeded-nick:')).toBeInTheDocument();
    });
});

describe('PlaceProfilePage — save', () => {
    it('saves through the shared active-place profile write, not a write of its own', () => {
        mockAbsent = true;
        render(<PlaceProfilePage />);

        fireEvent.click(screen.getByRole('button', { name: 'submit' }));

        expect(setMyPlaceProfile).toHaveBeenCalledWith({ nick: 'Raine' });
    });
});
