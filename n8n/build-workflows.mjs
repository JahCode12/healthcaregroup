/**
 * Genera los 3 workflows de n8n listos para importar (Import from File / pegar JSON).
 * Uso: node n8n/build-workflows.mjs https://tu-app.vercel.app <HCG_SHARED_SECRET>
 */
import { writeFileSync } from "fs";
import { randomUUID } from "crypto";

const APP = (process.argv[2] ?? "https://healthcaregroup.vercel.app").replace(/\/$/, "");
const SECRET = process.argv[3] ?? "REEMPLAZAR_SECRETO";
const TG = { telegramApi: { id: "REEMPLAZAR", name: "Telegram account" } };
const SETTINGS = { executionOrder: "v1", timezone: "America/Lima", saveManualExecutions: true };

const node = (name, type, typeVersion, position, parameters, extra = {}) => ({ id: randomUUID(), name, type, typeVersion, position, parameters, ...extra });
const http = (name, position, path, jsonBody, timeout = 115000) =>
  node(name, "n8n-nodes-base.httpRequest", 4.2, position, {
    method: "POST",
    url: `${APP}${path}`,
    sendHeaders: true,
    headerParameters: { parameters: [{ name: "x-hcg-secret", value: SECRET }] },
    sendBody: true,
    specifyBody: "json",
    jsonBody,
    options: { timeout },
  });
const cond = (id, left, op = "notEmpty") => ({
  conditions: {
    options: { caseSensitive: true, leftValue: "", typeValidation: "loose" },
    conditions: [{ id, leftValue: left, rightValue: "", operator: { type: "string", operation: op, singleValue: true } }],
    combinator: "and",
  },
  options: {},
});
const sticky = (content, position, width = 420, height = 260, color = 5) =>
  node(`Nota ${randomUUID().slice(0, 4)}`, "n8n-nodes-base.stickyNote", 1, position, { content, width, height, color });
const tgSend = (name, position, chatId, text, extraFields = {}) =>
  node(name, "n8n-nodes-base.telegram", 1.2, position, { chatId, text, additionalFields: { appendAttribution: false, ...extraFields } }, { credentials: TG, onError: "continueRegularOutput" });

