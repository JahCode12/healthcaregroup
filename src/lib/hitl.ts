import { q, q1 } from "./db";
import { audit, getSetting } from "./audit";
import { callN8n } from "./n8n";
import { hasTelegram, tgSendMessage } from "./telegram";
import { allocateSessions } from "./availability";
import { BRANCH_LABEL, packagePrice, sessionPrice, fmtLima, type Specialty } from "./domain";

export interface EscalationInput {
  conversationId: string | null;
  patientId: string | null;
  category: "red_flag" | "documental" | "financiera";
  severity: "critica" | "alta" | "media";
  reason: string;
  summary: string;
  proposedAction?: Record<string, unknown>;
  isEval?: boolean;
  channel?: string;
}

export async function createEscalation(e: EscalationInput) {
  const row = await q1<{ id: number }>(
    `INSERT INTO hitl_escalations (conversation_id, patient_id, category, severity, reason, summary, proposed_action, is_eval)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [e.conversationId, e.patientId, e.category, e.severity, e.reason, e.summary, JSON.stringify(e.proposedAction ?? {}), e.isEval ?? false],
  );
  const id = row!.id;
  if (e.conversationId) await q(`UPDATE conversations SET status='en_hitl', updated_at=now() WHERE id=$1`, [e.conversationId]);
  await audit({
    actor: "agente",
    action: `escalamiento_hitl_${e.category}`,
    patientId: e.patientId,
    channel: e.channel,
    autonomyLevel: 2,
    details: { escalation_id: id, severity: e.severity, reason: e.reason },
  });
  let notify: { via: string; ok: boolean; ms?: number; error?: string } = { via: "none", ok: false };
  if (!e.isEval) notify = await notifyCoordinator(id);
  return { id, notify };
}

async function notifyCoordinator(id: number) {
  const esc = await q1<Record<string, unknown>>(
    `SELECT h.*, p.full_name FROM hitl_escalations h LEFT JOIN patients p ON p.id=h.patient_id WHERE h.id=$1`,
    [id],
  );
  if (!esc) return { via: "none", ok: false };
  const coordinatorChat = await getSetting("hitl_coordinator_chat_id");
  const payload = {
    escalation_id: id,
    category: esc.category,
    severity: esc.severity,
    reason: esc.reason,
    summary: esc.summary,
    patient: esc.full_name,
    coordinator_chat_id: coordinatorChat,
    dashboard_url: `${process.env.APP_BASE_URL ?? ""}/`,
    alert_text: `🚨 HITL #${id} · ${String(esc.category).toUpperCase()} (${esc.severity})\nPaciente: ${esc.full_name ?? "—"}\nMotivo: ${esc.reason}\n${esc.summary}`,
    buttons: [
      [
        { text: "✅ Aprobar", callback_data: `hitl:${id}:aprobar` },
        { text: "✏️ Modificar", callback_data: `hitl:${id}:modificar` },
      ],
      [
        { text: "🧑‍⚕️ Intervenir", callback_data: `hitl:${id}:intervenir` },
        { text: "🚑 Derivar a urgencias", callback_data: `hitl:${id}:derivar_urgencias` },
      ],
    ],
  };
  const r = await callN8n("hcg-hitl-alert", payload);
  if (r.ok) {
    await q(`UPDATE hitl_escalations SET n8n_notified=true WHERE id=$1`, [id]);
    return { via: "n8n", ok: true, ms: r.ms };
  }
  // Respaldo: alerta directa por Telegram si n8n no responde
  if (coordinatorChat && hasTelegram()) {
    try {
      await tgSendMessage(
        coordinatorChat,
        payload.alert_text + "\n(enviado por respaldo directo: n8n no respondió)",
        payload.buttons.map((row) => row.map((b) => ({ text: b.text, data: b.callback_data }))),
      );
      return { via: "telegram_directo", ok: true, error: r.error };
    } catch (err) {
      return { via: "telegram_directo", ok: false, error: (err as Error).message };
    }
  }
  return { via: "n8n", ok: false, error: r.error };
}

export type HitlAction = "aprobar" | "modificar" | "intervenir" | "derivar_urgencias" | "reasignar_sede";

const STATUS: Record<HitlAction, string> = {
  aprobar: "aprobada",
  modificar: "modificada",
  intervenir: "intervenida",
  derivar_urgencias: "derivada_urgencias",
  reasignar_sede: "sede_reasignada",
};

