// Vista de solo lectura dentro de GMNL Logistic (apartado "OneTrack" de GMNL).
// GMNL abre https://<esta app>/gmnl#t=<pase firmado>&modo=claro|oscuro en un marco. El pase va después de "#", así no llega a los
// registros del servidor. Se cambia por un token de solo lectura (POST /auth/gmnl) y la app se ve sin su menú lateral ni la barra
// de abajo, con los módulos arriba y el modo día/noche de GMNL. El marco tiene su propio almacenamiento: no toca la sesión normal.
import { setSession } from "./auth";
import { setStoredTheme } from "./theme";

export const ORIGEN_GMNL = "https://gmnl-logistic.vercel.app";
const CLAVE = "onesystem.gmnl";

function leer(): boolean {
  try {
    return sessionStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

const llega = typeof window !== "undefined" && window.location.pathname === "/gmnl";
if (llega) {
  try {
    sessionStorage.setItem(CLAVE, "1");
  } catch {
    /* sin almacenamiento: vale para esta carga */
  }
}

/** true si esta pestaña es la vista de GMNL. */
export const EN_GMNL: boolean = llega || leer();

const pase = llega ? (window.location.hash.match(/[#&]t=([A-Za-z0-9_.-]+)/)?.[1] ?? null) : null;
const modo = window.location.hash.match(/[#&]modo=(claro|oscuro)/)?.[1];
if (EN_GMNL) {
  document.documentElement.dataset.gmnl = "1";
  if (modo) setStoredTheme(modo === "oscuro" ? "dark" : "light");
}

/** Cambia el pase por la sesión de solo lectura. Se llama antes de pintar la app. */
export async function arrancarGmnl(): Promise<void> {
  if (!pase) return;
  try {
    const res = await fetch(`${import.meta.env.VITE_API_URL}/auth/gmnl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pase }),
    });
    if (res.ok) {
      const { token } = (await res.json()) as { token: string };
      setSession({ token });
    }
  } catch {
    /* sin red: se ve el aviso de acceso caducado */
  } finally {
    window.history.replaceState({}, "", "/inicio");
  }
}

/** Modo que manda GMNL cuando se cambia allí (solo se aceptan mensajes de GMNL). */
export function modoDeMensaje(e: MessageEvent): "light" | "dark" | null {
  if (e.origin !== ORIGEN_GMNL) return null;
  const d = e.data as { tipo?: unknown; modo?: unknown } | null;
  if (!d || d.tipo !== "gmnl-modo") return null;
  return d.modo === "oscuro" ? "dark" : d.modo === "claro" ? "light" : null;
}
