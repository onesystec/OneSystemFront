import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { Loader2, Search } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "../i18n";

export interface FoundPlace {
  lat: number;
  lng: number;
  /** The address as Google writes it. */
  label: string;
}

/** A box to type an address (or a company's name) and get where it is. Needs the Maps provider above it. */
export function AddressSearch({ onFound }: { onFound: (place: FoundPlace) => void }) {
  const { t, language } = useLanguage();
  const geocoding = useMapsLibrary("geocoding");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  async function search() {
    if (!geocoding || !text.trim() || busy) return;
    setBusy(true);
    setMissing(false);
    try {
      const { results } = await new geocoding.Geocoder().geocode({ address: text.trim(), region: "it", language });
      const found = results[0];
      if (!found) return setMissing(true);
      onFound({ lat: found.geometry.location.lat(), lng: found.geometry.location.lng(), label: found.formatted_address });
    } catch {
      setMissing(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMissing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
          enterKeyHint="search"
          placeholder={t("address.placeholder")}
          aria-label={t("address.placeholder")}
          className="field-input min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
        />
        <button
          type="button"
          onClick={() => void search()}
          disabled={!text.trim() || busy || !geocoding}
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-blue-600"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          {t("address.search")}
        </button>
      </div>
      {missing && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{t("address.notFound")}</p>}
    </div>
  );
}
