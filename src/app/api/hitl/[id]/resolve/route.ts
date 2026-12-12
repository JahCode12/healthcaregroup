import { NextRequest } from "next/server";
import { resolveEscalation, type HitlAction } from "@/lib/hitl";
import { ok, fail, errMsg } from "@/lib/http";

const ACTIONS: HitlAction[] = ["aprobar", "modificar", "intervenir", "derivar_urgencias", "reasignar_sede"];

export async function POST(req: NextRequest, ctx: RouteContext<"/api/hitl/[id]/resolve">) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    if (!ACTIONS.includes(body.action)) return fail("acción inválida", 400);
    return ok(await resolveEscalation(Number(id), body.action, body.note ?? null, body.by ?? "Coordinador Command Center", "command_center"));
  } catch (e) {
    return fail(errMsg(e));
  }
}
