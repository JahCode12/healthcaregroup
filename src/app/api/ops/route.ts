import { q } from "@/lib/db";
import { liveBoxes } from "@/lib/analytics";
import { ok, fail, errMsg } from "@/lib/http";

export async function GET() {
  try {
    const [boxes, hitl, recoveries, waitlist, totals] = await Promise.all([
      liveBoxes(),
      q(
        `SELECT h.id, h.category, h.severity, h.reason, h.summary, h.proposed_action, h.status, h.created_at, h.conversation_id, h.n8n_notified,
                p.full_name, p.id AS patient_id, c.channel
         FROM hitl_escalations h LEFT JOIN patients p ON p.id=h.patient_id LEFT JOIN conversations c ON c.id=h.conversation_id
         WHERE h.is_eval=false AND (h.status='pendiente' OR h.resolved_at > now() - interval '30 minutes')
         ORDER BY (h.status='pendiente') DESC, CASE h.severity WHEN 'critica' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, h.created_at DESC LIMIT 20`,
      ),
      q(
        `SELECT r.id, r.branch_id, r.reason, r.revenue_recovered, r.match_score, r.match_explanation, r.triggered_via, r.created_at, p.full_name
         FROM waitlist_recoveries r LEFT JOIN waitlist_entries w ON w.id=r.waitlist_entry_id LEFT JOIN patients p ON p.id=w.patient_id
         WHERE r.triggered_via <> 'historico_seed' ORDER BY r.id DESC LIMIT 8`,
      ),
      q(`SELECT branch_id, specialty, count(*)::int n FROM waitlist_entries WHERE status='esperando' GROUP BY 1,2 ORDER BY 1,2`),
      q<{ live_total: number; live_n: number; hist_total: number }>(
        `SELECT COALESCE(sum(revenue_recovered) FILTER (WHERE triggered_via <> 'historico_seed'),0)::float live_total,
                count(*) FILTER (WHERE triggered_via <> 'historico_seed')::int live_n,
                COALESCE(sum(revenue_recovered) FILTER (WHERE triggered_via = 'historico_seed'),0)::float hist_total
         FROM waitlist_recoveries`,
      ),
    ]);
    return ok({ boxes, hitl, recoveries, waitlist, totals: totals[0] });
  } catch (e) {
    return fail(errMsg(e));
  }
}
