import { resetDemoScenario } from "@/lib/seed";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 30;

export async function POST() {
  try {
    return ok(await resetDemoScenario());
  } catch (e) {
    return fail(errMsg(e));
  }
}
