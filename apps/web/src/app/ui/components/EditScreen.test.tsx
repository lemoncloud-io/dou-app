import '@testing-library/jest-dom';

import { act, fireEvent, render as renderBare, screen, waitFor } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { RouterProvider, createBrowserRouter, createMemoryRouter } from 'react-router-dom';

import { routeStackTracker, useStackNavigate } from '../../navigation';
import { EditScreen, type EditScreenProps } from './EditScreen';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const globalRef = globalThis as { Request?: unknown };
const hadRequest = !!globalRef.Request;

beforeAll(() => {
    if (!hadRequest) globalRef.Request = class {};
});

afterAll(() => {
    if (!hadRequest) delete globalRef.Request;
});

const props = (over: Partial<EditScreenProps> = {}): EditScreenProps => ({
    container: 'dialog',
    title: 'the-title',
    doneLabel: 'done',
    canSubmit: true,
    saving: false,
    dirty: false,
    exit: { title: 'exit-title', description: 'exit-desc', leaveLabel: 'leave', continueLabel: 'keep' },
    onSubmit: jest.fn().mockResolvedValue(false),
    onLeave: jest.fn(),
    children: <p>body</p>,
    ...over,
});

const mount = (element: ReactElement) => {
    let show: (next: ReactElement) => void = () => undefined;
    const Screen = () => {
        const [shown, setShown] = useState(element);
        show = setShown;
        return shown;
    };
    const router = createMemoryRouter(
        [
            { path: '/', element: <p>first</p> },
            { path: '/list', element: <p>list</p> },
            { path: '/edit', element: <Screen /> },
        ],
        { initialEntries: ['/', '/list', '/edit'] }
    );
    renderBare(<RouterProvider router={router} />);
    return { router, rerender: (next: ReactElement) => act(() => show(next)) };
};

const pressDeviceBack = (router: ReturnType<typeof mount>['router']) => act(async () => void router.navigate(-1));

const done = () => screen.getByText('done').closest('button') as HTMLButtonElement;
const back = () => screen.getByRole('button', { name: 'common.back' });

describe.each(['dialog', 'page'] as const)('EditScreen in a %s', container => {
    it('keeps done off until there is a valid change, then submits', () => {
        const onSubmit = jest.fn().mockResolvedValue(false);
        const { rerender } = mount(<EditScreen {...props({ container, canSubmit: false, onSubmit })} />);
        expect(done()).toBeDisabled();

        rerender(<EditScreen {...props({ container, onSubmit })} />);
        fireEvent.click(done());
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('shows done as busy and locks back while saving', () => {
        const onLeave = jest.fn();
        mount(<EditScreen {...props({ container, saving: true, onLeave })} />);

        expect(done()).toBeDisabled();
        expect(done()).toHaveAttribute('aria-busy', 'true');
        fireEvent.click(back());
        expect(onLeave).not.toHaveBeenCalled();
    });

    it('leaves straight away with nothing changed', () => {
        const onLeave = jest.fn();
        mount(<EditScreen {...props({ container, onLeave })} />);

        fireEvent.click(back());

        expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it('asks before leaving with a change, and leaves on confirm', async () => {
        const onLeave = jest.fn();
        mount(<EditScreen {...props({ container, dirty: true, onLeave })} />);

        fireEvent.click(back());
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        expect(onLeave).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'leave' }));
        expect(onLeave).toHaveBeenCalledTimes(1);
    });
});

describe('EditScreen as a page, on a back that does not come from its own button', () => {
    it('leaves at once with nothing changed', async () => {
        const { router } = mount(<EditScreen {...props({ container: 'page' })} />);

        await pressDeviceBack(router);

        expect(router.state.location.pathname).toBe('/list');
        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
    });

    it('asks first with a change, and goes back exactly one screen on leave', async () => {
        const onLeave = jest.fn();
        const { router } = mount(<EditScreen {...props({ container: 'page', dirty: true, onLeave })} />);

        await pressDeviceBack(router);
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/edit');

        await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'leave' })));

        await waitFor(() => expect(router.state.location.pathname).toBe('/list'));
        expect(onLeave).not.toHaveBeenCalled();
    });

    it('stays with the input on keep, and asks again on the next back', async () => {
        const { router } = mount(
            <EditScreen {...props({ container: 'page', dirty: true, children: <input defaultValue="typed" /> })} />
        );

        await pressDeviceBack(router);
        await act(async () => void fireEvent.click(await screen.findByRole('button', { name: 'keep' })));
        await waitFor(() => expect(screen.queryByText('exit-title')).not.toBeInTheDocument());
        expect(router.state.location.pathname).toBe('/edit');
        expect(screen.getByRole('textbox')).toHaveValue('typed');

        await pressDeviceBack(router);
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
    });

    it('leaves after a save without asking, though the values still differ', async () => {
        let leave: () => void = () => undefined;
        const { router } = mount(
            <EditScreen
                {...props({
                    container: 'page',
                    dirty: true,
                    onSubmit: jest.fn().mockResolvedValue(true),
                    onLeave: () => leave(),
                })}
            />
        );
        leave = () => void router.navigate(-1);

        await act(async () => void fireEvent.click(done()));

        await waitFor(() => expect(router.state.location.pathname).toBe('/list'));
        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
    });

    it('does not leave while a save is on its way', async () => {
        const { router } = mount(<EditScreen {...props({ container: 'page', dirty: true, saving: true })} />);

        await pressDeviceBack(router);

        expect(router.state.location.pathname).toBe('/edit');
        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
    });

    it('drops a back pressed during a save, so nothing is asked when the save ends', async () => {
        const during = props({ container: 'page', dirty: true, saving: true });
        const { router, rerender } = mount(<EditScreen {...during} />);
        await pressDeviceBack(router);

        rerender(<EditScreen {...during} saving={false} />);

        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
        await pressDeviceBack(router);
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
    });

    it('puts keep first in the question, the button a second device back presses', async () => {
        const { router } = mount(<EditScreen {...props({ container: 'page', dirty: true })} />);

        await pressDeviceBack(router);

        const buttons = (await screen.findByRole('alertdialog')).querySelectorAll('button');
        expect(Array.from(buttons, button => button.textContent)).toEqual(['keep', 'leave']);
    });

    it('does not hold a screen opened on top of it', async () => {
        const { router } = mount(<EditScreen {...props({ container: 'page', dirty: true })} />);

        await act(async () => void router.navigate('/list'));

        expect(router.state.location.pathname).toBe('/list');
    });
});

