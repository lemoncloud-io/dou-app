import type {
    AppleSignInToken,
    GoogleSignInToken,
    SignInCode,
    SignInCredential,
    SignInProvider,
    SignInToken,
} from '@chatic/ports';

export type OAuthLoginProvider = SignInProvider;

export type GoogleOAuthTokenResult = GoogleSignInToken;

export type AppleOAuthTokenResult = AppleSignInToken;

export type OAuthTokenResult = SignInToken;

export type OAuthCodeResult = SignInCode;

export type OAuthLoginResult = SignInCredential;

export type OAuthLoginPayload = {
    provider: OAuthLoginProvider;
};

export type OAuthLogoutPayload = {
    provider: OAuthLoginProvider;
};

export type OnOAuthLoginPayload = {
    result: OAuthLoginResult | null;
};

export type OnOAuthLogoutPayload = {
    success: boolean;
};
