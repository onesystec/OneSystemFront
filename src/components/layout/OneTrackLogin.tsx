import { useTheme } from "../../context/ThemeContext";
import { useT } from "../../i18n";
import { LoginCard } from "./LoginCard";
import { SpaceBackdrop } from "./SpaceBackdrop";

/**
 * The OneTrack app's sign-in: OneTrack's own symbol and name above the form (a pane of the app's smoked glass over the living
 * backdrop, with radar rings behind the logo) and the signature of who made it at the foot. The backdrop follows the theme like the
 * app's: the Earth by day or at night, always in deep space; the sign-in card is the same smoked glass in both.
 */
export function OneTrackLogin() {
  const t = useT();
  const { theme } = useTheme();
  return (
    <main className="relative flex min-h-dvh flex-col items-center app-wallpaper overflow-hidden overflow-y-auto px-[8%] pt-[max(env(safe-area-inset-top),2rem)] pb-[max(env(safe-area-inset-bottom),1.25rem)] sm:px-6">
      {/* The same living scene as the app's: the Earth turning, its orbits and OneTrack's ship flying round it. */}
      <SpaceBackdrop layout="login" theme={theme} />
      <header className="login-sky relative z-[1] flex w-full max-w-md flex-col items-center pt-2 text-center sm:pt-6">
        <div className="relative flex h-32 w-32 items-center justify-center sm:h-40 sm:w-40">
          <span aria-hidden className="absolute inset-0 rounded-full border border-sky-300/25" />
          <span aria-hidden className="absolute -inset-5 rounded-full border border-sky-300/15" />
          <span aria-hidden className="absolute -inset-10 rounded-full border border-sky-300/10" />
          <img src="/logos/onetrack-symbol.png" alt="OneTrack" className="relative h-24 w-auto drop-shadow-[0_0_24px_rgba(56,189,248,0.55)] sm:h-28" />
        </div>
        <h2 className="mt-6 text-3xl font-bold tracking-tight text-white">
          One<span className="bg-gradient-to-r from-sky-400 to-violet-400 bg-clip-text text-transparent">Track</span>
        </h2>
        <p className="mt-1 text-sm text-sky-100/80">{t("login.onetrackTagline")}</p>
      </header>

      <div className="relative z-[1] flex w-full max-w-md flex-1 items-center py-6 sm:py-8">
        <div className="w-full">
          <LoginCard />
        </div>
      </div>

      <footer className="login-sky relative z-[1] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-sky-100/70">
        {/* A static page (public/privacy.html), not one of the app's: a plain link. Google Play wants it reachable from inside the app. */}
        <a href="/privacy" className="py-1 underline underline-offset-2 hover:text-white">
          {t("privacy.link")}
        </a>
        <span className="flex items-center gap-2">
          <img src="/logo.jpg" alt="" className="h-5 w-5 rounded object-cover" />
          <span>
            created by <span className="font-semibold tracking-wide text-white">ONE SYSTEC</span>
          </span>
        </span>
      </footer>
    </main>
  );
}
