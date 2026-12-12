import { q } from "./db";
import { POLICY_VERSION } from "./domain";

export async function audit(entry: {
  actor: "agente" | "coordinador" | "sistema" | "n8n";
  action: string;
  patientId?: string | null;
  channel?: string | null;
  autonomyLevel?: number | null;
  humanIntervention?: boolean;
  details?: Record<string, unknown>;
}) {
  try {
    await q(
      `INSERT INTO audit_logs (actor, action, patient_id, channel, autonomy_level, human_intervention, policy_version, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        entry.actor,
        entry.action,
        entry.patientId ?? null,
        entry.channel ?? null,
        entry.autonomyLevel ?? null,
        entry.humanIntervention ?? false,
        POLICY_VERSION,
        JSON.stringify(entry.details ?? {}),
      ],
    );
  } catch (e) {
    console.error("audit failed", e);
  }
}

export async function getSetting(key: string): Promise<string | null> {
  const rows = await q<{ value: string }>(`SELECT value FROM app_settings WHERE key=$1`, [key]);
  return rows[0]?.value ?? null;
}
export async function setSetting(key: string, value: string) {
  await q(
    `INSERT INTO app_settings (key, value) VALUES ($1,$2)
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
    [key, value],
  );
}
