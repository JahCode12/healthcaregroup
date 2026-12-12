import { NextRequest } from "next/server";
import { isMachineAuthorized } from "@/lib/auth";
import { handleWebPayload } from "@/lib/agent/web";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 120;

/** Endpoint máquina-a-máquina: n8n (Workflow 1, rama Webhook) invoca aquí el cerebro agéntico. */
export async function POST(req: NextRequest) {
  if (!isMachineAuthorized(req)) return fail("unauthorized", 401);
  try {
    const body = await req.json();
    return ok(await handleWebPayload(body, "n8n"));
  } catch (e) {
    console.error(e);
    return fail(errMsg(e));
  }
}
