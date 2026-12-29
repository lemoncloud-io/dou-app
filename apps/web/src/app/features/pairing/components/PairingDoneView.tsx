import { useTranslation } from 'react-i18next';

import { type PairingCloud, pairingClouds } from '@chatic/feature-pairing';
import type { PairingTarget } from '@chatic/http';
import { RELAY_CLOUD_ID } from '@chatic/runtime-react';
import { Badge, Button, CloudAvatar } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useCloudSessionCatalog, usePairingCloudName } from '../../../hooks';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { pairingTargetsOf } from '../../../utils/pairingScope';
import { PairingInfoTip } from './PairingInfoTip';

interface PairingDoneViewProps {
    target: PairingTarget;
    targets?: PairingTarget[];
    approverName?: string;
    onStart: () => void;
}

interface OpenedClouds {
    clouds: PairingCloud[];
    labelled: boolean;
}

const useOpenedClouds = (target: PairingTarget, targets?: PairingTarget[]): OpenedClouds => {
    const all = pairingTargetsOf({ target, targets });
    const withAccount = all.some(item => item.type === 'relay');
    const { clouds: catalog, hasCloudCatalog } = useCloudSessionCatalog();
    const approved = all.flatMap(item => (item.type === 'cloud' && item.cloudId ? [{ id: item.cloudId }] : []));
    if (!withAccount) return { clouds: pairingClouds([], approved), labelled: false };
    const owned = catalog.filter(cloud => cloud.id && cloud.id !== RELAY_CLOUD_ID);
    return { clouds: pairingClouds(owned, approved), labelled: hasCloudCatalog };
};

export const PairingDoneView = ({ target, targets, approverName, onStart }: PairingDoneViewProps) => {
    const { t } = useTranslation();
    const cloudName = usePairingCloudName();
    const { clouds, labelled } = useOpenedClouds(target, targets);
    const withAccount = pairingTargetsOf({ target, targets }).some(item => item.type === 'relay');
    const nameOf = (cloud: PairingCloud) => cloudName(cloud.id);

    const many = !withAccount && clouds.length > 1;
    const first = clouds[0] ? nameOf(clouds[0]) : '';
    const title = withAccount
        ? approverName
            ? t('pairing.done.title', { name: approverName })
            : t('pairing.done.titleUnnamed')
        : many
          ? t('pairing.done.cloudsTitle', { count: clouds.length })
          : t('pairing.done.cloudTitle', { cloud: first });
    const body = withAccount
        ? t('pairing.done.body')
        : many
          ? t('pairing.done.cloudsBody', { cloud: first })
          : t('pairing.done.cloudBody');

    return (
        <div className="flex h-full flex-col bg-background" data-testid="pairing-done">
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pt-[calc(var(--safe-top,0px)+4.5rem)] pb-4">
                <div className="flex flex-col items-start gap-2.5 px-2">
                    <Badge tone="accent" className="px-2.5 py-1 text-caption">
                        {t('pairing.done.badge')}
                    </Badge>
                    <h1
                        className="text-display font-bold leading-[1.375] text-foreground"
                        data-testid="pairing-done-title"
                    >
                        {title}
                    </h1>
                    <p className="text-callout leading-[1.5] text-muted-foreground">{body}</p>
                </div>

                <MenuCard>
                    <ul data-testid="pairing-done-clouds">
                        {withAccount && (
                            <li>
                                <ListRow
                                    leading={<CloudAvatar name="DoU" size="md" />}
                                    title={t('pairing.done.home')}
                                />
                            </li>
                        )}
                        {clouds.map(cloud => (
                            <li key={cloud.id}>
                                <ListRow
                                    leading={<CloudAvatar name={nameOf(cloud)} size="md" />}
                                    title={nameOf(cloud)}
                                    trailing={
                                        labelled ? (
                                            <span className="text-tiny text-muted-foreground">
                                                {cloud.kind === 'owned'
                                                    ? t('pairing.done.owned')
                                                    : t('pairing.done.joined')}
                                            </span>
                                        ) : undefined
                                    }
                                />
                            </li>
                        ))}
                    </ul>
                </MenuCard>

                <div className="px-2">
                    <PairingInfoTip
                        label={t('pairing.done.linkedLabel')}
                        buttonLabel={t('pairing.done.linkedWhy')}
                        tip={t('pairing.done.linkedTip')}
                        testId="pairing-done-linked"
                    />
                </div>
            </div>
            <div className="px-4 pt-4 pb-8">
                <Button size="lg" fullWidth onClick={onStart} data-testid="pairing-done-start">
                    {t('pairing.done.start')}
                </Button>
                <SafeAreaBottomSpacer />
            </div>
        </div>
    );
};
