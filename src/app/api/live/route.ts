import { NextRequest } from "next/server";
import { q } from "@/lib/db";
import { ok, fail, errMsg } from "@/lib/http";

/** Estado en vivo para la Arena: hilos recientes (Web + espejo Telegram), mensajes y trazas del agente. */
export async function GET(req: NextRequest) {
  try {
    const conv = req.nextUrl.searchParams.get("conversation_id");
    const conversations = await q(
      `SELECT c.id, c.channel, c.status, c.updated_at, p.full_name, p.id AS patient_id,
              (SELECT content FROM messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_message
       FROM conversations c LEFT JOIN patients p ON p.id=c.patient_id
       WHERE c.is_eval=false ORDER BY c.updated_at DESC LIMIT 12`,
    );
    let messages: unknown[] = [];
    let traces: unknown[] = [];
    if (conv) {
      messages = await q(
        `SELECT id, role, content, modality, attachment_url, meta, created_at FROM messages WHERE conversation_id=$1 ORDER BY id ASC LIMIT 200`,
        [conv],
      );
      traces = await q(
        `SELECT id, turn_id, step, kind, name, model, input, output, autonomy_level, latency_ms, created_at FROM agent_tool_traces
         WHERE conversation_id=$1 AND turn_id IN (SELECT turn_id FROM agent_tool_traces WHERE conversation_id=$1 GROUP BY turn_id ORDER BY max(id) DESC LIMIT 3)
         ORDER BY id ASC`,
        [conv],
      );
    }
    return ok({ conversations, messages, traces });
  } catch (e) {
    return fail(errMsg(e));
  }
}
