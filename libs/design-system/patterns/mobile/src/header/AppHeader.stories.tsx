import { DropdownMenuItem } from '@chatic/design-system-primitives/components/ui/dropdown-menu';

import type { Meta, StoryObj } from '@storybook/react';

import { AppHeader } from './index';
import { ProfileAvatar } from '@chatic/design-system-components-mobile';

const svg = (size: number, fill: string) =>
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${fill}"/></svg>`
    );

const meta: Meta<typeof AppHeader> = {
    title: 'web-ui-kit/composites/AppHeader',
    component: AppHeader,
    decorators: [
        Story => (
            <div className="w-[375px] border border-input-border">
                <Story />
            </div>
        ),
    ],
};
export default meta;

type Story = StoryObj<typeof AppHeader>;

export const NoCloud: Story = {
    args: {
        kind: 'no-cloud',
        onSwitcher: () => undefined,
        planTier: 'free',
        onPlanClick: () => undefined,
        onSearch: () => undefined,
        onProfile: () => undefined,
        safeArea: false,
    },
};

export const NoCloudWithPlaceAvatar: Story = {
    args: {
        ...NoCloud.args,
        avatar: <ProfileAvatar src={svg(36, '#102346')} size={36} />,
    },
};

export const Cloud: Story = {
    args: {
        kind: 'cloud',
        name: '<클라우드 명>',
        cloudAvatar: <img src={svg(46, '#e07a5f')} alt="" className="size-full object-cover" />,
        onSwitcher: () => undefined,
        planTier: 'pro',
        onPlanClick: () => undefined,
        onSearch: () => undefined,
        avatar: <ProfileAvatar src={svg(36, '#102346')} size={36} />,
        onProfile: () => undefined,
        safeArea: false,
    },
};

export const PlanLoading: Story = {
    args: {
        ...Cloud.args,
        planTier: undefined,
        planLoading: true,
    },
};

export const CloudWithInitialsAvatar: Story = {
    args: {
        ...Cloud.args,
        name: '스터디 플레이스',
        cloudAvatar: undefined,
    },
};

export const CloudWithDropdown: Story = {
    args: {
        ...Cloud.args,
        switcherMenu: (
            <>
                <DropdownMenuItem>DoU Home</DropdownMenuItem>
                <DropdownMenuItem>Sunny Place</DropdownMenuItem>
                <DropdownMenuItem>클라우드 추가</DropdownMenuItem>
            </>
        ),
    },
};
