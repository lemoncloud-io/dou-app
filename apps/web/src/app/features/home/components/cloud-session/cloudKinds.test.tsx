import '@testing-library/jest-dom';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${o.kind}` : k) }),
}));

import { CloudKindInfo, CloudKindTag } from './CloudKindTag';
import { cloudKindCanMove, CLOUD_KINDS, type CloudKind } from './cloudKinds';

const load = (locale: string): unknown =>
    JSON.parse(readFileSync(join(__dirname, `../../../../../../public/locales/${locale}/translation.json`), 'utf-8'));
const ko = load('ko');
const en = load('en');

const lookup = (bundle: unknown, key: string): unknown =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], bundle);

const KINDS = Object.keys(CLOUD_KINDS) as CloudKind[];

describe('CLOUD_KINDS', () => {
    it('defines the five kinds', () => {
        expect([...KINDS].sort()).toEqual(['cannotMove', 'joined', 'owned', 'qrOpened', 'withoutLogin']);
    });

    it.each(KINDS)('%s has a name and a tooltip in ko and en', kind => {
        for (const bundle of [ko, en]) {
            expect(typeof lookup(bundle, CLOUD_KINDS[kind].labelKey)).toBe('string');
            expect(typeof lookup(bundle, CLOUD_KINDS[kind].infoKey)).toBe('string');
        }
    });

    it('never says guest on screen', () => {
        for (const kind of KINDS) {
            expect(String(lookup(ko, CLOUD_KINDS[kind].infoKey))).not.toMatch(/게스트/);
            expect(String(lookup(en, CLOUD_KINDS[kind].infoKey))).not.toMatch(/guest/i);
        }
    });

    it('offers Move only for a cloud joined without signing in', () => {
        expect(KINDS.filter(cloudKindCanMove)).toEqual(['withoutLogin']);
    });
});

describe('CloudKindTag', () => {
    it('shows the kind name and opens its tooltip from the tag', () => {
        render(<CloudKindTag kind="withoutLogin" />);

        const tag = screen.getByRole('button', { name: 'guestCloud.kind.infoAbout guestCloud.kind.deviceOnly' });
        expect(tag).toHaveTextContent('guestCloud.kind.deviceOnly');
        fireEvent.click(tag);

        expect(screen.getByTestId('cloud-kind-tooltip')).toHaveTextContent('guestCloud.kind.deviceOnlyInfo');
    });

    it('does not pass the press on to the row under it', () => {
        const onRow = jest.fn();
        render(
            <div onClick={onRow}>
                <CloudKindTag kind="qrOpened" />
            </div>
        );

        fireEvent.click(screen.getByTestId('cloud-kind-tag-qrOpened'));

        expect(onRow).not.toHaveBeenCalled();
    });
});

describe('CloudKindInfo', () => {
    it('opens the same tooltip as the tag of that kind', () => {
        render(<CloudKindInfo kind="joined" />);

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.kind.infoAbout guestCloud.kind.joined' }));

        expect(screen.getByTestId('cloud-kind-tooltip')).toHaveTextContent('guestCloud.kind.joinedInfo');
    });
});
