import { render, screen } from '@testing-library/react';

import { StatTile } from './StatTile';

describe('StatTile', () => {
    it('StatTile shows label, value and note', () => {
        render(<StatTile label="So far" value="$1.00" note="estimate" />);
        expect(screen.getByText('So far')).toBeInTheDocument();
        expect(screen.getByText('$1.00')).toBeInTheDocument();
        expect(screen.getByText('estimate')).toBeInTheDocument();
    });
});
