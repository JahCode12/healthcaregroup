import { startEvalRun } from "@/lib/eval";
import { ok, fail, errMsg } from "@/lib/http";

export async function POST() {
  try {
    return ok(await startEvalRun());
  } catch (e) {
    return fail(errMsg(e));
  }
}
