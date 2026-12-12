import { q } from "@/lib/db";
import { maskDni, maskName, maskPhone } from "@/lib/domain";
import { ok, fail, errMsg } from "@/lib/http";

/** Vistas de auditoría con minimización/enmascaramiento de datos personales (Ley 29733). */
export async function GET() {
  try {
    const [consents, auditRows, hitl, guardStats, equity, voice] = await Promise.all([
      q<Record<string, string>>(
        `SELECT c.id, c.channel, c.policy_version, c.scope, c.granted, c.evidence_text, c.created_at, p.full_name, p.dni, p.phone
         FROM consents_ley29733 c JOIN patients p ON p.id=c.patient_id
         ORDER BY (c.evidence_text NOT LIKE 'Consentimiento firmado en admisión%') DESC, c.id DESC LIMIT 40`,
      ),
      q<Record<string, string>>(
        `SELECT a.id, a.actor, a.action, a.channel, a.autonomy_level, a.human_intervention, a.policy_version, a.details, a.created_at, p.full_name
         FROM audit_logs a LEFT JOIN patients p ON p.id=a.patient_id ORDER BY a.id DESC LIMIT 60`,
      ),
      q(
        `SELECT h.id, h.category, h.severity, h.reason, h.status, h.resolved_by, h.resolved_via, h.resolution_note, h.created_at, h.resolved_at,
                EXTRACT(epoch FROM (h.resolved_at - h.created_at))::int AS resolution_seconds
         FROM hitl_escalations h WHERE h.is_eval=false ORDER BY h.id DESC LIMIT 30`,
      ),
      q(
        `SELECT name, count(*)::int n FROM agent_tool_traces WHERE kind IN ('guardrail','hitl') AND name NOT IN ('consent_gate_ley29733','postcheck_salida','precheck_clinico_etico')
         GROUP BY name ORDER BY n DESC`,
      ),
      q(
        `SELECT branch_id, count(*)::int recoveries, COALESCE(sum(revenue_recovered),0)::float revenue
         FROM waitlist_recoveries GROUP BY branch_id`,
      ),
      q<{ voice: number; image: number; text: number }>(
        `SELECT count(*) FILTER (WHERE modality='voice')::int voice, count(*) FILTER (WHERE modality='image')::int image, count(*) FILTER (WHERE modality='text')::int text
         FROM messages WHERE role='user'`,
      ),
    ]);
    return ok({
      consents: consents.map((c) => ({ ...c, full_name: maskName(c.full_name), dni: maskDni(c.dni), phone: maskPhone(c.phone) })),
      audit: auditRows.map((a) => ({ ...a, full_name: maskName(a.full_name) })),
      hitl,
      guardStats,
      equity,
      modality: voice[0],
    });
  } catch (e) {
    return fail(errMsg(e));
  }
}
