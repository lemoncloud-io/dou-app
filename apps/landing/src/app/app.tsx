import { type JSX } from 'react';

import { ThemeProvider } from '@chatic/design-system-theme';

import { Router } from './routes';

export const App = (): JSX.Element => {
    return (
        <ThemeProvider defaultTheme="light">
            <Router />
        </ThemeProvider>
    );
};

export default App;
