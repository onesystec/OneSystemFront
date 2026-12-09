import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  ApiError,
  enableLoginTotp,
  getCurrentUser,
  login as apiLogin,
  loginSecondStep,
  loginWithEmailCode,
  loginWithTrustedDevice,
  removeTrustedDevice,
  resendLoginEmailCode,
  logoutRequest,
  startLoginTotpSetup,
  type TotpSetup,
} from "../lib/api";
import { SESSION_ENDED_EVENT, clearToken, getToken, setSession } from "../lib/auth";
import { rememberedLanguage, translate } from "../i18n";
import {
  biometricOfferDeclined,
  biometricReady,
  biometricSupported,
  declineBiometricOffer,
  forgetRegisteredDevice,
  markDeviceStale,
  registerBiometricDevice,
  registeredDeviceId,
  unlockDeviceSecret,
  type RegisterOutcome,
} from "../lib/biometric";
import { disablePush, enablePush } from "../lib/push";
import type { CurrentUser } from "../lib/types";

/** Where a sign-in stands after the password: in, or one step away. */
export type LoginOutcome =
  | { kind: "done" }
  /** The account has an authenticator app: its code is what's missing. */
  | { kind: "code"; mfaToken: string }
  /** A phone sign-in: the code was sent to the account's email. */
  | { kind: "email"; mfaToken: string; emailHint: string; alternativeMfaToken?: string }
  /** An admin account that has no authenticator yet: it must set one up before getting in. */
  | { kind: "setup"; mfaToken: string }
  | { kind: "failed" };

