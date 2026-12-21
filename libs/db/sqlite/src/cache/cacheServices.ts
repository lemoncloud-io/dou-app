import type { Logger } from '@chatic/logger';

import {
    ChannelDataSource,
    ChatDataSource,
    InviteCloudDataSource,
    InviteDataSource,
    JoinDataSource,
    MetaDataSource,
    ProfileDataSource,
    SiteDataSource,
    UserDataSource,
} from '../dataSources';
import { TABLES } from '../tables';
import type { ISqliteDatabase } from '../types';
import { CacheCrudService } from './CacheCrudService';
import { CacheSearchService } from './CacheSearchService';
import type { ICacheCrudService, ICacheSearchService } from './types';

export interface SqliteCacheServices {
    crud: ICacheCrudService;
    search: ICacheSearchService;
}

export const createSqliteCacheServices = (logger: Logger, db: ISqliteDatabase): SqliteCacheServices => {
    const channel = new ChannelDataSource(db, TABLES.CHANNELS);
    const chat = new ChatDataSource(db, TABLES.CHATS);
    const site = new SiteDataSource(db, TABLES.SITES);
    return {
        crud: new CacheCrudService(
            logger,
            chat,
            channel,
            new JoinDataSource(db, TABLES.JOINS),
            site,
            new UserDataSource(db, TABLES.USERS),
            new InviteCloudDataSource(db, TABLES.INVITE_CLOUDS),
            new ProfileDataSource(db, TABLES.PROFILES),
            new MetaDataSource(db, TABLES.METAS),
            new InviteDataSource(db, TABLES.INVITES)
        ),
        search: new CacheSearchService(logger, channel, chat, site),
    };
};
