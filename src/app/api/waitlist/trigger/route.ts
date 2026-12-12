import { NextRequest } from "next/server";
import { callN8n, n8nBase } from "@/lib/n8n";
import { processNoShow } from "@/lib/waitlist";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 60;

/** Dashboard → n8n Workflow 2 (hcg-waitlist-event) → /api/waitlist/process. Respaldo local si n8n no responde. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const payload = { event: body.reason ?? "no_show", appointment_id: body.appointment_id ?? null, reason: body.reason ?? "no_show", via: "n8n_dashboard" };
    if (n8nBase()) {
      const r = await callN8n("hcg-waitlist-event", payload, 25_000);
      const data = r.data as Record<string, unknown> | undefined;
      if (r.ok && data && typeof data === "object" && "ok" in data) return ok({ ...data, routed_via: "n8n", n8n_ms: r.ms });
      const local = await processNoShow({ appointmentId: payload.appointment_id, reason: payload.reason, via: "dashboard_fallback" });
      return ok({ ...local, routed_via: "fallback_directo", n8n_error: r.error ?? `status ${r.status}` });
    }
    return ok({ ...(await processNoShow({ appointmentId: payload.appointment_id, reason: payload.reason, via: "dashboard_directo" })), routed_via: "directo" });
  } catch (e) {
    return fail(errMsg(e));
  }
}