// ───────────────────────── Workflow 1 ─────────────────────────
function wf1() {
  const trigger = node("Telegram Trigger", "n8n-nodes-base.telegramTrigger", 1.1, [0, 300], { updates: ["message", "callback_query"], additionalFields: {} }, { credentials: TG, webhookId: randomUUID() });
  const rule = (key, left) => ({ conditions: cond(randomUUID(), left).conditions, renameOutput: true, outputKey: key });
  const sw = node("Modalidad de entrada", "n8n-nodes-base.switch", 3.2, [240, 300], {
    rules: {
      values: [
        rule("Callback HITL (coordinador)", "={{ $json.callback_query?.data }}"),
        rule("Nota de voz → Whisper", "={{ $json.message?.voice?.file_id || $json.message?.audio?.file_id }}"),
        rule("Foto orden médica/SOAT → GPT-4o Vision", "={{ $json.message?.photo?.length ? 'foto' : ($json.message?.document?.mime_type?.startsWith('image/') ? 'doc' : '') }}"),
        rule("Texto", "={{ $json.message?.text }}"),
      ],
    },
    options: { fallbackOutput: "extra" },
  });
  const brain = http("Cerebro Agéntico (Vercel)", [560, 300], "/api/channels/telegram", "={{ JSON.stringify($('Telegram Trigger').item.json) }}");
  const hasChat = node("¿Hay respuesta?", "n8n-nodes-base.if", 2.2, [800, 300], cond(randomUUID(), "={{ $json.chat_id }}"));
  const isCb = node("¿Es callback HITL?", "n8n-nodes-base.if", 2.2, [1020, 220], cond(randomUUID(), "={{ $json.callback_query_id }}"));
  const answerCb = node(
    "Confirmar botón (answerCallbackQuery)",
    "n8n-nodes-base.telegram",
    1.2,
    [1260, 100],
    { resource: "callback", operation: "answerQuery", queryId: "={{ $json.callback_query_id }}", additionalFields: { text: "Decisión registrada ✅" } },
    { credentials: TG, onError: "continueRegularOutput" },
  );
  const replyCoord = tgSend("Responder al coordinador", [1480, 100], "={{ $('Cerebro Agéntico (Vercel)').item.json.chat_id }}", "={{ $('Cerebro Agéntico (Vercel)').item.json.reply_text }}");
  const reply = tgSend("Responder al paciente", [1260, 320], "={{ $json.chat_id }}", "={{ $json.reply_text }}");
  const sheets = node(
    "Espejo Google Sheets (opcional)",
    "n8n-nodes-base.googleSheets",
    4.5,
    [1480, 320],
    {
      operation: "append",
      documentId: { __rl: true, mode: "id", value: "REEMPLAZAR_ID_HOJA" },
      sheetName: { __rl: true, mode: "name", value: "Interacciones" },
      columns: {
        mappingMode: "defineBelow",
        value: {
          fecha: "={{ $now.setZone('America/Lima').toISO() }}",
          conversacion: "={{ $('Cerebro Agéntico (Vercel)').item.json.conversation_id }}",
          nivel_autonomia: "={{ $('Cerebro Agéntico (Vercel)').item.json.autonomy_level }}",
          escalamientos: "={{ ($('Cerebro Agéntico (Vercel)').item.json.escalation_ids || []).join(',') }}",
          latencia_ms: "={{ $('Cerebro Agéntico (Vercel)').item.json.latency_ms }}",
        },
        matchingColumns: [],
        schema: [],
      },
      options: {},
    },
    { disabled: true, onError: "continueRegularOutput" },
  );

  const web = node("Webhook Web (Vercel)", "n8n-nodes-base.webhook", 2, [0, 640], { httpMethod: "POST", path: "hcg-agent-web", responseMode: "responseNode", options: {} }, { webhookId: randomUUID() });
  const webBrain = http("Cerebro Agéntico Web (Vercel)", [300, 640], "/api/agent/process", "={{ JSON.stringify($json.body) }}");
  const webResp = node("Responder a la app", "n8n-nodes-base.respondToWebhook", 1.1, [580, 640], { respondWith: "firstIncomingItem", options: {} });

  const health = node("Health Check", "n8n-nodes-base.webhook", 2, [0, 880], { path: "hcg-health", responseMode: "responseNode", options: {} }, { webhookId: randomUUID() });
  const healthResp = node("Responder salud", "n8n-nodes-base.respondToWebhook", 1.1, [300, 880], {
    respondWith: "json",
    responseBody: '={{ { "status": "ok", "service": "HCG n8n", "ts": $now.toISO() } }}',
    options: {},
  });

  const notes = [
    sticky("## HCG — Agente Omnicanal\n**Entradas:** Telegram (texto, nota de voz, foto) y Webhook de la app Vercel.\nEl Switch etiqueta la modalidad y el nodo HTTP invoca el cerebro agéntico (gpt-4o + Whisper + GPT-4o Vision + RAG + 8 herramientas) que registra cada paso en `agent_tool_traces` de Neon.\n\n**Callbacks HITL:** los botones Aprobar/Modificar/Intervenir/Derivar del coordinador también entran por este trigger.", [-40, -40], 560, 300, 4),
    sticky("### Espejo opcional\nActiva el nodo de Google Sheets si tienes credencial creada. Está deshabilitado para no romper el flujo principal.", [1400, 460], 320, 160, 7),
  ];
  const c = (n, out = 0) => ({ node: n.name, type: "main", index: out });
  return {
    name: "HCG - Agente Omnicanal Telegram & Web Webhook",
    nodes: [trigger, sw, brain, hasChat, isCb, answerCb, replyCoord, reply, sheets, web, webBrain, webResp, health, healthResp, ...notes],
    connections: {
      [trigger.name]: { main: [[c(sw)]] },
      [sw.name]: { main: [[c(brain)], [c(brain)], [c(brain)], [c(brain)], [c(brain)]] },
      [brain.name]: { main: [[c(hasChat)]] },
      [hasChat.name]: { main: [[c(isCb)], []] },
      [isCb.name]: { main: [[c(answerCb)], [c(reply)]] },
      [answerCb.name]: { main: [[c(replyCoord)]] },
      [reply.name]: { main: [[c(sheets)]] },
      [web.name]: { main: [[c(webBrain)]] },
      [webBrain.name]: { main: [[c(webResp)]] },
      [health.name]: { main: [[c(healthResp)]] },
    },
    settings: SETTINGS,
    active: false,
  };
}

