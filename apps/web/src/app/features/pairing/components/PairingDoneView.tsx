import { Cloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { type PairingCloud, pairingClouds } from '@chatic/feature-pairing';
import type { PairingTarget } from '@chatic/http';
import { RELAY_CLOUD_ID } from '@chatic/runtime-react';
import { Badge, Button, CloudAvatar } from '@chatic/design-system-components-mobile';
import { ListRow, MenuCard } from '@chatic/design-system-patterns-mobile';

import { useCloudSessionCatalog, useKnownPairingCloudName } from '../../../hooks';
import { SafeAreaBottomSpacer } from '../../../ui/components/SafeAreaBottomSpacer';
import { cloudDisplayName } from '../../../utils/cloudDisplayName';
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
    const owned = catalog
        .filter(cloud => cloud.id && cloud.id !== RELAY_CLOUD_ID)
        .map(cloud => ({ id: cloud.id, name: cloudDisplayName(cloud) }));
    return { clouds: pairingClouds(owned, approved), labelled: hasCloudCatalog };
};

export const PairingDoneView = ({ target, targets, approverName, onStart }: PairingDoneViewProps) => {
    const { t } = useTranslation();
    const knownName = useKnownPairingCloudName();
    const { clouds, labelled } = useOpenedClouds(target, targets);
    const withAccount = pairingTargetsOf({ target, targets }).some(item => item.type === 'relay');
    const named = clouds.flatMap(cloud => {
        const name = knownName(cloud.id) || cloud.name;
        return name ? [{ ...cloud, name }] : [];
    });
    const unnamedCount = clouds.length - named.length;

    const many = !withAccount && clouds.length > 1;
    const first = knownName(clouds[0]?.id);
    const title = withAccount
        ? approverName
            ? t('pairing.done.title', { name: approverName })
            : t('pairing.done.titleUnnamed')
        : many
          ? t('pairing.done.cloudsTitle', { count: clouds.length })
          : first
            ? t('pairing.done.cloudTitle', { cloud: first })
            : t('pairing.done.cloudTitleUnnamed');
    const body = withAccount
        ? t('pairing.done.body')
        : many
          ? first
              ? t('pairing.done.cloudsBody', { cloud: first })
              : t('pairing.done.cloudsBodyUnnamed')
          : t('pairing.done.cloudBody');
    const unnamedLabel =
        withAccount || named.length > 0
            ? t('pairing.done.moreClouds', { count: unnamedCount })
            : many
              ? t('pairing.done.unnamedClouds', { count: unnamedCount })
              : t('pairing.done.unnamedCloud');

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
                        {named.map(cloud => (
                            <li key={cloud.id}>
                                <ListRow
                                    leading={<CloudAvatar name={cloud.name} size="md" />}
                                    title={cloud.name}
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
                        {unnamedCount > 0 && (
                            <li>
                                <ListRow
                                    leading={
                                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                            <Cloud size={20} aria-hidden />
                                        </span>
                                    }
                                    title={unnamedLabel}
                                />
                            </li>
                        )}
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
