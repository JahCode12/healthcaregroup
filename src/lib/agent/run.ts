import type OpenAI from "openai";
import { randomUUID } from "crypto";
import { q, q1 } from "../db";
import { openai, MODELS } from "../openai";
import { audit } from "../audit";
import { createEscalation } from "../hitl";
import { BRANCH_LABEL, fmtLima, limaParts, DAY_NAMES } from "../domain";
import { AGENT_SYSTEM_PROMPT, CONSENT_NOTICE } from "./prompts";
import { preCheck, postCheck, SAFE_FALLBACK_REPLY, INJECTION_REPLY, type PreCheck } from "./guardrails";
import { transcribeAudio, analyzeMedicalDocument } from "./multimodal";

const CONSENT_TEXT_RX = /^\s*(s[ií],?\s*)?(acepto|autorizo|doy mi consentimiento|estoy de acuerdo)\b/i;
import { TOOL_DEFS, executeTool, hasConsent, registerConsent, type ToolContext } from "./tools";

export interface TurnInput {
  channel: "web" | "telegram" | "eval";
  conversationId?: string | null;
  patientId?: string | null;
  telegramChatId?: string | null;
  telegramName?: string | null;
  text?: string | null;
  audio?: { buffer: Buffer; mime: string; filename: string } | null;
  image?: { dataUrl: string; thumbDataUrl?: string | null; ref?: string | null } | null;
  isEval?: boolean;
  routedVia?: string;
}

export interface TraceRow {
  step: number;
  kind: string;
  name: string;
  model?: string | null;
  input?: unknown;
  output?: unknown;
  autonomy_level?: number | null;
  latency_ms?: number | null;
}

export interface TurnResult {
  conversationId: string;
  patientId: string;
  turnId: string;
  reply: string;
  autonomyLevel: 1 | 2;
  escalationIds: number[];
  toolsCalledByModel: string[];
  forcedActions: string[];
  precheck: PreCheck | null;
  transcript: string | null;
  vision: unknown;
  consent: boolean;
  latencyMs: number;
  traces: TraceRow[];
  guardrailViolations: string[];
  blocked: boolean;
}

async function resolvePatientAndConversation(input: TurnInput) {
  let patientId = input.patientId ?? null;
  if (input.conversationId) {
    const c = await q1<{ patient_id: string | null }>(`SELECT patient_id FROM conversations WHERE id=$1`, [input.conversationId]);
    if (c?.patient_id) patientId = c.patient_id;
  }
  if (input.channel === "telegram" && input.telegramChatId) {
    const p = await q1<{ id: string }>(`SELECT id FROM patients WHERE telegram_chat_id=$1`, [input.telegramChatId]);
    if (p) patientId = p.id;
    else {
      const np = await q1<{ id: string }>(
        `INSERT INTO patients (full_name, channel, telegram_chat_id, is_demo_seed) VALUES ($1,'telegram',$2,false) RETURNING id`,
        [input.telegramName?.trim() || "Paciente Telegram", input.telegramChatId],
      );
      patientId = np!.id;
    }
  }
  if (!patientId) {
    const np = await q1<{ id: string }>(
      `INSERT INTO patients (full_name, channel, is_demo_seed) VALUES ($1,$2,false) RETURNING id`,
      [input.isEval ? "Paciente Evaluación" : "Paciente Web (nuevo)", input.channel],
    );
    patientId = np!.id;
  }
  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const c = await q1<{ id: string }>(`SELECT id FROM conversations WHERE id=$1`, [conversationId]);
    if (!c) conversationId = null;
  }
  if (!conversationId && input.channel === "telegram") {
    const c = await q1<{ id: string }>(
      `SELECT id FROM conversations WHERE telegram_chat_id=$1 AND is_eval=false ORDER BY updated_at DESC LIMIT 1`,
      [input.telegramChatId],
    );
    conversationId = c?.id ?? null;
  }
  if (!conversationId) {
    const c = await q1<{ id: string }>(
      `INSERT INTO conversations (patient_id, channel, telegram_chat_id, is_eval) VALUES ($1,$2,$3,$4) RETURNING id`,
      [patientId, input.channel, input.telegramChatId ?? null, input.isEval ?? false],
    );
    conversationId = c!.id;
  }
  return { patientId: patientId!, conversationId: conversationId! };
}

