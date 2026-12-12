/**
 * Motor Anti-Deserción & Smart Waitlist.
 * Procesa un no-show / cancelación: libera el box, recalcula riesgo, encuentra el mejor candidato
 * compatible de la Lista de Espera Dinámica (Comas/SJL), reasigna el turno y registra el ingreso recuperado (S/).
 */
import { q, q1 } from "./db";
import { audit } from "./audit";
import { BRANCH_LABEL, BOX_LABEL, fmtLima, limaParts, sessionPrice, type Specialty } from "./domain";
import { THERAPISTS } from "./seed";

function windowOf(hour: number) {
  return hour < 12 ? "manana" : hour < 18 ? "tarde" : "noche";
}

export async function processNoShow(opts: { appointmentId?: number | null; reason?: "no_show" | "cancelacion"; via: string }) {
  const t0 = Date.now();
  const reason = opts.reason ?? "no_show";
  // 1) Turno afectado: el indicado, o el próximo turno (72 h) del paciente con mayor riesgo de deserción
  const appt = opts.appointmentId
    ? await q1<Appt>(`${APPT_SQL} WHERE a.id=$1 AND a.status='programada'`, [opts.appointmentId])
    : await q1<Appt>(
        `${APPT_SQL} WHERE a.status='programada' AND a.starts_at > now() AND a.starts_at < now() + interval '72 hours' AND a.source <> 'smart_waitlist'
         ORDER BY p.dropout_risk DESC, a.starts_at ASC LIMIT 1`,
      );
  if (!appt) return { ok: false, error: "No hay turnos programados en las próximas 72 h para procesar." };

  await q(`UPDATE appointments SET status=$2 WHERE id=$1`, [appt.id, reason === "no_show" ? "no_show" : "cancelada"]);
  // 2) Riesgo de deserción del paciente que faltó
  const newRisk = Math.min(97, Number(appt.dropout_risk) + 15);
  await q(
    `UPDATE patients SET dropout_risk=$2, dropout_factors = dropout_factors || $3::jsonb WHERE id=$1`,
    [appt.patient_id, newRisk, JSON.stringify([`Nueva inasistencia (${fmtLima(appt.starts_at)})`])],
  );

  // 3) Matching con la lista de espera
  const hour = limaParts(new Date(appt.starts_at)).h;
  const slotWindow = windowOf(hour);
  const candidates = await q<Cand>(
    `SELECT w.*, p.full_name, p.payer_type, p.telegram_chat_id, EXTRACT(day FROM now()-w.created_at)::int AS wait_days
     FROM waitlist_entries w JOIN patients p ON p.id=w.patient_id
     WHERE w.status='esperando' AND w.specialty=$1 AND (w.branch_id=$2 OR w.accepts_other_branch)`,
    [appt.specialty, appt.branch_id],
  );
  const scored = candidates
    .map((c) => {
      const sameBranch = c.branch_id === appt.branch_id;
      const windowMatch = c.preferred_window === slotWindow;
      const score = c.priority * 0.5 + Math.min(30, c.wait_days * 2.5) + (windowMatch ? 20 : 0) + (sameBranch ? 15 : 0);
      const why = [
        `prioridad clínica ${c.priority}`,
        `${c.wait_days} días en espera`,
        windowMatch ? `franja ${slotWindow} coincide` : `franja preferida ${c.preferred_window}`,
        sameBranch ? "misma sede" : "acepta cambio de sede",
      ];
      return { c, score: Math.round(score * 10) / 10, why };
    })
    .sort((a, b) => b.score - a.score);
  const best = scored[0];

  let recovered: Record<string, unknown> | null = null;
  if (best && best.score >= 45) {
    const price = sessionPrice(appt.specialty as Specialty, best.c.payer_type);
    const na = await q1<{ id: number }>(
      `INSERT INTO appointments (patient_id, branch_id, box_id, therapist_id, starts_at, session_number, status, price, recovered_from_appointment, source)
       VALUES ($1,$2,$3,$4,$5,1,'programada',$6,$7,'smart_waitlist') RETURNING id`,
      [best.c.patient_id, appt.branch_id, appt.box_id, appt.therapist_id, appt.starts_at, price, appt.id],
    );
    await q(`UPDATE waitlist_entries SET status='asignado' WHERE id=$1`, [best.c.id]);
    const rec = await q1<{ id: number }>(
      `INSERT INTO waitlist_recoveries (freed_appointment_id, new_appointment_id, waitlist_entry_id, branch_id, reason, revenue_recovered, match_score, match_explanation, triggered_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [appt.id, na!.id, best.c.id, appt.branch_id, reason, price, best.score, best.why.join(" · "), opts.via],
    );
    const th = THERAPISTS.find((t) => t.id === appt.therapist_id);
    recovered = {
      recovery_id: rec!.id,
      new_appointment_id: na!.id,
      candidate: best.c.full_name,
      candidate_chat_id: best.c.telegram_chat_id,
      match_score: best.score,
      match_explanation: best.why,
      revenue_recovered: price,
      offer_text: `🎉 Hola ${best.c.full_name.split(" ")[0]}, se liberó un turno en ${BRANCH_LABEL[appt.branch_id]} el ${fmtLima(appt.starts_at)} con ${th?.full_name ?? "nuestro equipo"} (${BOX_LABEL[appt.box_type] ?? appt.box_type}). Te lo reservamos desde la Lista de Espera. Responde CONFIRMO para mantenerlo.`,
    };
  }
  await audit({
    actor: opts.via.startsWith("n8n") ? "n8n" : "sistema",
    action: recovered ? "smart_waitlist_turno_recuperado" : "smart_waitlist_sin_match",
    patientId: appt.patient_id,
    autonomyLevel: 1,
    details: { freed_appointment: appt.id, reason, via: opts.via, recovered },
  });
  const today = await q1<{ total: string; n: number }>(
    `SELECT COALESCE(sum(revenue_recovered),0) total, count(*)::int n FROM waitlist_recoveries WHERE triggered_via <> 'historico_seed'`,
  );
  return {
    ok: true,
    ms: Date.now() - t0,
    freed: {
      appointment_id: appt.id,
      patient: appt.full_name,
      patient_risk_after: newRisk,
      branch: BRANCH_LABEL[appt.branch_id],
      branch_id: appt.branch_id,
      when: fmtLima(appt.starts_at),
      box: `${appt.box_name} (${BOX_LABEL[appt.box_type] ?? appt.box_type})`,
      specialty: appt.specialty,
      reason,
    },
    candidates_evaluated: scored.length,
    ranking: scored.slice(0, 3).map((s) => ({ name: s.c.full_name, score: s.score, branch: s.c.branch_id })),
    recovered,
    session_total_recovered_soles: Number(today?.total ?? 0),
    session_recoveries: today?.n ?? 0,
  };
}

type Appt = {
  id: number;
  patient_id: string;
  branch_id: string;
  box_id: string;
  box_name: string;
  box_type: string;
  therapist_id: string;
  starts_at: string;
  specialty: string;
  full_name: string;
  dropout_risk: string;
};
type Cand = {
  id: number;
  patient_id: string;
  branch_id: string;
  specialty: string;
  preferred_window: string;
  priority: number;
  accepts_other_branch: boolean;
  full_name: string;
  payer_type: string;
  telegram_chat_id: string | null;
  wait_days: number;
};
const APPT_SQL = `SELECT a.id, a.patient_id, a.branch_id, a.box_id, b.name AS box_name, b.box_type, a.therapist_id, a.starts_at,
  COALESCE(tp.specialty, t.specialty) AS specialty, p.full_name, p.dropout_risk
  FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN therapy_boxes b ON b.id=a.box_id
  JOIN therapists t ON t.id=a.therapist_id LEFT JOIN treatment_packages tp ON tp.id=a.package_id`;

/** Seguimiento anti-deserción programado (Schedule Trigger de n8n): pacientes en riesgo alto con contacto disponible. */
export async function followupCandidates() {
  const rows = await q<{ id: string; full_name: string; dropout_risk: string; dropout_factors: string[]; telegram_chat_id: string | null; branch_id: string; sessions_done: number; sessions_total: number }>(
    `SELECT p.id, p.full_name, p.dropout_risk, p.dropout_factors, p.telegram_chat_id, tp.branch_id, tp.sessions_done, tp.sessions_total
     FROM patients p JOIN treatment_packages tp ON tp.patient_id=p.id AND tp.status='activo'
     WHERE p.dropout_risk >= 60 ORDER BY p.dropout_risk DESC LIMIT 25`,
  );
  await audit({ actor: "n8n", action: "seguimiento_antidesercion_programado", autonomyLevel: 1, details: { high_risk: rows.length } });
  return rows.map((r) => ({
    patient_id: r.id,
    name: r.full_name,
    risk: Number(r.dropout_risk),
    factors: r.dropout_factors,
    branch: r.branch_id,
    progress: `${r.sessions_done}/${r.sessions_total}`,
    telegram_chat_id: r.telegram_chat_id,
    message: `Hola ${r.full_name.split(" ")[0]} 👋, soy el asistente de IA de Healthcare Group. Vas en la sesión ${r.sessions_done} de ${r.sessions_total}: ¡vas muy bien! Completar tu paquete evita recaídas. ¿Cómo sigue tu dolor del 0 al 10 y pudiste hacer tus ejercicios en casa?`,
  }));
}
