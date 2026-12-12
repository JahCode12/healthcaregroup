import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isMachineRequest, verifySessionToken } from "@/lib/session";

// Rutas abiertas: la pantalla de acceso y sus endpoints.
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // n8n / Telegram: se autentican con x-hcg-secret (la ruta lo vuelve a validar).
  if (isMachineRequest(req.headers.get("x-hcg-secret"))) return NextResponse.next();

  const loggedIn = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);

  if (PUBLIC_PATHS.includes(pathname)) {
    if (loggedIn && pathname === "/login") return NextResponse.redirect(new URL("/", req.url));
    return NextResponse.next();
  }
  if (loggedIn) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "No autorizado: inicia sesión" }, { status: 401 });
  }
  const url = new URL("/login", req.url);
  if (pathname !== "/") url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Todo excepto archivos estáticos de Next, el favicon y las órdenes de ejemplo (ficticias),
  // que el Laboratorio descarga desde el servidor durante la evaluación.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sample-orders/).*)"],
};