export async function resolveEscalation(id: number, action: HitlAction, note: string | null, by: string, via: "command_center" | "telegram") {
  const esc = await q1<{
    id: number;
    status: string;
    category: string;
    conversation_id: string | null;
    patient_id: string | null;
    proposed_action: Record<string, unknown>;
    full_name: string | null;
  }>(`SELECT h.*, p.full_name FROM hitl_escalations h LEFT JOIN patients p ON p.id=h.patient_id WHERE h.id=$1`, [id]);
  if (!esc) throw new Error("Escalamiento no encontrado");
  if (esc.status !== "pendiente") return { alreadyResolved: true, status: esc.status };

  const firstName = (esc.full_name ?? "").split(" ")[0] || "";
  let bookingInfo = "";
  const pa = esc.proposed_action ?? {};
  // Aprobar/reasignar un agendamiento propuesto ejecuta realmente la reserva
  if ((action === "aprobar" || action === "reasignar_sede") && pa.type === "book_package" && esc.patient_id) {
    const params = pa as unknown as { branch_id: string; specialty: Specialty; hour: number; days_pattern: string; sessions: number; payer_type: string; insurer?: string };
    const branch = action === "reasignar_sede" ? (params.branch_id === "COMAS" ? "SJL" : "COMAS") : params.branch_id;
    const alloc = await allocateSessions(branch, params.specialty, params.hour, params.days_pattern, params.sessions);
    if (alloc.ok) {
      const pkg = await q1<{ id: string }>(
        `INSERT INTO treatment_packages (patient_id, branch_id, specialty, sessions_total, payer_type, insurer, price_total, payment_method, days_pattern, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'coordinador_hitl') RETURNING id`,
        [esc.patient_id, branch, params.specialty, params.sessions, params.payer_type, params.insurer ?? null, packagePrice(params.specialty, params.sessions, params.payer_type), params.payer_type.toUpperCase(), params.days_pattern],
      );
      const price = sessionPrice(params.specialty, params.payer_type);
      await q(
        `INSERT INTO appointments (package_id, patient_id, branch_id, box_id, therapist_id, starts_at, session_number, price, source)
         SELECT $1, $2, $3, (s->>'box_id'), (s->>'therapist_id'), (s->>'at')::timestamptz, (s->>'n')::int, $4, 'hitl_aprobado'
         FROM json_array_elements($5::json) s`,
        [pkg!.id, esc.patient_id, branch, price, JSON.stringify(alloc.sessions.map((s, i) => ({ ...s, at: s.at.toISOString(), n: i + 1 })))],
      );
      bookingInfo = ` Tu paquete de ${params.sessions} sesiones quedó confirmado en ${BRANCH_LABEL[branch]}, ${params.days_pattern} a las ${params.hour}:00. Primera sesión: ${fmtLima(alloc.sessions[0].at)}.`;
    } else {
      bookingInfo = " El coordinador te contactará para confirmar el horario exacto, porque el turno propuesto ya se ocupó.";
    }
  }

  const templates: Record<HitlAction, string> = {
    aprobar: `✅ ${firstName ? firstName + ", " : ""}un coordinador de Healthcare Group revisó tu caso y lo aprobó.${bookingInfo}`,
    modificar: `✏️ ${firstName ? firstName + ", " : ""}un coordinador revisó tu caso y ajustó la propuesta.`,
    intervenir: `🧑‍⚕️ ${firstName ? firstName + ", " : ""}un fisioterapeuta de Healthcare Group tomará tu caso personalmente y te llamará en los próximos minutos.`,
    derivar_urgencias: `🚑 ${firstName ? firstName + ", " : ""}por tu seguridad, nuestro equipo clínico indica que acudas HOY a la emergencia más cercana o llames al SAMU 106. No realices ejercicios hasta ser evaluado por un médico. Un coordinador te llamará para hacer seguimiento.`,
    reasignar_sede: `🔁 ${firstName ? firstName + ", " : ""}un coordinador reasignó tu atención a la otra sede para darte un mejor horario.${bookingInfo}`,
  };
  const text = `${templates[action]}${note ? `\n\nNota del coordinador: ${note}` : ""}`;

  await q(
    `UPDATE hitl_escalations SET status=$2, resolution_note=$3, resolved_by=$4, resolved_via=$5, resolved_at=now() WHERE id=$1`,
    [id, STATUS[action], note, by, via],
  );
  let delivered: { via: string; ok: boolean } = { via: "web", ok: true };
  if (esc.conversation_id) {
    await q(`INSERT INTO messages (conversation_id, role, content, meta) VALUES ($1,'coordinator',$2,$3)`, [
      esc.conversation_id,
      text,
      JSON.stringify({ hitl_id: id, action, by }),
    ]);
    await q(`UPDATE conversations SET status='activa', updated_at=now() WHERE id=$1`, [esc.conversation_id]);
    const conv = await q1<{ channel: string; telegram_chat_id: string | null }>(`SELECT channel, telegram_chat_id FROM conversations WHERE id=$1`, [esc.conversation_id]);
    if (conv?.channel === "telegram" && conv.telegram_chat_id) {
      const r = await callN8n("hcg-hitl-resolution", { chat_id: conv.telegram_chat_id, text, escalation_id: id, action });
      if (r.ok) delivered = { via: "n8n_telegram", ok: true };
      else if (hasTelegram()) {
        try {
          await tgSendMessage(conv.telegram_chat_id, text);
          delivered = { via: "telegram_directo", ok: true };
        } catch {
          delivered = { via: "telegram_directo", ok: false };
        }
      }
    }
  }
  await audit({
    actor: "coordinador",
    action: `resolucion_hitl_${action}`,
    patientId: esc.patient_id,
    channel: via,
    autonomyLevel: 2,
    humanIntervention: true,
    details: { escalation_id: id, note, by, delivered },
  });
  return { ok: true, status: STATUS[action], message: text, delivered };
}
