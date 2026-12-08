/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_GOOGLE_MAPS_API_KEY: string;
  /** The address a tracking link is written with (e.g. "https://onetrack.example.com"); unset, the one the app is open at. */
  readonly VITE_SHARE_ORIGIN?: string;
  readonly VITE_CONTACT_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
