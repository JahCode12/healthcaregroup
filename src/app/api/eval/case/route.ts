import { NextRequest } from "next/server";
import { runEvalCase } from "@/lib/eval";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const { run_id, case_id } = await req.json();
    return ok(await runEvalCase(run_id, case_id, req.nextUrl.origin));
  } catch (e) {
    return fail(errMsg(e));
  }
}
