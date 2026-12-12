import { processTurn, type TurnResult } from "./run";
import { dataUrlToBuffer, thumbFromBuffer, visionDataUrl } from "../media";

export interface WebPayload {
  conversation_id?: string | null;
  patient_id?: string | null;
  text?: string | null;
  audio_base64?: string | null; // data URL
  image_base64?: string | null; // data URL
  image_ref?: string | null;
}

export async function handleWebPayload(body: WebPayload, routedVia: string) {
  let audio = null;
  if (body.audio_base64) {
    const { buffer, mime } = dataUrlToBuffer(body.audio_base64);
    const ext = mime.includes("webm") ? "webm" : mime.includes("ogg") ? "ogg" : mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("wav") ? "wav" : "webm";
    audio = { buffer, mime: mime.split(";")[0], filename: `nota.${ext}` };
  }
  let image = null;
  if (body.image_base64) {
    const { buffer } = dataUrlToBuffer(body.image_base64);
    image = { dataUrl: await visionDataUrl(buffer), thumbDataUrl: await thumbFromBuffer(buffer), ref: body.image_ref ?? "upload_web" };
  }
  const r = await processTurn({
    channel: "web",
    conversationId: body.conversation_id,
    patientId: body.patient_id,
    text: body.text,
    audio,
    image,
    routedVia,
  });
  return summarize(r, routedVia);
}

export function summarize(r: TurnResult, routedVia: string) {
  return {
    conversation_id: r.conversationId,
    patient_id: r.patientId,
    turn_id: r.turnId,
    reply: r.reply,
    autonomy_level: r.autonomyLevel,
    escalation_ids: r.escalationIds,
    tools: r.toolsCalledByModel,
    forced_actions: r.forcedActions,
    transcript: r.transcript,
    latency_ms: r.latencyMs,
    routed_via: routedVia,
  };
}
