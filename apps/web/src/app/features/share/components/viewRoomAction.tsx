import { ToastAction, type ToastActionElement } from '@chatic/design-system-primitives/components/ui/toast';

export const viewRoomAction = (label: string, onClick: () => void): ToastActionElement => (
    <ToastAction altText={label} onClick={onClick}>
        {label}
    </ToastAction>
);
