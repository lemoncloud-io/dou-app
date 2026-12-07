import { NotYourCloudError } from '../clouds';
import { placeMethods } from './placeMethods';

const listClouds = jest.fn(async (_options: unknown) => ({ active: 'default', clouds: [] }));
const enterCloud = jest.fn(async (_cloudId: string) => undefined);
const enterSite = jest.fn(async (_siteId: string) => undefined);

jest.mock('../clouds', () => ({
    ...jest.requireActual('../clouds'),
    listClouds: (options: unknown) => listClouds(options),
    enterCloud: (cloudId: string) => enterCloud(cloudId),
}));
jest.mock('../sites', () => ({ enterSite: (siteId: string) => enterSite(siteId) }));

describe('place methods', () => {
    let busy = false;
    const methods = placeMethods({ busy: () => busy });

    beforeEach(() => {
        busy = false;
        jest.clearAllMocks();
    });

    it('lists the clouds with the relay', async () => {
        await expect(methods['dou/clouds']({})).resolves.toEqual({ active: 'default', clouds: [] });
        expect(listClouds).toHaveBeenCalledWith({ withRelay: true });
    });

    it('switches the cloud and the place, answering the id', async () => {
        await expect(methods['dou/cloud/switch']({ cloudId: 'c2' })).resolves.toEqual({ cloudId: 'c2' });
        await expect(methods['dou/site/switch']({ siteId: 's1' })).resolves.toEqual({ siteId: 's1' });
        expect(enterCloud).toHaveBeenCalledWith('c2');
        expect(enterSite).toHaveBeenCalledWith('s1');
    });

    it('refuses both switches with busy while a request runs', async () => {
        busy = true;
        await expect(methods['dou/cloud/switch']({ cloudId: 'c2' })).rejects.toMatchObject({ code: 'busy' });
        await expect(methods['dou/site/switch']({ siteId: 's1' })).rejects.toMatchObject({ code: 'busy' });
        expect(enterCloud).not.toHaveBeenCalled();
        expect(enterSite).not.toHaveBeenCalled();
    });

    it('answers bad_params without an id and not_found for a cloud that is not the user’s', async () => {
        await expect(methods['dou/cloud/switch']({})).rejects.toMatchObject({ code: 'bad_params' });
        await expect(methods['dou/site/switch']({ siteId: '' })).rejects.toMatchObject({ code: 'bad_params' });
        enterCloud.mockRejectedValueOnce(new NotYourCloudError('c9'));
        await expect(methods['dou/cloud/switch']({ cloudId: 'c9' })).rejects.toMatchObject({ code: 'not_found' });
    });
});
