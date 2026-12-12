import { createHmac, timingSafeEqual } from "node:crypto";

/** Sesión de administrador: cookie firmada con HMAC-SHA256 (sin estado en servidor). */
export const SESSION_COOKIE = "hcg_session";
export const SESSION_HOURS = 12;

function secret(): string {
  return process.env.HCG_SESSION_SECRET || process.env.HCG_SHARED_SECRET || "";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createSessionToken(user: string): string {
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  const payload = `${Buffer.from(user).toString("base64url")}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token || !secret()) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  if (!safeEqual(parts[2], sign(payload))) return false;
  return Number(parts[1]) > Date.now();
}

/** Compara credenciales en tiempo constante contra las variables de entorno. */
export function checkCredentials(user: string, password: string): boolean {
  const expectedUser = process.env.HCG_ADMIN_USER ?? "";
  const expectedPass = process.env.HCG_ADMIN_PASSWORD ?? "";
  if (!expectedUser || !expectedPass) return false;
  const okUser = safeEqual(user.trim().toUpperCase(), expectedUser.trim().toUpperCase());
  const okPass = safeEqual(password, expectedPass);
  return okUser && okPass;
}

/** Llamadas máquina a máquina (n8n) que ya se autentican con el secreto compartido. */
export function isMachineRequest(headerValue: string | null): boolean {
  const s = process.env.HCG_SHARED_SECRET ?? "";
  return Boolean(s && headerValue && safeEqual(headerValue, s));
}
