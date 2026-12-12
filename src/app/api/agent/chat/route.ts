import { NextRequest } from "next/server";
import { callN8n, n8nBase } from "@/lib/n8n";
import { handleWebPayload } from "@/lib/agent/web";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 120;

/**
 * Simulador Web → (opcional) n8n Workflow 1 [Webhook hcg-agent-web] → /api/agent/process.
 * Si n8n no responde, se procesa directo en Vercel (resiliencia para la demo en vivo).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const viaN8n = body.via_n8n !== false && Boolean(n8nBase());
    if (viaN8n) {
      const r = await callN8n("hcg-agent-web", body, 90_000);
      const data = r.data as Record<string, unknown> | undefined;
      if (r.ok && data && typeof data === "object" && "reply" in data) return ok({ ...data, routed_via: "n8n", n8n_ms: r.ms });
      const res = await handleWebPayload(body, "fallback_directo");
      return ok({ ...res, n8n_error: r.error ?? `status ${r.status}` });
    }
    return ok(await handleWebPayload(body, "directo"));
  } catch (e) {
    console.error(e);
    return fail(errMsg(e));
  }
}
