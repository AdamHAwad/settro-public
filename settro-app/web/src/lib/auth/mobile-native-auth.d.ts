export class MobileNativeAuthValidationError extends Error {
  code: string;
}

export function normalizeNativeAuthMode(value: unknown): "signin" | "signup";
export function requireNativeMobileCallbackTarget(value: unknown): string;
export function buildNativeWorkOSRedirectUri(callbackTarget: string): string;
export function buildNativeWorkOSState(args: {
  state: string;
  callbackTarget: string;
  mode?: "signin" | "signup";
  restaurantName?: string;
  referralCode?: string;
  traceId?: string;
}): string;
export function parseNativeWorkOSState(value: unknown): {
  transactionState: string;
  callbackTarget: string;
  mode: "signin" | "signup";
  restaurantName?: string;
  referralCode?: string;
  traceId?: string;
} | null;

export function buildNativeAuthorizationUrl(args: {
  workos: {
    userManagement: {
      getAuthorizationUrl(options: {
        provider: "authkit";
        redirectUri: string;
        codeChallenge: string;
        codeChallengeMethod: "S256";
        state: string;
        screenHint: "sign-in" | "sign-up";
        loginHint?: string;
      }): string;
    };
  };
  codeChallenge: string;
  state: string;
  callbackTarget: string;
  mode?: "signin" | "signup";
  restaurantName?: string;
  referralCode?: string;
  traceId?: string;
  loginHint?: string;
}): string;

export function exchangeNativeAuthorizationCodeResponse(args: {
  workos: {
    userManagement: {
      authenticateWithCodeAndVerifier(options: {
        code: string;
        codeVerifier: string;
        redirectUri: string;
      }): Promise<{
        user: {
          id: string;
          email: string;
        };
        accessToken?: string;
        refreshToken?: string;
      }>;
    };
  };
  code: string;
  codeVerifier: string;
  callbackTarget: string;
}): Promise<{
  user: {
    id: string;
    email: string;
  };
  accessToken?: string;
  refreshToken?: string;
}>;

export function exchangeNativeAuthorizationCode(args: {
  workos: {
    userManagement: {
      authenticateWithCodeAndVerifier(options: {
        code: string;
        codeVerifier: string;
        redirectUri: string;
      }): Promise<{
        accessToken?: string;
        refreshToken?: string;
      }>;
    };
  };
  code: string;
  codeVerifier: string;
  callbackTarget: string;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}>;

export function refreshNativeAuthentication(args: {
  workos: {
    userManagement: {
      authenticateWithRefreshToken(options: {
        refreshToken: string;
      }): Promise<{
        accessToken?: string;
        refreshToken?: string;
      }>;
    };
  };
  refreshToken: string;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}>;

export function toNativeTokenResponse(authenticationResponse: {
  accessToken?: string;
  refreshToken?: string;
}): {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
};

export function extractMobileAuthError(
  error: unknown,
  fallbackCode: string,
  fallbackMessage: string
): {
  status: number;
  code: string;
  message: string;
};
