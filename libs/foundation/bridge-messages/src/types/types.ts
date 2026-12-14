export type BaseMessage = {
    refId?: string;
    version?: string;
    nonce?: string;
    ackId?: string;
    redelivered?: boolean;
};
