import { NextRequest } from "next/server";
import { isMachineAuthorized } from "@/lib/auth";
import { followupCandidates } from "@/lib/waitlist";
import { ok, fail, errMsg } from "@/lib/http";

/** n8n Workflow 2 (Schedule Trigger) → lista de pacientes en riesgo alto + mensaje de seguimiento EVA/adherencia. */
export async function POST(req: NextRequest) {
  if (!isMachineAuthorized(req)) return fail("unauthorized", 401);
  try {
    const items = await followupCandidates();
    return ok({ count: items.length, with_telegram: items.filter((i) => i.telegram_chat_id).length, items });
  } catch (e) {
    return fail(errMsg(e));
  }
}
