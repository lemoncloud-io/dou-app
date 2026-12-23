import { runtime } from '@chatic/runtime-react';

export const DebugBackfillPage = () => {
    const status = runtime.data.useBackfillStatus();

    return (
        <div className="mx-auto w-full max-w-4xl p-6">
            <h1 className="mb-4 text-lead font-semibold text-foreground">Message backfill</h1>
            {!status ? (
                <p className="text-micro text-muted-foreground">The progress marks cannot be read right now.</p>
            ) : (
                <>
                    {!status.isEnabled && (
                        <p className="mb-2 text-micro text-muted-foreground">
                            Backfill is off (sync.backfill.chat.enabled).
                        </p>
                    )}
                    <p className="mb-3 text-callout text-foreground">
                        {`Server pages today: ${status.pagesToday} / ${status.dailyPages}`}
                    </p>
                    <table className="w-full text-micro">
                        <thead>
                            <tr className="text-left text-muted-foreground">
                                <th className="pb-2 font-medium">Room</th>
                                <th className="pb-2 text-right font-medium">Confirmed</th>
                                <th className="pb-2 text-right font-medium">Target</th>
                                <th className="pb-2 text-right font-medium">State</th>
                            </tr>
                        </thead>
                        <tbody>
                            {status.rooms.map(room => (
                                <tr key={room.channelId} className="border-t border-border">
                                    <td className="py-1.5 pr-2 text-foreground">{room.name}</td>
                                    <td className="py-1.5 text-right font-mono text-foreground">
                                        {room.low === null ? '—' : `${room.low}–${room.high}`}
                                    </td>
                                    <td className="py-1.5 text-right font-mono text-muted-foreground">
                                        {`${room.floor}–${room.lastNo}`}
                                    </td>
                                    <td className="py-1.5 text-right text-foreground">
                                        {room.isDone ? 'Done' : 'To do'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </>
            )}
        </div>
    );
};
