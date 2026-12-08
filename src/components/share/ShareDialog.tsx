import { Check, Copy, MapPin, Radio, Share2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useBackToClose } from "../../hooks/useBackToClose";
import { useLanguage } from "../../i18n";
import { createShareLink, listShareLinks, revokeShareLink, type ShareLink } from "../../lib/api";
import { formatDateTime } from "../../lib/time";
import { ModalPortal } from "../ModalPortal";

const HOURS = [1, 8, 24, 168] as const;
const HOUR_LABEL = { 1: "share.h1", 8: "share.h8", 24: "share.h24", 168: "share.d7" } as const;

const SECONDARY =
  "flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5";

/** The phone's share sheet, or the clipboard where there is none. True when it ended up on the clipboard. */
async function send(url: string, title: string): Promise<boolean> {
  try {
    if (navigator.share) await navigator.share({ title, url });
    else {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // closed without sharing, or the browser would not let it: the link stays on screen
  }
  return false;
}

/**
 * Showing a vehicle to somebody without an account: a link that follows it for as long as chosen (and can be cancelled), or just
 * the point where it is now.
 */
export function ShareDialog({ vehicleId, name, point, onClose }: { vehicleId: string; name: string; point?: { lat: number; lng: number } | null; onClose: () => void }) {
  const { t, locale } = useLanguage();
  const [hours, setHours] = useState<(typeof HOURS)[number]>(8);
  const [url, setUrl] = useState<string | null>(null);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [copied, setCopied] = useState<"live" | "point" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useBackToClose(true, onClose);

  const reload = useCallback(() => {
    listShareLinks(vehicleId)
      .then(setLinks)
      .catch((err: Error) => setError(err.message));
  }, [vehicleId]);
  useEffect(reload, [reload]);

  async function create() {
    setBusy(true);
    setError(null);
    setCopied(null);
    try {
      const link = await createShareLink(vehicleId, hours);
      // The secret goes after "#": a browser never sends that part to any server on its own.
      // The phone apps are open at another address than the one clients should see.
      setUrl(`${import.meta.env.VITE_SHARE_ORIGIN || window.location.origin}/segui#${link.token}`);
      reload();
    } catch (err) {
      setError((err as Error).message === "too_many_links" ? t("share.tooMany") : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    setError(null);
    try {
      await revokeShareLink(vehicleId, id);
      setUrl(null);
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function deliver(target: string, which: "live" | "point") {
    if (await send(target, t("detail.shareTitle", { name }))) setCopied(which);
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("share.title", { name })}
          onClick={(e) => e.stopPropagation()}
          className="styled-scrollbar max-h-[85vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:bg-[#111729]"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">{t("share.title", { name })}</h2>
            <button type="button" onClick={onClose} aria-label={t("common.close")} className="-m-1 rounded-full p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <section className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
              <Radio className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {t("share.live")}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t("share.liveHint")}</p>
            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t("share.duration")}>
              {HOURS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={hours === value}
                  onClick={() => setHours(value)}
                  className={`rounded-xl px-1 py-2 text-sm font-medium ${
                    hours === value ? "bg-slate-900 text-white dark:bg-blue-600" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                  }`}
                >
                  {t(HOUR_LABEL[value])}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void create()} disabled={busy} className="brand-button w-full rounded-xl px-3 py-2.5 text-sm font-medium disabled:opacity-50">
              {t("share.create")}
            </button>

            {url && (
              <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                <input
                  readOnly
                  value={url}
                  aria-label={t("share.live")}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0d1220] dark:text-slate-200"
                />
                <button type="button" onClick={() => void deliver(url, "live")} className={`${SECONDARY} w-full bg-white dark:bg-transparent`}>
                  {copied === "live" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {t(copied === "live" ? "detail.shareCopied" : "share.send")}
                </button>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t("share.once")}</p>
              </div>
            )}
            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          </section>

          {links.length > 0 && (
            <section>
              <p className="mb-1 text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">{t("share.open")}</p>
              <ul className="divide-y divide-slate-100 dark:divide-white/5">
                {links.map((link) => (
                  <li key={link.id} className="flex items-center justify-between gap-2 py-2 text-sm text-slate-700 dark:text-slate-200">
                    <span>{t("share.until", { when: formatDateTime(link.expiresAt, locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })}</span>
                    <button type="button" onClick={() => void cancel(link.id)} className="rounded-lg px-2 py-1 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                      {t("share.cancel")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {point && (
            <button type="button" onClick={() => void deliver(`https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`, "point")} className={`${SECONDARY} w-full`}>
              {copied === "point" ? <Check className="h-4 w-4" /> : <MapPin className="h-4 w-4" />}
              {t(copied === "point" ? "detail.shareCopied" : "share.point")}
              <Share2 className="h-3.5 w-3.5 opacity-50" />
            </button>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