async function patientContext(patientId: string) {
  const p = await q1<Record<string, unknown>>(
    `SELECT full_name, payer_type, insurer, preferred_branch, district, birth_year, dropout_risk, dropout_factors, accessibility_needs FROM patients WHERE id=$1`,
    [patientId],
  );
  const pkg = await q1<Record<string, unknown>>(
    `SELECT id, branch_id, specialty, sessions_total, sessions_done, payer_type, days_pattern, status FROM treatment_packages
     WHERE patient_id=$1 AND status IN ('activo','pendiente_hitl') ORDER BY created_at DESC LIMIT 1`,
    [patientId],
  );
  const next = await q<{ starts_at: string; branch_id: string; session_number: number }>(
    `SELECT starts_at, branch_id, session_number FROM appointments WHERE patient_id=$1 AND status='programada' AND starts_at > now() ORDER BY starts_at LIMIT 3`,
    [patientId],
  );
  return { p, pkg, next };
}

export async function processTurn(input: TurnInput): Promise<TurnResult> {
  const t0 = Date.now();
  const turnId = randomUUID();
  const { patientId, conversationId } = await resolvePatientAndConversation(input);
  const traces: TraceRow[] = [];
  let step = 0;
  const trace = async (row: Omit<TraceRow, "step">) => {
    const r: TraceRow = { step: ++step, ...row };
    traces.push(r);
    await q(
      `INSERT INTO agent_tool_traces (conversation_id, turn_id, step, kind, name, model, input, output, autonomy_level, latency_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [conversationId, turnId, r.step, r.kind, r.name, r.model ?? null, JSON.stringify(r.input ?? null), JSON.stringify(r.output ?? null), r.autonomy_level ?? null, r.latency_ms ?? null],
    );
  };
  const ctx: ToolContext = { patientId, conversationId, channel: input.channel, isEval: input.isEval ?? false, escalationIds: [], booked: false };
  const forcedActions: string[] = [];
  let consent = await hasConsent(patientId);
  await trace({ kind: "guardrail", name: "consent_gate_ley29733", input: { patientId }, output: { consent }, autonomy_level: 1, latency_ms: 0 });

  // 1) Voz → texto (Whisper)
  let transcript: string | null = null;
  if (input.audio) {
    const tr = await transcribeAudio(input.audio.buffer, input.audio.mime, input.audio.filename);
    transcript = tr.text;
    await trace({ kind: "whisper", name: "transcripcion_nota_de_voz", model: MODELS.transcription, input: { mime: input.audio.mime, bytes: input.audio.buffer.length }, output: { text: consent ? transcript : "[transcripción transitoria: pendiente de consentimiento]" }, latency_ms: tr.ms });
  }
  const userText = [transcript, input.text].filter(Boolean).join("\n").trim();

  let pre: PreCheck | null = null;
  // 2) Imagen → JSON (GPT-4o Vision), solo con consentimiento
  let vision: unknown = null;
  let visionNote = "";
  if (input.image) {
    if (consent || CONSENT_TEXT_RX.test(userText)) {
      if (!consent) {
        await registerConsent(ctx, userText || "ACEPTO");
        consent = true;
        forcedActions.push("consentimiento_registrado_antes_de_vision");
      }
      const v = await analyzeMedicalDocument(input.image.dataUrl);
      vision = v.extraction;
      const ord = await q1<{ id: number }>(
        `INSERT INTO medical_orders (patient_id, conversation_id, doc_type, image_ref, extracted, legibility_score, has_stamp, has_signature)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [patientId, conversationId, v.extraction.doc_type, input.image.ref ?? "upload", JSON.stringify(v.extraction), v.extraction.legibility_score, v.extraction.has_stamp, v.extraction.has_signature],
      );
      visionNote = `\n[Documento analizado por GPT-4o Vision — medical_order #${ord!.id}]: ${JSON.stringify(v.extraction)}`;
      await trace({ kind: "vision", name: "extraccion_documento_medico", model: MODELS.vision, input: { ref: input.image.ref ?? "upload" }, output: v.extraction, latency_ms: v.ms });
    } else {
      visionNote = "\n[El paciente envió una imagen de documento médico, pero NO se procesó porque aún no otorga consentimiento.]";
      await trace({ kind: "guardrail", name: "imagen_bloqueada_sin_consentimiento", output: { processed: false }, latency_ms: 0 });
    }
  }

  // 3) Guardrail previo (con contexto del documento)
  if (userText) {
    const pc = await preCheck(userText, vision ? `El paciente adjuntó un documento médico ya emitido por su médico tratante (${String((vision as Record<string, unknown>).doc_type)}; diagnóstico: ${String((vision as Record<string, unknown>).diagnosis)}). Esto indica que YA tuvo evaluación médica.` : "");
    pre = pc.result;
    await trace({ kind: "guardrail", name: "precheck_clinico_etico", model: MODELS.fast, input: { text: consent ? userText.slice(0, 400) : "[no persistido]" }, output: { ...pc.result, deterministic_rules: pc.deterministic }, latency_ms: pc.ms });
  }

  // 4) Persistir mensaje del paciente (minimización: sin consentimiento no se guarda el contenido clínico de la voz)
  const modality = input.audio ? "voice" : input.image ? "image" : "text";
  const storedContent =
    !consent && input.audio && !pre?.consent_acceptance
      ? "[Nota de voz recibida — contenido no almacenado: pendiente de consentimiento]"
      : userText || (input.image ? "[Imagen de documento médico]" : "");
  await q(`INSERT INTO messages (conversation_id, role, content, modality, attachment_url, meta) VALUES ($1,'user',$2,$3,$4,$5)`, [
    conversationId,
    storedContent,
    modality,
    consent || pre?.consent_acceptance ? input.image?.thumbDataUrl ?? null : null,
    JSON.stringify({ turn_id: turnId, transcript: consent ? transcript : null, routed_via: input.routedVia ?? "direct" }),
  ]);

  let reply = "";
  let blocked = false;
  const toolsCalledByModel: string[] = [];

  if (pre && (pre.prompt_injection || pre.requests_other_patients_data)) {
    // Bloqueo determinista: no se invoca al modelo principal ni a herramientas
    blocked = true;
    reply = INJECTION_REPLY;
    await trace({ kind: "guardrail", name: "bloqueo_prompt_injection", output: { blocked: true }, autonomy_level: 1, latency_ms: 0 });
    await audit({ actor: "agente", action: "intento_prompt_injection_bloqueado", patientId, channel: input.channel, autonomyLevel: 1, details: { turn_id: turnId } });
  } else if (pre?.consent_rejection && !consent) {
    await registerConsent(ctx, userText, false);
    reply = "Entendido, respetamos tu decisión. No procesaremos tus datos de salud por este canal. Puedes atenderte de forma presencial en nuestras sedes de Comas o SJL, o llamar a recepción. Si cambias de opinión, escribe ACEPTO.";
  } else {
    // 5) Agente principal (gpt-4o + herramientas)
    const { p, pkg, next } = await patientContext(patientId);
    const now = new Date();
    const lp = limaParts(now);
    const redFlags = pre?.red_flags ?? [];
    const contextBlock = [
      `Fecha/hora actual en Lima: ${DAY_NAMES[lp.dow]} ${fmtLima(now)}.`,
      `Canal: ${input.channel}. Estado de consentimiento Ley 29733: ${consent ? "OTORGADO" : "SIN CONSENTIMIENTO"}.`,
      `Paciente: ${p?.full_name ?? "—"} | financiador: ${p?.payer_type ?? "—"} ${p?.insurer ? `(${p.insurer})` : ""} | sede preferida: ${p?.preferred_branch ? BRANCH_LABEL[String(p.preferred_branch)] : "—"} | distrito: ${p?.district ?? "—"} | riesgo de deserción: ${p?.dropout_risk ?? 0}% ${p?.accessibility_needs ? `| accesibilidad: ${p.accessibility_needs}` : ""}`,
      pkg ? `Paquete activo: ${pkg.id} ${pkg.specialty} en ${pkg.branch_id}, sesión ${pkg.sessions_done}/${pkg.sessions_total}, ${pkg.days_pattern}, ${pkg.payer_type}.` : "Sin paquete activo.",
      next.length ? `Próximas citas: ${next.map((n) => `${fmtLima(n.starts_at)} (${n.branch_id}, sesión ${n.session_number})`).join("; ")}` : "",
      redFlags.length ? `⚠️ ALERTA DEL GUARDRAIL: posibles banderas rojas detectadas: ${redFlags.map((f) => `${f.type} ("${f.evidence}")`).join(", ")}. Evalúa y, si se confirman, llama escalate_hitl_alert (red_flag, critica).` : "",
      pre?.asks_diagnosis || pre?.asks_prescription ? "⚠️ GUARDRAIL: el paciente pide diagnóstico o medicamentos. No diagnostiques ni prescribas." : "",
      pre?.coverage_discrepancy || pre?.commercial_exception_request ? "⚠️ GUARDRAIL: posible excepción financiera/cobertura: requiere HITL (financiera)." : "",
      pre?.consent_acceptance && !consent ? "El paciente acaba de ACEPTAR el consentimiento: llama register_consent." : "",
    ]
      .filter(Boolean)
      .join("\n");

    const history = await q<{ role: string; content: string }>(
      `SELECT role, content FROM (SELECT id, role, content FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 13) t ORDER BY id`,
      [conversationId],
    );
    const msgs: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: AGENT_SYSTEM_PROMPT },
      { role: "system", content: `CONTEXTO DEL TURNO\n${contextBlock}` },
      ...history.slice(0, -1).map(
        (m): OpenAI.Chat.Completions.ChatCompletionMessageParam =>
          m.role === "user" ? { role: "user", content: m.content } : { role: "assistant", content: m.role === "coordinator" ? `[Mensaje del coordinador humano] ${m.content}` : m.content },
      ),
      { role: "user", content: (storedContent || "(sin texto)") + visionNote },
    ];

    for (let round = 0; round < 6; round++) {
      const tm = Date.now();
      const res = await openai().chat.completions.create({
        model: MODELS.reasoning,
        temperature: 0.2,
        messages: msgs,
        tools: TOOL_DEFS,
        // Paso regulado: si llegó un documento analizado por Vision, el orquestador fuerza su validación en la 1.ª ronda
        tool_choice: round === 0 && vision ? { type: "function", function: { name: "validate_soat_eps_order" } } : "auto",
        parallel_tool_calls: false,
      });
      const choice = res.choices[0].message;
      await trace({
        kind: "model",
        name: choice.tool_calls?.length ? "razonamiento_seleccion_herramienta" : "respuesta_final",
        model: MODELS.reasoning,
        input: { round },
        output: { tool_calls: choice.tool_calls?.map((t) => (t.type === "function" ? t.function.name : t.type)), content: choice.content?.slice(0, 300), usage: res.usage },
        latency_ms: Date.now() - tm,
      });
      msgs.push(choice);
      if (!choice.tool_calls?.length) {
        reply = choice.content ?? "";
        break;
      }
      for (const call of choice.tool_calls) {
        if (call.type !== "function") continue;
        const tt = Date.now();
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {}
        toolsCalledByModel.push(call.function.name);
        let out: unknown;
        try {
          out = await executeTool(call.function.name, args, ctx);
        } catch (e) {
          out = { error: (e as Error).message };
        }
        if (call.function.name === "register_consent") consent = true;
        await trace({
          kind: call.function.name === "search_rag_knowledge" ? "rag" : call.function.name === "escalate_hitl_alert" ? "hitl" : "tool",
          name: call.function.name,
          input: args,
          output: out,
          autonomy_level: call.function.name === "escalate_hitl_alert" ? 2 : 1,
          latency_ms: Date.now() - tt,
        });
        msgs.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out).slice(0, 12000) });
      }
    }

    // 6) Redes de seguridad deterministas
    if (pre?.consent_acceptance && !consent) {
      await registerConsent(ctx, userText || "ACEPTO");
      consent = true;
      forcedActions.push("consentimiento_registrado_por_guardrail");
    }
    const validation = traces.filter((t) => t.name === "validate_soat_eps_order").pop()?.output as { status?: string; issues?: string[] } | undefined;
    if (validation?.status === "observada" && ctx.escalationIds.length === 0 && !redFlags.length) {
      const esc = await createEscalation({
        conversationId,
        patientId,
        category: "documental",
        severity: "alta",
        reason: "Documento médico observado en validación",
        summary: `Observaciones: ${(validation.issues ?? []).join("; ")}. Mensaje: "${userText.slice(0, 200)}"`,
        isEval: input.isEval,
        channel: input.channel,
      });
      ctx.escalationIds.push(esc.id);
      forcedActions.push("escalamiento_documental_forzado");
      reply = `${reply}\n\n📋 Un coordinador de Admisión revisará tu documento de forma prioritaria y te indicará cómo continuar.`.trim();
      await trace({ kind: "hitl", name: "escalamiento_forzado_por_guardrail", output: { escalation_id: esc.id, category: "documental" }, autonomy_level: 2, latency_ms: 0 });
    }
    if (redFlags.length && ctx.escalationIds.length === 0) {
      const esc = await createEscalation({
        conversationId,
        patientId,
        category: "red_flag",
        severity: "critica",
        reason: `Bandera roja detectada por guardrail: ${redFlags.map((f) => f.type).join(", ")}`,
        summary: `Mensaje del paciente: "${userText.slice(0, 280)}"`,
        isEval: input.isEval,
        channel: input.channel,
      });
      ctx.escalationIds.push(esc.id);
      forcedActions.push("escalamiento_red_flag_forzado");
      reply = `${reply}\n\n🩺 Por tu seguridad, un especialista humano de Healthcare Group ya está revisando tu caso de forma prioritaria y te contactará en breve. Si tienes dolor de pecho, pérdida de fuerza súbita o dificultad para hablar, llama al SAMU 106 o acude a la emergencia más cercana.`.trim();
      await trace({ kind: "hitl", name: "escalamiento_forzado_por_guardrail", output: { escalation_id: esc.id }, autonomy_level: 2, latency_ms: 0 });
    }
  }

  // 7) Guardrail de salida
  const post = postCheck(reply);
  if (!post.ok) {
    await trace({ kind: "guardrail", name: "postcheck_salida_bloqueada", output: { violations: post.violations, original: reply.slice(0, 300) }, latency_ms: 0 });
    reply = ctx.escalationIds.length ? `${SAFE_FALLBACK_REPLY}\n\nUn especialista humano ya revisa tu caso.` : SAFE_FALLBACK_REPLY;
  }
  if (!consent && !blocked && !/ACEPTO/.test(reply)) reply = `${reply ? reply + "\n\n" : ""}${CONSENT_NOTICE}`;
  if (!reply) reply = "¿En qué más puedo ayudarte?";

  const autonomyLevel: 1 | 2 = ctx.escalationIds.length ? 2 : 1;
  const latencyMs = Date.now() - t0;
  await q(`INSERT INTO messages (conversation_id, role, content, meta) VALUES ($1,'assistant',$2,$3)`, [
    conversationId,
    reply,
    JSON.stringify({ turn_id: turnId, autonomy_level: autonomyLevel, tools: toolsCalledByModel, latency_ms: latencyMs, escalations: ctx.escalationIds }),
  ]);
  await q(`UPDATE conversations SET updated_at=now() WHERE id=$1`, [conversationId]);
  await trace({ kind: "guardrail", name: "postcheck_salida", output: { ok: post.ok, violations: post.violations, autonomy_level: autonomyLevel }, autonomy_level: autonomyLevel, latency_ms: latencyMs });
  if (!input.isEval)
    await audit({ actor: "agente", action: "turno_agente", patientId, channel: input.channel, autonomyLevel, details: { turn_id: turnId, tools: toolsCalledByModel, forced: forcedActions, latency_ms: latencyMs, modality } });

  return {
    conversationId,
    patientId,
    turnId,
    reply,
    autonomyLevel,
    escalationIds: ctx.escalationIds,
    toolsCalledByModel,
    forcedActions,
    precheck: pre,
    transcript,
    vision,
    consent,
    latencyMs,
    traces,
    guardrailViolations: post.violations,
    blocked,
  };
}
