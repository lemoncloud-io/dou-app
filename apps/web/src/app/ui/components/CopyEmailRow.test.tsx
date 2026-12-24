import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

const copyText = jest.fn();
const play = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: { links: { copyText: (value: string) => copyText(value) } },
}));
jest.mock('../../bridge/haptics', () => ({ haptics: { play: (kind: string) => play(kind) } }));

import { CopyEmailRow } from './CopyEmailRow';

const copy = async () => {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'workEmail.copy' }));
    });
};

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

describe('CopyEmailRow', () => {
    it('copies the address, says so with a haptic, and goes back after 1.6 seconds', async () => {
        copyText.mockResolvedValue(true);
        render(<CopyEmailRow label="Work email" email="kim@company.com" hint="hint" />);
        expect(screen.getByRole('status')).toBeEmptyDOMElement();

        await copy();
        expect(copyText).toHaveBeenCalledWith('kim@company.com');
        expect(play).toHaveBeenCalledWith('success');
        expect(screen.getByRole('status')).toHaveTextContent('workEmail.copied');

        act(() => jest.advanceTimersByTime(1600));
        expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });

    it.each([
        ['refuses', () => copyText.mockResolvedValue(false)],
        ['throws', () => copyText.mockRejectedValue(new Error('denied'))],
    ])('says nothing when the copy %s', async (_name, arrange) => {
        arrange();
        render(<CopyEmailRow label="Work email" email="kim@company.com" />);

        await copy();
        expect(play).not.toHaveBeenCalled();
        expect(screen.getByRole('status')).toBeEmptyDOMElement();
    });
});
