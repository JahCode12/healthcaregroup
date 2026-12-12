import { hasDb, q } from "@/lib/db";
import { n8nHealth, n8nBase } from "@/lib/n8n";
import { hasTelegram, tgGetMe } from "@/lib/telegram";
import { getSetting } from "@/lib/audit";
import { ok } from "@/lib/http";

export async function GET() {
  const t0 = Date.now();
  let db: { status: string; ms?: number; kb_chunks?: number; error?: string } = { status: "not_configured" };
  let coordinator: string | null = null;
  if (hasDb()) {
    try {
      const r = await q<{ n: number }>(`SELECT count(*)::int n FROM knowledge_base_chunks`);
      db = { status: "connected", ms: Date.now() - t0, kb_chunks: r[0].n };
      coordinator = await getSetting("hitl_coordinator_chat_id");
    } catch (e) {
      db = { status: "error", error: (e as Error).message.slice(0, 120) };
    }
  }
  const [n8n, bot] = await Promise.all([n8nHealth(), hasTelegram() ? tgGetMe().catch(() => null) : Promise.resolve(null)]);
  return ok({
    db,
    openai: { status: process.env.OPENAI_API_KEY ? "configured" : "not_configured" },
    n8n: { ...n8n, base: n8nBase() ? n8nBase()!.replace(/^(https?:\/\/[^/]+).*/, "$1") : null },
    telegram: { status: bot ? "connected" : hasTelegram() ? "error" : "not_configured", username: bot?.username ?? null, coordinator_registered: Boolean(coordinator) },
    ts: new Date().toISOString(),
  });
}
