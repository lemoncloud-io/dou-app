import '@testing-library/jest-dom';

import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { WorkEmailField } from './WorkEmailField';

const Harness = ({ initial = '' }: { initial?: string }) => {
    const [value, setValue] = useState(initial);
    return <WorkEmailField value={value} valid={value === '' || value.includes('@')} onChange={setValue} />;
};

const input = () => screen.getByLabelText('workEmail.fieldLabel');

describe('WorkEmailField', () => {
    it('says nothing about the format while typing, and only after leaving the field', () => {
        render(<Harness />);
        fireEvent.change(input(), { target: { value: 'kim' } });
        expect(screen.getByText('workEmail.fieldHint')).toBeInTheDocument();

        fireEvent.blur(input());
        expect(input()).toHaveAccessibleDescription('workEmail.invalid');
        expect(screen.getByRole('status')).toHaveTextContent('workEmail.invalid');
        expect(screen.queryByText('workEmail.fieldHint')).not.toBeInTheDocument();

        fireEvent.change(input(), { target: { value: 'kim@' } });
        expect(screen.getByText('workEmail.fieldHint')).toBeInTheDocument();
    });

    it('brings the field into view when the format error appears', () => {
        const scrollIntoView = jest.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        render(<Harness initial="kim" />);
        expect(scrollIntoView).not.toHaveBeenCalled();
        fireEvent.blur(input());
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('clears the address and keeps the focus in the field', () => {
        render(<Harness initial="kim@company.com" />);
        fireEvent.click(screen.getByRole('button', { name: 'workEmail.clear' }));

        expect(input()).toHaveValue('');
        expect(input()).toHaveFocus();
        expect(screen.queryByRole('button', { name: 'workEmail.clear' })).not.toBeInTheDocument();
    });
});
