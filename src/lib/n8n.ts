/**
 * Puente Vercel → n8n. Llama a los Webhooks productivos de los workflows importados.
 * Si n8n no responde (timeout / caído) devuelve { ok:false } y el llamador ejecuta su respaldo local.
 */
export function n8nBase(): string | null {
  const b = process.env.N8N_WEBHOOK_BASE_URL;
  return b ? b.replace(/\/$/, "") : null;
}

export async function callN8n(
  path: string,
  payload: unknown,
  timeoutMs = 8000,
): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string; ms: number }> {
  const base = n8nBase();
  const t0 = Date.now();
  if (!base) return { ok: false, error: "N8N_WEBHOOK_BASE_URL no configurada", ms: 0 };
  try {
    const res = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-hcg-secret": process.env.HCG_SHARED_SECRET ?? "" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {}
    return { ok: res.ok, status: res.status, data, ms: Date.now() - t0, error: res.ok ? undefined : text.slice(0, 200) };
  } catch (e) {
    return { ok: false, error: (e as Error).message, ms: Date.now() - t0 };
  }
}

export async function n8nHealth() {
  const base = n8nBase();
  if (!base) return { status: "not_configured" as const, ms: 0 };
  const t0 = Date.now();
  try {
    const res = await fetch(`${base}/hcg-health`, { method: "GET", signal: AbortSignal.timeout(5000) });
    const ms = Date.now() - t0;
    if (!res.ok) return { status: "error" as const, ms, code: res.status };
    return { status: "connected" as const, ms };
  } catch (e) {
    return { status: "disconnected" as const, ms: Date.now() - t0, error: (e as Error).message };
  }
}
