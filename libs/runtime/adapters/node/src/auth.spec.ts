import { nodeAuthPorts } from './auth';

describe('nodeAuthPorts', () => {
    it("hands the home query to the host's callback as URLSearchParams, unchanged", () => {
        const leaveToHome = jest.fn();
        const query = 'code=c&_wss=wss%3A%2F%2Fw&logout=1';

        nodeAuthPorts({ leaveToHome }).leaveToHome(query);

        expect(leaveToHome).toHaveBeenCalledTimes(1);
        expect(leaveToHome.mock.calls[0][0].get('_wss')).toBe('wss://w');
        expect(leaveToHome.mock.calls[0][0].toString()).toBe(query);
    });

    it('does nothing when the host gives no callback', () => {
        expect(() => nodeAuthPorts().leaveToHome('logout=1')).not.toThrow();
    });

    it('answers the search it was given, empty by default', () => {
        expect(nodeAuthPorts().currentSearch()).toBe('');
        expect(nodeAuthPorts({ search: '?a=1' }).currentSearch()).toBe('?a=1');
    });
});
