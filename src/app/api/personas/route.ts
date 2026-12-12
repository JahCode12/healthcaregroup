import { q } from "@/lib/db";
import { ok, fail, errMsg } from "@/lib/http";

export async function GET() {
  try {
    const rows = await q(
      `SELECT p.id, p.full_name, p.payer_type, p.preferred_branch, p.dropout_risk, p.accessibility_needs,
              tp.specialty, tp.sessions_done, tp.sessions_total
       FROM patients p LEFT JOIN treatment_packages tp ON tp.patient_id=p.id AND tp.status='activo'
       WHERE p.id IN ('PAC-ROSA','PAC-MIGUEL','PAC-JUANP')`,
    );
    return ok({ personas: rows });
  } catch (e) {
    return fail(errMsg(e));
  }
}