// ───────────────────────── Workflow 2 ─────────────────────────
function wf2() {
  const hook = node("Webhook No-show / Cancelación", "n8n-nodes-base.webhook", 2, [0, 200], { httpMethod: "POST", path: "hcg-waitlist-event", responseMode: "responseNode", options: {} }, { webhookId: randomUUID() });
  const proc = http("Procesar evento + Smart Waitlist (Vercel/Neon)", [280, 200], "/api/waitlist/process", "={{ JSON.stringify({ appointment_id: $json.body.appointment_id ?? null, reason: $json.body.reason ?? 'no_show', via: 'n8n_dashboard' }) }}", 30000);
  const resp = node("Responder al Dashboard", "n8n-nodes-base.respondToWebhook", 1.1, [560, 100], { respondWith: "firstIncomingItem", options: {} });
  const hasTg = node("¿Candidato tiene Telegram?", "n8n-nodes-base.if", 2.2, [560, 320], cond(randomUUID(), "={{ $json.recovered?.candidate_chat_id }}"));
  const offer = tgSend("Enviar oferta de turno", [820, 300], "={{ $json.recovered.candidate_chat_id }}", "={{ $json.recovered.offer_text }}");

  const sched = node("Schedule (09:00 y 18:00 Lima)", "n8n-nodes-base.scheduleTrigger", 1.2, [0, 560], { rule: { interval: [{ field: "cronExpression", expression: "0 9,18 * * 1-6" }] } });
  const follow = http("Recalcular riesgo de deserción (Vercel)", [280, 560], "/api/followup/run", "={{ JSON.stringify({ source: 'n8n_schedule' }) }}", 30000);
  const split = node("Pacientes en riesgo con Telegram", "n8n-nodes-base.code", 2, [560, 560], {
    jsCode: "return ($json.items || []).filter(i => i.telegram_chat_id).map(i => ({ json: i }));",
  });
  const fu = tgSend("Seguimiento EVA + adherencia", [820, 560], "={{ $json.telegram_chat_id }}", "={{ $json.message }}");
  const notes = [
    sticky("## HCG — Motor Anti-Deserción & Smart Waitlist\n1) **Webhook** disparado en vivo desde el Dashboard: marca no-show/cancelación, libera el box, sube el riesgo de deserción, busca el mejor match en la Lista de Espera (Comas/SJL), reasigna y registra el ingreso recuperado en S/.\n2) **Schedule**: seguimiento post-sesión (EVA 0-10 + adherencia) a pacientes con riesgo ≥ 60%.", [-40, -120], 560, 280, 4),
  ];
  const c = (n) => ({ node: n.name, type: "main", index: 0 });
  return {
    name: "HCG - Motor Anti-Deserción & Smart Waitlist",
    nodes: [hook, proc, resp, hasTg, offer, sched, follow, split, fu, ...notes],
    connections: {
      [hook.name]: { main: [[c(proc)]] },
      [proc.name]: { main: [[c(resp), c(hasTg)]] },
      [hasTg.name]: { main: [[c(offer)], []] },
      [sched.name]: { main: [[c(follow)]] },
      [follow.name]: { main: [[c(split)]] },
      [split.name]: { main: [[c(fu)]] },
    },
    settings: SETTINGS,
    active: false,
  };
}

