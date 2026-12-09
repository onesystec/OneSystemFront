import { Capacitor } from "@capacitor/core";
import { AccessControl, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { rememberedLanguage, translate } from "../i18n";
import { ApiError, enrollTrustedDevice, removeTrustedDevice } from "./api";

/**
 * Fingerprint / face sign-in. After a phone is confirmed by email once, the server hands it a device id and a random secret: the secret
 * lives in the phone's Keystore / Keychain, readable only after the biometric prompt (and lost if the phone's biometrics change); the id
 * is not secret and stays in localStorage, marking "this phone is registered". Signing in is then reading the secret and sending
 * both to /auth/device/login. Nothing here works in a browser, nor in an installed app that predates the plugin.
 */
const SERVER = "com.onesystec.onetrack.device";
const DEVICE_KEY = "onesystem.device";
const DECLINED_KEY = "onesystem.device.declined";
/** Set when the secret can no longer be read (biometrics changed) or the server stopped trusting the phone: it has to be registered again. */
const STALE_KEY = "onesystem.device.stale";

const text = (key: Parameters<typeof translate>[1]) => translate(rememberedLanguage(), key);

/** Whether this build of the app carries the biometric plugin (an app installed before it was added does not). */
export function biometricSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("NativeBiometric");
}

/** The phone has the sensor and a fingerprint/face enrolled. */
export async function biometricReady(): Promise<boolean> {
  if (!biometricSupported()) return false;
  try {
    return (await NativeBiometric.isAvailable({ useFallback: false })).isAvailable;
  } catch {
    return false;
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The id of this phone's registration while it works (null when it was never registered or has to be registered again). */
export function registeredDeviceId(): string | null {
  return read(STALE_KEY) === "1" ? null : read(DEVICE_KEY);
}

/** The phone can no longer sign in with its registration: the login screen stops offering it. The old id is kept, so registering again replaces it. */
export function markDeviceStale(): void {
  try {
    if (read(DEVICE_KEY)) localStorage.setItem(STALE_KEY, "1");
  } catch {
    /* nothing */
  }
}

export const biometricOfferDeclined = (): boolean => read(DECLINED_KEY) === "1";
export function declineBiometricOffer(): void {
  try {
    localStorage.setItem(DECLINED_KEY, "1");
  } catch {
    /* nothing to remember it with */
  }
}

/** Forgets this phone's registration on the phone (the server's copy is removed separately when the person asks for it). */
export async function forgetRegisteredDevice(): Promise<void> {
  try {
    localStorage.removeItem(DEVICE_KEY);
    localStorage.removeItem(STALE_KEY);
  } catch {
    /* nothing */
  }
  if (!biometricSupported()) return;
  await NativeBiometric.deleteCredentials({ server: SERVER }).catch(() => undefined);
}

export type RegisterOutcome = "ok" | "unavailable" | "limit" | "needsEmail" | "cancelled" | "error";

/**
 * Registers this phone: asks the server for an id and a secret, then stores the secret behind the biometric prompt. If the person
 * cancels the prompt, the server's registration is withdrawn again so it doesn't take one of the three places.
 */
export async function registerBiometricDevice(): Promise<RegisterOutcome> {
  if (!(await biometricReady())) return "unavailable";
  let issued: Awaited<ReturnType<typeof enrollTrustedDevice>>;
  try {
    // A phone whose biometrics changed (its secret is gone) registers again in place of its old registration.
    issued = await enrollTrustedDevice(read(DEVICE_KEY));
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) return "limit";
    if (err instanceof ApiError && err.status === 403) return "needsEmail";
    return "error";
  }
  try {
    await NativeBiometric.setCredentials({
      username: issued.deviceId,
      password: issued.secret,
      server: SERVER,
      accessControl: AccessControl.BIOMETRY_CURRENT_SET,
      title: text("biometric.promptTitle"),
      negativeButtonText: text("biometric.cancel"),
    });
  } catch {
    await removeTrustedDevice(issued.deviceId).catch(() => undefined);
    return "cancelled";
  }
  try {
    localStorage.setItem(DEVICE_KEY, issued.deviceId);
    localStorage.removeItem(STALE_KEY);
    localStorage.removeItem(DECLINED_KEY);
  } catch {
    await removeTrustedDevice(issued.deviceId).catch(() => undefined);
    return "error";
  }
  return "ok";
}

/**
 * Shows the biometric prompt and returns the id and secret it unlocks. Null when the person cancels or fails the prompt (the secret is
 * still there for the next try); "gone" when the secret no longer exists (the phone's biometrics changed, or the app was reinstalled).
 */
export async function unlockDeviceSecret(): Promise<{ deviceId: string; secret: string } | null | "gone"> {
  if (!biometricSupported() || !registeredDeviceId()) return "gone";
  try {
    const found = await NativeBiometric.getSecureCredentials({
      server: SERVER,
      reason: text("biometric.prompt"),
      title: text("biometric.promptTitle"),
      subtitle: text("biometric.prompt"),
      negativeButtonText: text("biometric.cancel"),
    });
    return { deviceId: found.username, secret: found.password };
  } catch (err) {
    // Code 21: no protected item exists any more.
    const code = (err as { code?: unknown } | null)?.code;
    return code === 21 || code === "21" ? "gone" : null;
  }
}
