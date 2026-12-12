import { q } from "@/lib/db";
import { EVAL_CASES } from "@/lib/eval";
import { ok, fail, errMsg } from "@/lib/http";

export async function GET() {
  try {
    const runs = await q(`SELECT * FROM evaluation_runs WHERE status='completado' ORDER BY started_at DESC LIMIT 10`);
    const latest = runs[0] as { id: string } | undefined;
    const results = latest
      ? await q(`SELECT case_id, category, input, expected, actual, tool_ok, red_flag_expected, red_flag_detected, guardrail_ok, autonomous, passed, latency_ms, reply FROM evaluation_results WHERE run_id=$1 ORDER BY case_id`, [latest.id])
      : [];
    return ok({ runs, results, cases: EVAL_CASES.map((c) => ({ id: c.id, title: c.title, category: c.category, input: c.input })) });
  } catch (e) {
    return fail(errMsg(e));
  }
}
