import { Fingerprint, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../i18n";
import { ApiError, listTrustedDevices, removeTrustedDevice, type TrustedDeviceInfo } from "../../lib/api";
import { biometricReady, biometricSupported, registeredDeviceId } from "../../lib/biometric";
import { formatDateTime } from "../../lib/time";

const BUTTON = "rounded-xl px-4 py-2 text-sm font-medium transition disabled:opacity-60";
const PRIMARY = `${BUTTON} brand-button`;
const DANGER = `${BUTTON} border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-500/10`;

/** The phones that sign in with fingerprint / face: this account's list (removable from anywhere), and the switch for the phone in hand. */
export function BiometricSettings() {
  const { t, locale } = useLanguage();
  const { biometricRegistered, enableBiometrics, disableBiometrics } = useAuth();
  const [devices, setDevices] = useState<{ max: number; devices: TrustedDeviceInfo[] } | null>(null);
  const [canEnableHere, setCanEnableHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setDevices(await listTrustedDevices());
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.message : t("security.failed") });
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void biometricReady().then(setCanEnableHere);
  }, []);

  async function enableHere() {
    setBusy(true);
    setNote(null);
    const outcome = await enableBiometrics();
    setBusy(false);
    if (outcome === "ok") setNote({ ok: true, text: t("biometric.enabledOk") });
    else if (outcome === "limit") setNote({ ok: false, text: t("biometric.limit") });
    else if (outcome === "needsEmail") setNote({ ok: false, text: t("biometric.needEmail") });
    else if (outcome !== "cancelled") setNote({ ok: false, text: t("biometric.enableFailed") });
    await load();
  }

  async function disableHere() {
    setBusy(true);
    setNote(null);
    await disableBiometrics();
    setBusy(false);
    await load();
  }

  async function remove(id: string) {
    setNote(null);
    try {
      await removeTrustedDevice(id);
      // If it was this phone's own registration, the phone forgets it too.
      if (id === registeredDeviceId()) await disableBiometrics();
      await load();
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.message : t("security.failed") });
    }
  }

  const when = (iso: string) => formatDateTime(iso, locale, { dateStyle: "medium", timeStyle: "short" });
  const native = biometricSupported();

  return (
    <section className="mt-6 border-t border-slate-100 pt-6 dark:border-white/5">
      <div className="mb-1 flex items-center gap-2">
        <Fingerprint className="h-5 w-5 text-violet-600 dark:text-violet-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t("biometric.settingsTitle")}</h3>
      </div>
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">{t("biometric.settingsBody", { max: devices?.max ?? 3 })}</p>

      {native && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-slate-700 dark:text-slate-300">{t(biometricRegistered ? "biometric.thisPhoneOn" : "biometric.thisPhoneOff")}</p>
          {biometricRegistered ? (
            <button type="button" disabled={busy} onClick={() => void disableHere()} className={DANGER}>
              {t("biometric.disableHere")}
            </button>
          ) : (
            canEnableHere && (
              <button type="button" disabled={busy} onClick={() => void enableHere()} className={PRIMARY}>
                {t("biometric.enableHere")}
              </button>
            )
          )}
        </div>
      )}

      {devices === null ? (
        <p className="text-sm text-slate-400">…</p>
      ) : devices.devices.length === 0 ? (
        <p className="text-sm text-slate-400">{t("biometric.noDevices")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {devices.devices.map((device) => (
            <li key={device.id} className="flex items-center gap-3 py-2.5">
              <Smartphone className="h-5 w-5 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{device.label || "—"}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{t("biometric.lastUsed", { date: when(device.lastUsedAt) })}</p>
              </div>
              <button type="button" onClick={() => void remove(device.id)} className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10">
                {t("biometric.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {note && <p className={`mt-2 text-sm ${note.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{note.text}</p>}
    </section>
  );
}
