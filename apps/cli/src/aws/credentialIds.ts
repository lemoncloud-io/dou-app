export const AWS_CREDENTIAL_METHOD = 'dou/aws-credential';

const ID_RE = /^[A-Za-z0-9_-]{1,56}$/;

export const isGrantId = (value: unknown): value is string => typeof value === 'string' && ID_RE.test(value);
