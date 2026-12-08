import type { CurrentUser } from "./types";

/** Whether this account may show a vehicle to somebody outside it (the server decides again: this only hides the button). */
export function canShareLive(user: CurrentUser | null | undefined): boolean {
  if (!user || user.gmnl || (user.viewingAs && !user.managing)) return false;
  if (user.role === "owner" || user.role === "admin") return true;
  return user.role === "manager" && user.modules.includes("mapa");
}
