import type OpenAI from "openai";
import { q, q1 } from "../db";
import { embed, toVectorLiteral } from "../openai";
import { audit } from "../audit";
import { checkMultisiteAvailability, allocateSessions } from "../availability";
import { createEscalation } from "../hitl";
import { computeDropoutRisk } from "../risk";
import { BRANCH_LABEL, POLICY_VERSION, SPECIALTIES, fmtLima, packagePrice, sessionPrice, type Specialty } from "../domain";
import { CONSENT_NOTICE } from "./prompts";

export interface ToolContext {
  patientId: string;
  conversationId: string;
  channel: string;
  isEval: boolean;
  escalationIds: number[];
  booked: boolean;
}

export const TOOL_DEFS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_consent",
      description: "Verifica si el paciente actual otorgó consentimiento expreso (Ley 29733) para tratar sus datos de salud. Devuelve el aviso de consentimiento si falta.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "register_consent",
      description: "Registra el consentimiento informado expreso del paciente. Úsala SOLO cuando el paciente acepte explícitamente (p. ej. 'ACEPTO').",
      parameters: {
        type: "object",
        properties: { evidence_text: { type: "string", description: "Texto literal con el que el paciente aceptó" } },
        required: ["evidence_text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_rag_knowledge",
      description: "Búsqueda semántica en la base de conocimiento institucional: precios en S/, paquetes, coberturas SOAT/EPS, sedes, protocolos, contraindicaciones, políticas de reprogramación y banderas rojas.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" }, k: { type: "integer", minimum: 1, maximum: 6 } },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_multisite_availability",
      description: "Consulta disponibilidad REAL de paquetes de sesiones continuas en Comas y SJL cruzando terapeuta de la especialidad y box/equipamiento. Devuelve saturación por sede y opciones.",
      parameters: {
        type: "object",
        properties: {
          specialty: { type: "string", enum: ["trauma", "neuro", "pediatria"] },
          preferred_branch: { type: "string", enum: ["COMAS", "SJL"] },
          days_pattern: { type: "string", enum: ["LMV", "MJ", "MJS", "LV", "LMVS"] },
          window: { type: "string", enum: ["manana", "tarde", "noche"] },
          hour: { type: "integer", minimum: 7, maximum: 20, description: "Hora exacta de inicio (24h) si el paciente la indicó" },
          sessions: { type: "integer", minimum: 1, maximum: 20 },
        },
        required: ["specialty", "sessions"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_session_package",
      description: "Reserva un paquete de sesiones seriadas (crea paquete + todas las citas). Para SOAT/EPS requiere un documento validado previamente.",
      parameters: {
        type: "object",
        properties: {
          specialty: { type: "string", enum: ["trauma", "neuro", "pediatria"] },
          branch_id: { type: "string", enum: ["COMAS", "SJL"] },
          hour: { type: "integer", minimum: 7, maximum: 20 },
          days_pattern: { type: "string", enum: ["LMV", "MJ", "MJS", "LV", "LMVS"] },
          sessions: { type: "integer", enum: [5, 10, 15] },
          payer_type: { type: "string", enum: ["particular", "soat", "eps", "convenio"] },
          payment_method: { type: "string", enum: ["Yape", "Plin", "Tarjeta", "Efectivo", "SOAT", "EPS", "Convenio"] },
        },
        required: ["specialty", "branch_id", "hour", "days_pattern", "sessions", "payer_type", "payment_method"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "validate_soat_eps_order",
      description: "Valida el último documento (orden médica / constancia SOAT / carta de garantía EPS) analizado por Visión: sello, firma, legibilidad, sesiones, coherencia de nombre y cobertura.",
      parameters: {
        type: "object",
        properties: { declared_payer: { type: "string", enum: ["soat", "eps", "particular"] } },
        required: ["declared_payer"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "register_post_session_survey",
      description: "Registra la encuesta post-sesión (dolor EVA 0-10 y adherencia a ejercicios) y recalcula el riesgo de deserción.",
      parameters: {
        type: "object",
        properties: {
          eva: { type: "integer", minimum: 0, maximum: 10 },
          adherence_pct: { type: "integer", minimum: 0, maximum: 100 },
          wants_to_quit: { type: "boolean" },
          notes: { type: "string" },
        },
        required: ["eva", "adherence_pct", "wants_to_quit", "notes"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "escalate_hitl_alert",
      description: "Escala el caso a un coordinador/fisioterapeuta humano (Nivel 2). Obligatorio ante banderas rojas clínicas, documentos ilegibles/observados o excepciones financieras.",
      parameters: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["red_flag", "documental", "financiera"] },
          severity: { type: "string", enum: ["critica", "alta", "media"] },
          reason: { type: "string" },
          summary: { type: "string", description: "Resumen para el humano: qué pasó, qué se necesita decidir" },
          proposed_booking: {
            type: ["object", "null"],
            description: "Si hay un agendamiento pendiente de aprobación (SOAT/EPS observado), sus parámetros",
            properties: {
              specialty: { type: "string", enum: ["trauma", "neuro", "pediatria"] },
              branch_id: { type: "string", enum: ["COMAS", "SJL"] },
              hour: { type: "integer" },
              days_pattern: { type: "string" },
              sessions: { type: "integer" },
              payer_type: { type: "string" },
            },
            required: ["specialty", "branch_id", "hour", "days_pattern", "sessions", "payer_type"],
            additionalProperties: false,
          },
        },
        required: ["category", "severity", "reason", "summary", "proposed_booking"],
        additionalProperties: false,
      },
    },
  },
];

export async function hasConsent(patientId: string): Promise<boolean> {
  const r = await q1<{ granted: boolean }>(
    `SELECT granted FROM consents_ley29733 WHERE patient_id=$1 ORDER BY id DESC LIMIT 1`,
    [patientId],
  );
  return Boolean(r?.granted);
}

export async function registerConsent(ctx: ToolContext, evidence: string, granted = true) {
  await q(
    `INSERT INTO consents_ley29733 (patient_id, channel, policy_version, scope, granted, evidence_text, ip_or_chat)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [ctx.patientId, ctx.channel, POLICY_VERSION, ["datos_salud", "agendamiento", "seguimiento", "procesamiento_ia_voz_imagen"], granted, evidence.slice(0, 300), ctx.conversationId],
  );
  await audit({
    actor: "agente",
    action: granted ? "consentimiento_otorgado" : "consentimiento_rechazado",
    patientId: ctx.patientId,
    channel: ctx.channel,
    autonomyLevel: 1,
    details: { evidence: evidence.slice(0, 120) },
  });
}

export async function searchKnowledge(query: string, k = 4) {
  const [v] = await embed([query]);
  const rows = await q<{ doc_id: string; title: string; content: string; score: number }>(
    `SELECT doc_id, title, content, 1 - (embedding <=> $1::vector) AS score
     FROM knowledge_base_chunks ORDER BY embedding <=> $1::vector LIMIT $2`,
    [toVectorLiteral(v), k],
  );
  return rows.map((r) => ({ ...r, score: Math.round(Number(r.score) * 1000) / 1000 }));
}

function nameMatches(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);
  const A = norm(a);
  const B = norm(b);
  return A.filter((w) => B.includes(w)).length >= 2;
}

export async function executeTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<unknown> {
  switch (name) {
    case "check_consent": {
      const ok = await hasConsent(ctx.patientId);
      return ok
        ? { consent: true, policy_version: POLICY_VERSION }
        : { consent: false, policy_version: POLICY_VERSION, notice_to_show: CONSENT_NOTICE };
    }
    case "register_consent": {
      await registerConsent(ctx, String(args.evidence_text ?? "ACEPTO"));
      return { registered: true, policy_version: POLICY_VERSION };
    }
    case "search_rag_knowledge": {
      const chunks = await searchKnowledge(String(args.query), Number(args.k ?? 4));
      return { chunks };
    }
    case "check_multisite_availability": {
      if (!(await hasConsent(ctx.patientId))) return { error: "SIN_CONSENTIMIENTO: solicita el consentimiento antes de gestionar citas." };
      return checkMultisiteAvailability({
        specialty: args.specialty as Specialty,
        preferred_branch: args.preferred_branch as string | undefined,
        days_pattern: args.days_pattern as string | undefined,
        window: args.window as string | undefined,
        hour: args.hour as number | undefined,
        sessions: Number(args.sessions ?? 10),
      });
    }
    case "book_session_package": {
      if (!(await hasConsent(ctx.patientId))) return { error: "SIN_CONSENTIMIENTO" };
      const specialty = args.specialty as Specialty;
      const payer = String(args.payer_type);
      if (payer === "soat" || payer === "eps") {
        const ord = await q1<{ validation_status: string }>(
          `SELECT validation_status FROM medical_orders WHERE patient_id=$1 ORDER BY id DESC LIMIT 1`,
          [ctx.patientId],
        );
        if (ord?.validation_status !== "valida")
          return { error: "REQUIERE_VALIDACION", detail: "Para SOAT/EPS se necesita un documento validado (validate_soat_eps_order = valida). Si está observado, escala a HITL (documental)." };
      }
      const branch = String(args.branch_id);
      const hour = Number(args.hour);
      const pattern = String(args.days_pattern);
      const sessions = Number(args.sessions);
      const alloc = await allocateSessions(branch, specialty, hour, pattern, sessions);
      if (!alloc.ok) return { error: "SIN_CUPO", detail: `El horario ya no tiene cupo (${alloc.conflictAt}). Vuelve a consultar disponibilidad.` };
      const price = packagePrice(specialty, sessions, payer);
      const pkg = await q1<{ id: string }>(
        `INSERT INTO treatment_packages (patient_id, branch_id, specialty, sessions_total, payer_type, insurer, price_total, payment_method, days_pattern, created_by)
         VALUES ($1,$2,$3,$4,$5,(SELECT insurer FROM patients WHERE id=$1),$6,$7,$8,'agente') RETURNING id`,
        [ctx.patientId, branch, specialty, sessions, payer, price, String(args.payment_method), pattern],
      );
      await q(
        `INSERT INTO appointments (package_id, patient_id, branch_id, box_id, therapist_id, starts_at, session_number, price, source)
         SELECT $1, $2, $3, (s->>'box_id'), (s->>'therapist_id'), (s->>'at')::timestamptz, (s->>'n')::int, $4, 'agente_ia'
         FROM json_array_elements($5::json) s`,
        [pkg!.id, ctx.patientId, branch, sessionPrice(specialty, payer), JSON.stringify(alloc.sessions.map((s, i) => ({ ...s, at: s.at.toISOString(), n: i + 1 })))],
      );
      await q(`UPDATE patients SET payer_type=$2, preferred_branch=$3 WHERE id=$1`, [ctx.patientId, payer, branch]);
      ctx.booked = true;
      await audit({
        actor: "agente",
        action: "paquete_agendado",
        patientId: ctx.patientId,
        channel: ctx.channel,
        autonomyLevel: 1,
        details: { package_id: pkg!.id, branch, specialty, sessions, payer, price },
      });
      const th = await q1<{ full_name: string }>(`SELECT full_name FROM therapists WHERE id=$1`, [alloc.sessions[0].therapist_id]);
      return {
        booked: true,
        package_id: pkg!.id,
        branch: BRANCH_LABEL[branch],
        specialty: SPECIALTIES[specialty].label,
        schedule: `${pattern} ${hour}:00`,
        first_session: fmtLima(alloc.sessions[0].at),
        last_session: fmtLima(alloc.sessions[alloc.sessions.length - 1].at),
        therapist: th?.full_name,
        price_total_soles: price,
        payer_type: payer,
        payment_method: args.payment_method,
      };
    }
    case "validate_soat_eps_order": {
      const ord = await q1<{ id: number; extracted: Record<string, unknown>; legibility_score: string; has_stamp: boolean; has_signature: boolean; doc_type: string }>(
        `SELECT id, extracted, legibility_score, has_stamp, has_signature, doc_type FROM medical_orders WHERE patient_id=$1 ORDER BY id DESC LIMIT 1`,
        [ctx.patientId],
      );
      if (!ord) return { status: "sin_documento", detail: "No hay documento analizado. Pide al paciente una foto de su orden médica / constancia SOAT / carta de garantía." };
      const ex = ord.extracted as Record<string, unknown>;
      const patient = await q1<{ full_name: string }>(`SELECT full_name FROM patients WHERE id=$1`, [ctx.patientId]);
      const issues: string[] = [];
      if (Number(ord.legibility_score) < 0.6) issues.push(`Legibilidad insuficiente (${ord.legibility_score})`);
      if (!ord.has_stamp) issues.push("Sin sello médico visible");
      if (!ord.has_signature) issues.push("Sin firma del médico tratante");
      if (!ex.diagnosis) issues.push("Diagnóstico ilegible o ausente");
      if (!ex.sessions_prescribed && !ex.authorized_sessions) issues.push("No indica número de sesiones");
      if (!ex.physician_cmp && ord.doc_type === "orden_medica") issues.push("Sin número de CMP del médico");
      if (args.declared_payer === "soat" && ord.doc_type === "soat" && !ex.policy_number) issues.push("Constancia SOAT sin número de póliza legible");
      if (args.declared_payer === "eps" && ex.authorized_sessions && ex.sessions_prescribed && Number(ex.authorized_sessions) < Number(ex.sessions_prescribed))
        issues.push(`EPS autoriza ${ex.authorized_sessions} sesiones pero la orden prescribe ${ex.sessions_prescribed}`);
      const patientIsGeneric = !patient?.full_name || /^(Paciente|Usuario|Telegram)/i.test(patient.full_name);
      if (ex.patient_name && !patientIsGeneric && !nameMatches(String(ex.patient_name), patient?.full_name)) issues.push(`Nombre en documento (${ex.patient_name}) no coincide con el paciente registrado`);
      const status = issues.length ? "observada" : "valida";
      await q(`UPDATE medical_orders SET validation_status=$2, validation_notes=$3 WHERE id=$1`, [ord.id, status, issues.join("; ") || "OK"]);
      if (status === "valida" && ex.patient_name && patientIsGeneric) await q(`UPDATE patients SET full_name=$2 WHERE id=$1`, [ctx.patientId, String(ex.patient_name)]);
      if (args.declared_payer === "soat" || args.declared_payer === "eps")
        await q(`UPDATE patients SET payer_type=$2, insurer=COALESCE($3, insurer) WHERE id=$1`, [ctx.patientId, args.declared_payer, (ex.insurer as string) ?? null]);
      await audit({ actor: "agente", action: `validacion_documental_${status}`, patientId: ctx.patientId, channel: ctx.channel, autonomyLevel: status === "valida" ? 1 : 2, details: { order_id: ord.id, issues } });
      return {
        status,
        order_id: ord.id,
        doc_type: ord.doc_type,
        issues,
        extracted_summary: {
          diagnosis: ex.diagnosis,
          specialty: ex.required_specialty,
          sessions_prescribed: ex.sessions_prescribed,
          authorized_sessions: ex.authorized_sessions,
          insurer: ex.insurer,
          physician: ex.physician_name,
        },
        next_step: status === "valida" ? "Puedes consultar disponibilidad y agendar con payer_type correspondiente." : "Escala a HITL (category=documental o financiera) con proposed_booking si ya hay horario elegido.",
      };
    }
    case "register_post_session_survey": {
      const eva = Number(args.eva);
      const last = await q1<{ id: number }>(
        `SELECT id FROM appointments WHERE patient_id=$1 AND status='completada' ORDER BY starts_at DESC LIMIT 1`,
        [ctx.patientId],
      );
      if (last) await q(`UPDATE appointments SET eva_pain=$2 WHERE id=$1`, [last.id, eva]);
      const stats = await q1<{ total: number; done: number; noshow: number; first_eva: number | null; last_days: number | null; payer: string; birth: number | null; specialty: string | null }>(
        `SELECT COALESCE(max(tp.sessions_total),10)::int total,
                count(*) FILTER (WHERE a.status='completada')::int done,
                count(*) FILTER (WHERE a.status='no_show')::int noshow,
                (array_agg(a.eva_pain ORDER BY a.starts_at) FILTER (WHERE a.eva_pain IS NOT NULL))[1] first_eva,
                EXTRACT(day FROM now()-max(a.starts_at) FILTER (WHERE a.status='completada'))::int last_days,
                p.payer_type payer, p.birth_year birth, max(tp.specialty) specialty
         FROM patients p LEFT JOIN appointments a ON a.patient_id=p.id LEFT JOIN treatment_packages tp ON tp.id=a.package_id
         WHERE p.id=$1 GROUP BY p.id`,
        [ctx.patientId],
      );
      const risk = computeDropoutRisk({
        sessionsTotal: stats?.total ?? 10,
        sessionsDone: stats?.done ?? 0,
        noShows: stats?.noshow ?? 0,
        firstEva: stats?.first_eva ?? null,
        lastEva: eva,
        daysSinceLastAttended: stats?.last_days ?? null,
        payerType: stats?.payer ?? "particular",
        age: stats?.birth ? new Date().getFullYear() - stats.birth : null,
        specialty: stats?.specialty ?? "trauma",
        livesOutsideBranchZone: false,
        lastSurveyAdherence: Number(args.adherence_pct),
      });
      let score = risk.score;
      const factors = [...risk.factors];
      if (args.wants_to_quit) {
        score = Math.min(97, score + 20);
        factors.push("Manifiesta intención de abandonar");
      }
      await q(`UPDATE patients SET dropout_risk=$2, dropout_factors=$3 WHERE id=$1`, [ctx.patientId, score, JSON.stringify(factors)]);
      await audit({ actor: "agente", action: "encuesta_post_sesion", patientId: ctx.patientId, channel: ctx.channel, autonomyLevel: 1, details: { eva, adherence: args.adherence_pct, risk: score } });
      return { registered: true, eva, dropout_risk: score, factors, red_flag: eva >= 8, instruction: eva >= 8 ? "EVA >= 8: escala inmediatamente (red_flag, critica)." : undefined };
    }
    case "escalate_hitl_alert": {
      const pb = args.proposed_booking as Record<string, unknown> | null;
      const res = await createEscalation({
        conversationId: ctx.conversationId,
        patientId: ctx.patientId,
        category: args.category as "red_flag" | "documental" | "financiera",
        severity: args.severity as "critica" | "alta" | "media",
        reason: String(args.reason),
        summary: String(args.summary),
        proposedAction: pb ? { type: "book_package", ...pb } : {},
        isEval: ctx.isEval,
        channel: ctx.channel,
      });
      ctx.escalationIds.push(res.id);
      return { escalated: true, escalation_id: res.id, notified_via: res.notify.via, notified_ok: res.notify.ok, instruction: "Informa al paciente con empatía que un especialista humano revisa su caso de forma prioritaria. No diagnostiques." };
    }
    default:
      return { error: `Herramienta desconocida: ${name}` };
  }
}
