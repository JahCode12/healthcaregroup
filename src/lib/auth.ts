import { NextRequest } from "next/server";

/** Las llamadas máquina-a-máquina (n8n → Vercel) deben traer el secreto compartido. */
export function isMachineAuthorized(req: NextRequest): boolean {
  const secret = process.env.HCG_SHARED_SECRET;
  if (!secret) return false;
  return req.headers.get("x-hcg-secret") === secret;
}
