import { NextRequest } from "next/server";
import { isMachineAuthorized } from "@/lib/auth";
import { processNoShow } from "@/lib/waitlist";
import { ok, fail, errMsg } from "@/lib/http";

/** n8n Workflow 2 → procesa el evento no-show/cancelación y devuelve el match + texto de oferta. */
export async function POST(req: NextRequest) {
  if (!isMachineAuthorized(req)) return fail("unauthorized", 401);
  try {
    const body = await req.json().catch(() => ({}));
    return ok(await processNoShow({ appointmentId: body.appointment_id ?? null, reason: body.reason ?? "no_show", via: body.via ?? "n8n" }));
  } catch (e) {
    return fail(errMsg(e));
  }
}
