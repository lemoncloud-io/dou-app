import { runtime } from '@chatic/runtime-react';

import { useBackfillStrings } from '../../i18n/screens/BackfillScreen';

export const BackfillScreen = () => {
    const strings = useBackfillStrings();
    const status = runtime.data.useBackfillStatus();

    if (!status) return <p className="p-4 text-xs text-muted-foreground">{strings.unreadable}</p>;

    return (
        <div className="space-y-3 p-4 text-[12px]">
            {!status.isEnabled && <p className="text-muted-foreground">{strings.off}</p>}
            <p className="font-semibold text-foreground">{strings.usage(status.pagesToday, status.dailyPages)}</p>
            {status.rooms.length === 0 ? (
                <p className="text-muted-foreground">{strings.empty}</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="text-left text-muted-foreground">
                                <th className="pb-2 font-medium">{strings.columns.room}</th>
                                <th className="pb-2 text-right font-medium">{strings.columns.confirmed}</th>
                                <th className="pb-2 text-right font-medium">{strings.columns.target}</th>
                                <th className="pb-2 text-right font-medium">{strings.columns.state}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {status.rooms.map(room => (
                                <tr key={room.channelId} className="border-t border-border/50">
                                    <td className="py-1.5 pr-2 text-foreground">{room.name}</td>
                                    <td className="py-1.5 text-right font-mono text-foreground">
                                        {room.low === null ? '—' : `${room.low}–${room.high}`}
                                    </td>
                                    <td className="py-1.5 text-right font-mono text-muted-foreground">
                                        {`${room.floor}–${room.lastNo}`}
                                    </td>
                                    <td className="py-1.5 text-right text-foreground">
                                        {room.isDone ? strings.done : strings.open}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};
