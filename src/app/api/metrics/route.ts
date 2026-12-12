import { branchKpis } from "@/lib/analytics";
import { ok, fail, errMsg } from "@/lib/http";

export async function GET() {
  try {
    return ok(await branchKpis());
  } catch (e) {
    return fail(errMsg(e));
  }
}
