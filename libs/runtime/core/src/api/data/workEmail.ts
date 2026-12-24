const WORK_EMAIL_MAX_LENGTH = 254;

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export const isValidWorkEmail = (value: string): boolean => {
    const email = value.trim();
    return email === '' || (email.length <= WORK_EMAIL_MAX_LENGTH && EMAIL.test(email));
};