describe('EditScreen as a page, when a tapped notification moves the reader to another place', () => {
    const mountInBrowser = async (over: Partial<EditScreenProps> = {}) => {
        let enterStack: ReturnType<typeof useStackNavigate> = () => undefined;
        const Editor = () => {
            enterStack = useStackNavigate();
            return <EditScreen {...props({ container: 'page', dirty: true, ...over })} />;
        };
        window.history.replaceState(null, '', '/');
        const router = createBrowserRouter([
            { path: '/', element: <p>home</p> },
            { path: '/place/A/settings', element: <p>settings A</p> },
            { path: '/place/A/settings/edit', element: <Editor /> },
            { path: '/place/B/settings', element: <p>settings B</p> },
        ]);
        renderBare(<RouterProvider router={router} />);
        await act(async () => void (await router.navigate('/place/A/settings')));
        await act(async () => void (await router.navigate('/place/A/settings/edit')));
        routeStackTracker.reset();
        ['/', '/place/A/settings', '/place/A/settings/edit'].forEach((pathname, index) =>
            routeStackTracker.record({ pathname, action: 'PUSH', index })
        );
        return { router, tapNotification: () => act(async () => enterStack('push', '/place/B/settings')) };
    };
    let router: Awaited<ReturnType<typeof mountInBrowser>>['router'] | undefined;

    beforeEach(() => {
        const frameAfterHistorySettles = 150;
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb =>
            window.setTimeout(() => cb(0), frameAfterHistorySettles)
        );
    });

    afterEach(() => {
        jest.restoreAllMocks();
        router?.dispose();
        routeStackTracker.reset();
    });

    it('goes there without asking, and the address matches the screen', async () => {
        const mounted = await mountInBrowser();
        router = mounted.router;

        await mounted.tapNotification();

        expect(await screen.findByText('settings B')).toBeInTheDocument();
        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
        expect(window.location.pathname).toBe('/place/B/settings');
        expect(router.state.location.pathname).toBe('/place/B/settings');
        expect(window.history.state.idx).toBe(1);
    });

    it('goes there even with the question already up', async () => {
        const mounted = await mountInBrowser();
        router = mounted.router;
        await act(async () => window.history.back());
        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        await waitFor(() => expect(window.location.pathname).toBe('/place/A/settings/edit'));

        await mounted.tapNotification();

        expect(await screen.findByText('settings B')).toBeInTheDocument();
        expect(screen.queryByText('exit-title')).not.toBeInTheDocument();
        expect(window.location.pathname).toBe('/place/B/settings');
        expect(window.history.state.idx).toBe(1);
    });

    it("still asks on the reader's own back", async () => {
        const mounted = await mountInBrowser();
        router = mounted.router;

        await act(async () => window.history.back());

        expect(await screen.findByText('exit-title')).toBeInTheDocument();
        await waitFor(() => expect(window.location.pathname).toBe('/place/A/settings/edit'));
        expect(router.state.location.pathname).toBe('/place/A/settings/edit');
    });
});
