import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_HOURS, checkCredentials, createSessionToken } from "@/lib/session";
import { audit } from "@/lib/audit";

export async function POST(req: Request) {
  let user = "";
  let password = "";
  try {
    const body = await req.json();
    user = String(body.user ?? "");
    password = String(body.password ?? "");
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  if (!checkCredentials(user, password)) {
    await new Promise((r) => setTimeout(r, 700)); // frena intentos por fuerza bruta
    await audit({ actor: "sistema", action: "login_fallido", channel: "web", details: { usuario: user.slice(0, 40) } });
    return NextResponse.json({ error: "Usuario o contraseña incorrectos" }, { status: 401 });
  }

  await audit({ actor: "sistema", action: "login_exitoso", channel: "web", humanIntervention: true, details: { usuario: user.trim().toUpperCase() } });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionToken(user.toUpperCase()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return res;
}
