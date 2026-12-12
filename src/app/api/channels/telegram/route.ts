import { NextRequest } from "next/server";
import { isMachineAuthorized } from "@/lib/auth";
import { processTurn } from "@/lib/agent/run";
import { tgDownloadFile } from "@/lib/telegram";
import { thumbFromBuffer, visionDataUrl } from "@/lib/media";
import { resolveEscalation, type HitlAction } from "@/lib/hitl";
import { setSetting, audit } from "@/lib/audit";
import { hasConsent } from "@/lib/agent/tools";
import { CONSENT_NOTICE } from "@/lib/agent/prompts";
import { q1 } from "@/lib/db";
import { ok, fail, errMsg } from "@/lib/http";

export const maxDuration = 120;

const plain = (s: string) => s.replace(/\*/g, "");

/**
 * Recibe el Update crudo de Telegram reenviado por n8n (Workflow 1) y devuelve { chat_id, reply_text } para que n8n responda.
 * Soporta: texto, nota de voz/audio (Whisper), foto o documento imagen (Vision), callback_query HITL y comandos.
 */
export async function POST(req: NextRequest) {
  if (!isMachineAuthorized(req)) return fail("unauthorized", 401);
  let errorChat: string | null = null;
  try {
    const update = await req.json();
    errorChat = String(update.message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? "") || null;
    // 1) Botones HITL del coordinador
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id);
      const [kind, id, action] = String(cq.data ?? "").split(":");
      if (kind !== "hitl") return ok({ chat_id: chatId, reply_text: "Acción no reconocida.", callback_query_id: cq.id });
      const by = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(" ") || "Coordinador";
      const res = await resolveEscalation(Number(id), action as HitlAction, action === "modificar" ? "Ajuste coordinado desde Telegram." : null, by, "telegram");
      const text = "alreadyResolved" in res ? `ℹ️ HITL #${id} ya estaba resuelto (${res.status}).` : `✅ HITL #${id} → ${res.status}. Mensaje enviado al paciente vía ${res.delivered.via}.`;
      return ok({ chat_id: chatId, reply_text: text, callback_query_id: cq.id, kind: "callback" });
    }
    const msg = update.message ?? update.edited_message;
    if (!msg) return ok({ skip: true });
    const chatId = String(msg.chat.id);
    const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ");
    const text: string | undefined = msg.text ?? msg.caption;

    // 2) Comandos
    if (text?.startsWith("/coordinador")) {
      const pin = text.split(/\s+/)[1];
      if (!process.env.HCG_COORDINATOR_PIN || pin !== process.env.HCG_COORDINATOR_PIN)
        return ok({ chat_id: chatId, reply_text: "PIN de coordinador inválido." });
      await setSetting("hitl_coordinator_chat_id", chatId);
      await audit({ actor: "coordinador", action: "registro_chat_coordinador_hitl", channel: "telegram", humanIntervention: true, details: { name } });
      return ok({ chat_id: chatId, reply_text: `✅ ${name}, este chat quedó registrado como Coordinador HITL de Healthcare Group. Aquí recibirás las alertas Nivel 2 con botones de acción.` });
    }
    if (text === "/id") return ok({ chat_id: chatId, reply_text: `Tu chat_id es ${chatId}` });
    if (text === "/start") {
      const p = await q1<{ id: string }>(`SELECT id FROM patients WHERE telegram_chat_id=$1`, [chatId]);
      if (p && (await hasConsent(p.id)))
        return ok({ chat_id: chatId, reply_text: `Hola de nuevo ${name} 👋 Soy el asistente de IA de Healthcare Group. ¿En qué te ayudo hoy? Puedes escribirme, enviarme una nota de voz o una foto de tu orden médica.` });
      if (!p) await q1(`INSERT INTO patients (full_name, channel, telegram_chat_id, is_demo_seed) VALUES ($1,'telegram',$2,false) RETURNING id`, [name || "Paciente Telegram", chatId]);
      return ok({ chat_id: chatId, reply_text: plain(CONSENT_NOTICE) });
    }

    // 3) Multimodal
    let audio = null;
    const voice = msg.voice ?? msg.audio;
    if (voice?.file_id) {
      const f = await tgDownloadFile(voice.file_id);
      audio = { buffer: f.buffer, mime: voice.mime_type ?? "audio/ogg", filename: f.path.split("/").pop() ?? "voz.ogg" };
    }
    let image = null;
    const photoId = msg.photo?.length ? msg.photo[msg.photo.length - 1].file_id : msg.document?.mime_type?.startsWith("image/") ? msg.document.file_id : null;
    if (photoId) {
      const f = await tgDownloadFile(photoId);
      image = { dataUrl: await visionDataUrl(f.buffer), thumbDataUrl: await thumbFromBuffer(f.buffer), ref: `telegram:${photoId.slice(0, 12)}` };
    }
    if (!text && !audio && !image) return ok({ chat_id: chatId, reply_text: "Puedo leer texto, notas de voz y fotos de tu orden médica 📄🎙️" });
    const r = await processTurn({ channel: "telegram", telegramChatId: chatId, telegramName: name, text: msg.text ?? msg.caption ?? null, audio, image, routedVia: "n8n_telegram" });
    return ok({
      chat_id: chatId,
      reply_text: plain(r.reply),
      autonomy_level: r.autonomyLevel,
      escalation_ids: r.escalationIds,
      transcript: r.transcript,
      conversation_id: r.conversationId,
      latency_ms: r.latencyMs,
    });
  } catch (e) {
    console.error(e);
    return ok({ chat_id: errorChat, reply_text: "⚠️ Tuve un problema técnico procesando tu mensaje. Un coordinador humano lo revisará. Intenta de nuevo en un momento.", error: errMsg(e) });
  }
}