// ───────────────────────── Workflow 3 ─────────────────────────
function wf3() {
  const alert = node("Webhook Alerta HITL (Nivel 2)", "n8n-nodes-base.webhook", 2, [0, 200], { httpMethod: "POST", path: "hcg-hitl-alert", responseMode: "responseNode", options: {} }, { webhookId: randomUUID() });
  const ack = node("ACK a Vercel", "n8n-nodes-base.respondToWebhook", 1.1, [280, 80], { respondWith: "json", responseBody: '={{ { "received": true, "escalation_id": $json.body.escalation_id } }}', options: {} });
  const hasCoord = node("¿Coordinador registrado?", "n8n-nodes-base.if", 2.2, [280, 300], cond(randomUUID(), "={{ $json.body.coordinator_chat_id }}"));
  const btn = (text, action) => ({ text, additionalFields: { callback_data: `=hitl:{{ $json.body.escalation_id }}:${action}` } });
  const send = node(
    "Alerta al coordinador con botones",
    "n8n-nodes-base.telegram",
    1.2,
    [560, 280],
    {
      chatId: "={{ $json.body.coordinator_chat_id }}",
      text: "={{ $json.body.alert_text }}\n\nAbrir Command Center: {{ $json.body.dashboard_url }}",
      replyMarkup: "inlineKeyboard",
      inlineKeyboard: {
        rows: [
          { row: { buttons: [btn("✅ Aprobar", "aprobar"), btn("✏️ Modificar", "modificar")] } },
          { row: { buttons: [btn("🧑‍⚕️ Intervenir", "intervenir"), btn("🚑 Derivar a urgencias", "derivar_urgencias")] } },
        ],
      },
      additionalFields: { appendAttribution: false },
    },
    { credentials: TG, onError: "continueRegularOutput" },
  );
  const res = node("Webhook Resolución HITL", "n8n-nodes-base.webhook", 2, [0, 560], { httpMethod: "POST", path: "hcg-hitl-resolution", responseMode: "responseNode", options: {} }, { webhookId: randomUUID() });
  const sendPat = tgSend("Mensaje final aprobado al paciente", [280, 560], "={{ $json.body.chat_id }}", "={{ $json.body.text }}");
  const resAck = node("Confirmar envío", "n8n-nodes-base.respondToWebhook", 1.1, [560, 560], { respondWith: "json", responseBody: '={{ { "sent": true, "message_id": $json.result?.message_id ?? null } }}', options: {} });
  const notes = [
    sticky("## HCG — Notificación y Callback Human-in-the-Loop\n**Alerta:** recibe escalamientos Nivel 2 (Banderas Rojas, SOAT/EPS, excepciones) y avisa al coordinador por Telegram con botones.\n**Callback:** los botones vuelven por el Telegram Trigger del Workflow 1 → Vercel resuelve y llama a **Resolución**, que entrega el mensaje final aprobado al paciente en su mismo hilo.", [-40, -140], 560, 260, 4),
  ];
  const c = (n) => ({ node: n.name, type: "main", index: 0 });
  return {
    name: "HCG - Notificación y Callback Human-in-the-Loop",
    nodes: [alert, ack, hasCoord, send, res, sendPat, resAck, ...notes],
    connections: {
      [alert.name]: { main: [[c(ack), c(hasCoord)]] },
      [hasCoord.name]: { main: [[c(send)], []] },
      [res.name]: { main: [[c(sendPat)]] },
      [sendPat.name]: { main: [[c(resAck)]] },
    },
    settings: SETTINGS,
    active: false,
  };
}

const out = [
  ["n8n/workflow-1-agente-omnicanal.json", wf1()],
  ["n8n/workflow-2-antidesercion-smart-waitlist.json", wf2()],
  ["n8n/workflow-3-hitl-notificacion-callback.json", wf3()],
];
for (const [file, wf] of out) writeFileSync(file, JSON.stringify(wf, null, 2));
console.log(`Workflows generados para ${APP}`);
