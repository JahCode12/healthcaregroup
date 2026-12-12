import { NextRequest } from "next/server";
import { finishEvalRun } from "@/lib/eval";
import { ok, fail, errMsg } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const { run_id } = await req.json();
    return ok(await finishEvalRun(run_id));
  } catch (e) {
    return fail(errMsg(e));
  }
}
