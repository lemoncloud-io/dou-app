import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@chatic/design-system-primitives';
import { getAgentApi } from '@chatic/host-web-desktop-shell';

import { PageShell } from '../../../shared';
import { AgentActivity } from './AgentActivity';
import { AgentConnection } from './AgentConnection';
import { AgentPermissions } from './AgentPermissions';

export const AgentPage = () => {
    const { t } = useTranslation();
    const [tab, setTab] = useState('connection');
    const api = getAgentApi();

    return (
        <PageShell title={t('agent.title')} backTo="/settings" backLabel={t('settings.title')}>
            {api ? (
                <Tabs value={tab} onValueChange={setTab}>
                    <TabsList>
                        <TabsTrigger value="connection">{t('agent.tabConnection')}</TabsTrigger>
                        <TabsTrigger value="permissions">{t('agent.tabPermissions')}</TabsTrigger>
                        <TabsTrigger value="activity">{t('agent.tabActivity')}</TabsTrigger>
                    </TabsList>
                    <TabsContent value="connection" className="mt-4">
                        <AgentConnection onOpenPermissions={() => setTab('permissions')} />
                    </TabsContent>
                    <TabsContent value="permissions" className="mt-4">
                        <AgentPermissions />
                    </TabsContent>
                    <TabsContent value="activity" className="mt-4">
                        <AgentActivity />
                    </TabsContent>
                </Tabs>
            ) : (
                <p className="text-caption text-muted-foreground">{t('agent.unavailable')}</p>
            )}
        </PageShell>
    );
};
