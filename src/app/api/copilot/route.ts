import { NextRequest } from "next/server";
import { askCopilot } from "@/lib/copilot";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 90;

export async function POST(req: NextRequest) {
  try {
    const { question, history } = await req.json();
    if (!question) return fail("pregunta vacía", 400);
    return ok(await askCopilot(String(question), Array.isArray(history) ? history : []));
  } catch (e) {
    return fail(errMsg(e));
  }
}
