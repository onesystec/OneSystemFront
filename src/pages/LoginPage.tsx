import { Navigate } from "react-router-dom";
import { OneTrackLogin } from "../components/layout/OneTrackLogin";
import { useAuth } from "../context/AuthContext";
import { peekReturnTo } from "../lib/afterLogin";

import { EN_GMNL } from "../lib/gmnl";

export function LoginPage() {
  const { isAuthenticated } = useAuth();

  // The card handles the whole sign-in (password, code, first-time setup); once the session starts, this moves on by itself.
  // (or back to the consent page an app sent the person to: see afterLogin.ts)
  if (isAuthenticated) return <Navigate to={peekReturnTo() ?? "/"} replace />;
  // Dentro de GMNL no se entra con usuario y contraseña: si el pase no valió o caducó, se dice y basta.
  if (EN_GMNL) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        El acceso desde GMNL caducó o no es válido. Recarga la página de OneTrack en GMNL.
      </div>
    );
  }

  return <OneTrackLogin />;
}
