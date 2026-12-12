import type OpenAI from "openai";
import { sql } from "./db";
import { openai, MODELS } from "./openai";
import { audit } from "./audit";
import { branchKpis, occupancyByBoxType, peakHourSaturation } from "./analytics";
import { COPILOT_SYSTEM_PROMPT } from "./agent/prompts";

const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_branch_comparison",
      description: "KPIs comparativos Comas vs SJL: no-show (28 días), deserción en paquetes >=10 sesiones, mix de financiadores, lista de espera, ingresos recuperados por Smart Waitlist, ocupación por tipo de box (pasada y próxima semana), adherencia por especialidad, pacientes en riesgo alto y escalamientos HITL.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_capacity_bottlenecks",
      description: "Cuellos de botella: franjas horarias con mayor carga por sede y tipo de box para los próximos N días.",
      parameters: { type: "object", properties: { days_ahead: { type: "integer", minimum: 1, maximum: 21 } }, required: ["days_ahead"], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "run_readonly_sql",
      description:
        "Ejecuta una consulta SELECT de solo lectura (transacción READ ONLY, máx. 200 filas) sobre: branches, therapy_boxes(branch_id, box_type, capacity), therapists(branch_id, specialty, work_days, start_hour, end_hour), " +
        "treatment_packages(branch_id, specialty, sessions_total, sessions_done, payer_type, insurer, price_total, status, created_at), appointments(branch_id, box_id, therapist_id, starts_at, status, price, source, eva_pain), " +
        "waitlist_entries(branch_id, specialty, preferred_window, priority, status, created_at), waitlist_recoveries(branch_id, revenue_recovered, triggered_via, created_at), hitl_escalations(category, severity, status, created_at). " +
        "Usa zona 'America/Lima'. No consultes columnas personales (dni, phone, full_name).",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
    },
  },
];

async function runReadonly(query: string) {
  const clean = query.trim().replace(/;+\s*$/, "");
  if (!/^\s*(select|with)\b/i.test(clean) || /;/.test(clean)) return { error: "Solo se permite una única sentencia SELECT." };
  if (/\b(dni|phone|full_name|telegram_chat_id)\b/i.test(clean)) return { error: "Columnas personales no permitidas (minimización Ley 29733)." };
  const db = sql();
  const [rows] = await db.transaction([db.query(`SELECT * FROM (${clean}) t LIMIT 200`)], { readOnly: true });
  return { rows };
}

export async function askCopilot(question: string, history: { role: "user" | "assistant"; content: string }[] = []) {
  const t0 = Date.now();
  const traces: { name: string; input: unknown; output_preview: string; ms: number }[] = [];
  const msgs: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: COPILOT_SYSTEM_PROMPT },
    { role: "system", content: `Fecha actual (Lima): ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}` },
    ...history.slice(-6),
    { role: "user", content: question },
  ];
  let answer = "";
  for (let i = 0; i < 6; i++) {
    const res = await openai().chat.completions.create({ model: MODELS.reasoning, temperature: 0.2, messages: msgs, tools: TOOLS });
    const m = res.choices[0].message;
    msgs.push(m);
    if (!m.tool_calls?.length) {
      answer = m.content ?? "";
      break;
    }
    for (const call of m.tool_calls) {
      if (call.type !== "function") continue;
      const tt = Date.now();
      let out: unknown;
      try {
        const args = JSON.parse(call.function.arguments || "{}");
        if (call.function.name === "get_branch_comparison") out = await branchKpis();
        else if (call.function.name === "get_capacity_bottlenecks") {
          const now = new Date();
          const to = new Date(now.getTime() + Number(args.days_ahead ?? 7) * 86400_000).toISOString();
          out = { peak: await peakHourSaturation(now.toISOString(), to), occupancy: await occupancyByBoxType(now.toISOString(), to) };
        } else if (call.function.name === "run_readonly_sql") out = await runReadonly(String(args.query));
        else out = { error: "tool desconocida" };
        traces.push({ name: call.function.name, input: args, output_preview: JSON.stringify(out).slice(0, 400), ms: Date.now() - tt });
      } catch (e) {
        out = { error: (e as Error).message };
        traces.push({ name: call.function.name, input: call.function.arguments, output_preview: String((e as Error).message), ms: Date.now() - tt });
      }
      msgs.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(out).slice(0, 15000) });
    }
  }
  await audit({ actor: "agente", action: "copiloto_gerencial_consulta", channel: "dashboard", autonomyLevel: 3, details: { question: question.slice(0, 200), tools: traces.map((t) => t.name) } });
  return { answer, traces, ms: Date.now() - t0, model: MODELS.reasoning };
}