interface AuthContextValue {
  isAuthenticated: boolean;
  currentUser: CurrentUser | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<LoginOutcome>;
  /** The second step: a code from the authenticator app, or a recovery code. */
  submitSecondStep: (mfaToken: string, input: { code: string } | { recoveryCode: string }) => Promise<{ ok: boolean; recoveryCodesLeft?: number; usedRecoveryCode?: boolean }>;
  /** The second step on a phone: the 6-digit code that arrived by email. */
  submitEmailCode: (mfaToken: string, code: string) => Promise<boolean>;
  /** Sends the email code again. */
  resendEmailCode: (mfaToken: string) => Promise<boolean>;
  /** An admin's first sign-in: the key and QR address of the authenticator to add. */
  beginAuthenticatorSetup: (mfaToken: string) => Promise<TotpSetup | null>;
  /** Confirms the authenticator with its first code. The session starts only when `finish` is called (after the recovery codes were saved). */
  confirmAuthenticatorSetup: (mfaToken: string, code: string) => Promise<{ recoveryCodes: string[]; finish: () => void } | null>;
  /** Starts the session with tokens already issued (the web's "enter with the phone" receives them once the phone authorizes). */
  signInWithTokens: (tokens: { token: string; refreshToken?: string }) => void;
  /** This phone is registered to sign in with fingerprint / face. */
  biometricRegistered: boolean;
  /** Just signed in on a phone that could register: the app offers it once. */
  offerBiometric: boolean;
  dismissBiometricOffer: (declined: boolean) => void;
  /** Registers this phone (needs a session that confirmed the email). */
  enableBiometrics: () => Promise<RegisterOutcome>;
  /** Stops using fingerprint / face on this phone (and removes its registration on the server). */
  disableBiometrics: () => Promise<void>;
  /** The fingerprint / face prompt, then the sign-in. "stale": this phone's registration no longer works (the login falls back to the password). */
  loginWithBiometrics: () => Promise<"ok" | "cancelled" | "stale" | "failed">;
  clearError: () => void;
  logout: () => void;
  /** Reads the user and organization again (after changing the company name or logo). */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * What a failed sign-in tells the person. Only the server's "no" to the e-mail and password says they are wrong: a request that never
 * reached the server (no connection, or the server refused this address) says the server could not be reached, and a server error
 * says so, instead of blaming a password that may be right. "Too many attempts" keeps the server's own message (how long to wait).
 */
function loginErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return translate(rememberedLanguage(), "auth.serverUnreachable");
  if (err.status === 429 || err.status === 503) return err.message;
  if (err.status === 0) return translate(rememberedLanguage(), "auth.serverUnreachable");
  if (err.status >= 500) return translate(rememberedLanguage(), "auth.serverError");
  return translate(rememberedLanguage(), "auth.badCredentials");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(() => getToken() !== null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCurrentUser = useCallback(async () => {
    try {
      const me = await getCurrentUser();
      setCurrentUser(me);
    } catch {
      setCurrentUser(null);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void loadCurrentUser();
  }, [isAuthenticated, loadCurrentUser]);

  // The server refused to renew the session (signed out from another device, expired, password changed): back to the sign-in.
  useEffect(() => {
    function sessionEnded() {
      disablePush();
      setIsAuthenticated(false);
      setCurrentUser(null);
    }
    window.addEventListener(SESSION_ENDED_EVENT, sessionEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, sessionEnded);
  }, []);

  // In the Android app, a signed-in user gets this phone registered for alert notifications.
  const signedInUserId = currentUser?.userId;
  useEffect(() => {
    if (signedInUserId) void enablePush();
  }, [signedInUserId]);

  const language = () => rememberedLanguage();

  /** The message a failed step shows: the server's own words for a wrong code or a limit, a generic one otherwise. */
  const failure = useCallback((err: unknown, fallback: Parameters<typeof translate>[1]) => {
    if (!(err instanceof ApiError)) return setError(translate(language(), "auth.serverUnreachable"));
    setError(err.status !== 401 && err.message ? err.message : translate(language(), fallback));
  }, []);

  const [biometricRegistered, setBiometricRegistered] = useState(() => biometricSupported() && registeredDeviceId() !== null);
  const [offerBiometric, setOfferBiometric] = useState(false);

  const begin = useCallback((tokens: { token: string; refreshToken?: string }) => {
    setSession(tokens);
    setIsAuthenticated(true);
    // A phone that is not registered yet, and whose person has not said "no", is offered the fingerprint / face once it is in.
    if (biometricSupported() && !registeredDeviceId() && !biometricOfferDeclined()) {
      void biometricReady().then((ready) => ready && setOfferBiometric(true));
    }
  }, []);

  const dismissBiometricOffer = useCallback((declined: boolean) => {
    if (declined) declineBiometricOffer();
    setOfferBiometric(false);
  }, []);

  const enableBiometrics = useCallback(async (): Promise<RegisterOutcome> => {
    const outcome = await registerBiometricDevice();
    if (outcome === "ok") setBiometricRegistered(true);
    return outcome;
  }, []);

  const disableBiometrics = useCallback(async () => {
    const id = registeredDeviceId();
    if (id) await removeTrustedDevice(id).catch(() => undefined);
    await forgetRegisteredDevice();
    setBiometricRegistered(false);
  }, []);

  const loginWithBiometrics = useCallback<AuthContextValue["loginWithBiometrics"]>(async () => {
    setError(null);
    const unlocked = await unlockDeviceSecret();
    if (unlocked === "gone") {
      markDeviceStale();
      setBiometricRegistered(false);
      return "stale";
    }
    if (!unlocked) return "cancelled";
    setLoading(true);
    try {
      begin(await loginWithTrustedDevice(unlocked.deviceId, unlocked.secret));
      return "ok";
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // The server no longer trusts this phone (removed, password changed, long unused): it has to confirm by email again.
        markDeviceStale();
        setBiometricRegistered(false);
        return "stale";
      }
      setError(loginErrorMessage(err));
      return "failed";
    } finally {
      setLoading(false);
    }
  }, [begin]);

  const login = useCallback(
    async (email: string, password: string): Promise<LoginOutcome> => {
      setLoading(true);
      setError(null);
      try {
        const answer = await apiLogin(email, password);
        if (answer.mfaRequired && answer.method === "email") {
          return { kind: "email", mfaToken: answer.mfaToken, emailHint: answer.emailHint ?? "", alternativeMfaToken: answer.alternativeMfaToken };
        }
        if (answer.mfaRequired) return { kind: "code", mfaToken: answer.mfaToken };
        if (answer.mfaSetupRequired) return { kind: "setup", mfaToken: answer.mfaToken };
        begin(answer);
        return { kind: "done" };
      } catch (err) {
        setError(loginErrorMessage(err));
        return { kind: "failed" };
      } finally {
        setLoading(false);
      }
    },
    [begin],
  );

  const submitSecondStep = useCallback<AuthContextValue["submitSecondStep"]>(
    async (mfaToken, input) => {
      setLoading(true);
      setError(null);
      try {
        const answer = await loginSecondStep(mfaToken, input);
        begin(answer);
        return { ok: true, recoveryCodesLeft: answer.recoveryCodesLeft, usedRecoveryCode: answer.usedRecoveryCode };
      } catch (err) {
        failure(err, "login.invalidCode");
        return { ok: false };
      } finally {
        setLoading(false);
      }
    },
    [begin, failure],
  );

  const submitEmailCode = useCallback<AuthContextValue["submitEmailCode"]>(
    async (mfaToken, code) => {
      setLoading(true);
      setError(null);
      try {
        begin(await loginWithEmailCode(mfaToken, code));
        return true;
      } catch (err) {
        failure(err, "login.invalidCode");
        return false;
      } finally {
        setLoading(false);
      }
    },
    [begin, failure],
  );

  const resendEmailCode = useCallback<AuthContextValue["resendEmailCode"]>(
    async (mfaToken) => {
      setError(null);
      try {
        await resendLoginEmailCode(mfaToken);
        return true;
      } catch (err) {
        failure(err, "login.resendFailed");
        return false;
      }
    },
    [failure],
  );

  const beginAuthenticatorSetup = useCallback(async (mfaToken: string) => {
    setLoading(true);
    setError(null);
    try {
      return await startLoginTotpSetup(mfaToken);
    } catch (err) {
      failure(err, "login.setupFailed");
      return null;
    } finally {
      setLoading(false);
    }
  }, [failure]);

  const confirmAuthenticatorSetup = useCallback<AuthContextValue["confirmAuthenticatorSetup"]>(
    async (mfaToken, code) => {
      setLoading(true);
      setError(null);
      try {
        const answer = await enableLoginTotp(mfaToken, code);
        return { recoveryCodes: answer.recoveryCodes, finish: () => begin(answer) };
      } catch (err) {
        failure(err, "login.invalidCode");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [begin, failure],
  );

  const logout = useCallback(() => {
    disablePush();
    // Ends the session on the server too (so a copy of the token stops working), but the screen doesn't wait for it.
    // (The request takes the tokens it needs before the device forgets them.)
    void logoutRequest();
    clearToken();
    setIsAuthenticated(false);
    setCurrentUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        currentUser,
        loading,
        error,
        login,
        submitSecondStep,
        submitEmailCode,
        resendEmailCode,
        beginAuthenticatorSetup,
        confirmAuthenticatorSetup,
        signInWithTokens: begin,
        biometricRegistered,
        offerBiometric,
        dismissBiometricOffer,
        enableBiometrics,
        disableBiometrics,
        loginWithBiometrics,
        clearError: () => setError(null),
        logout,
        refreshUser: loadCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
