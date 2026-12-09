import { App as CapApp } from "@capacitor/app";
import { Fingerprint, Lock } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useT } from "../../i18n";
import { biometricSupported, markDeviceStale, unlockDeviceSecret } from "../../lib/biometric";

/** Back from the background after this long, the app asks for the fingerprint / face again. */
const RELOCK_AFTER_MS = 60_000;

const PRIMARY =
  "flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-blue-500 to-violet-500 px-4 py-3 text-base font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:brightness-110 disabled:opacity-60";

/**
 * Two things on a phone that is registered for fingerprint / face, both on top of whatever the app is showing:
 *  - the lock: opening the app (or coming back after a minute) asks for the fingerprint / face before showing anything;
 *  - the offer: right after signing in on a phone that is not registered yet, a one-time "enter faster next time?".
 * Nothing here appears in a browser, nor in an app that predates the plugin.
 */
export function BiometricGate() {
  const t = useT();
  const { isAuthenticated, biometricRegistered, offerBiometric, dismissBiometricOffer, enableBiometrics, logout } = useAuth();
  // Opening the app on a session that was already there starts locked; signing in during this run does not.
  const [locked, setLocked] = useState(() => isAuthenticated && biometricRegistered && biometricSupported());
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    setAsking(true);
    setNote(null);
    try {
      const unlocked = await unlockDeviceSecret();
      if (unlocked === "gone") {
        // The phone's biometrics changed: the secret is gone, so it signs in again with the password and the email.
        markDeviceStale();
        logout();
        setLocked(false);
      } else if (unlocked) {
        setLocked(false);
      }
    } finally {
      setAsking(false);
    }
  }, [logout]);

  // Locked at the start: the prompt appears by itself.
  useEffect(() => {
    if (locked) void unlock();
    // Only when it becomes locked: the button asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked]);

  useEffect(() => {
    if (!biometricSupported()) return;
    const handle = CapApp.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) {
        leftAt.current = Date.now();
        return;
      }
      const away = leftAt.current === null ? 0 : Date.now() - leftAt.current;
      leftAt.current = null;
      if (away >= RELOCK_AFTER_MS && isAuthenticated && biometricRegistered) setLocked(true);
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, [isAuthenticated, biometricRegistered]);

  // Signing out (or the session ending) leaves nothing to lock.
  useEffect(() => {
    if (!isAuthenticated) setLocked(false);
  }, [isAuthenticated]);

  if (locked) {
    return (
      <div className="app-wallpaper fixed inset-0 z-[10000] flex flex-col items-center justify-center gap-6 px-8 text-center text-white">
        <img src="/logos/onetrack-symbol.png" alt="OneTrack" className="h-24 w-auto drop-shadow-[0_0_24px_rgba(56,189,248,0.55)]" />
        <div>
          <h1 className="flex items-center justify-center gap-2 text-2xl font-semibold">
            <Lock className="h-6 w-6" /> {t("biometric.lockTitle")}
          </h1>
          <p className="mt-2 text-sm text-sky-100/90">{t("biometric.lockBody")}</p>
        </div>
        <div className="w-full max-w-xs">
          <button type="button" disabled={asking} onClick={() => void unlock()} className={PRIMARY}>
            <Fingerprint className="h-5 w-5" /> {t("biometric.unlock")}
          </button>
          <button type="button" onClick={logout} className="mt-4 w-full text-sm text-sky-100/90 underline-offset-2 hover:text-white hover:underline">
            {t("biometric.usePassword")}
          </button>
        </div>
      </div>
    );
  }

  if (offerBiometric && isAuthenticated) {
    const enable = async () => {
      setAsking(true);
      setNote(null);
      const outcome = await enableBiometrics();
      setAsking(false);
      if (outcome === "ok") return dismissBiometricOffer(false);
      if (outcome === "cancelled") return; // they can try again or say "not now"
      setNote(
        outcome === "limit" ? t("biometric.limit") : outcome === "needsEmail" ? t("biometric.needEmail") : t("biometric.enableFailed"),
      );
    };
    return (
      <div className="fixed inset-0 z-[9000] flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-modal="true">
        <div className="glass-night w-full max-w-sm rounded-3xl border p-6 text-white">
          <Fingerprint className="mb-3 h-10 w-10" strokeWidth={1.5} />
          <h2 className="text-xl font-semibold">{t("biometric.offerTitle")}</h2>
          <p className="mt-2 text-sm text-sky-100/90">{t("biometric.offerBody")}</p>
          {note && <p className="mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm text-red-100">{note}</p>}
          <button type="button" disabled={asking} onClick={() => void enable()} className={`${PRIMARY} mt-5`}>
            {t("biometric.offerEnable")}
          </button>
          <button type="button" onClick={() => dismissBiometricOffer(true)} className="mt-3 w-full text-sm text-sky-100/90 underline-offset-2 hover:text-white hover:underline">
            {t("biometric.offerLater")}
          </button>
        </div>
      </div>
    );
  }

  return null;
}
