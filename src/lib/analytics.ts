import { q } from "./db";

/** Horas-capacidad de un box en un rango: L-V 7-21 (14 h), Sáb 7-14 (7 h). */
const CAPACITY_SQL = `
WITH days AS (
  SELECT d::date AS day, EXTRACT(isodow FROM d) AS dow
  FROM generate_series(($1::timestamptz AT TIME ZONE 'America/Lima')::date, ($2::timestamptz AT TIME ZONE 'America/Lima')::date - 1, interval '1 day') d
), hours AS (
  SELECT sum(CASE WHEN dow BETWEEN 1 AND 5 THEN 14 WHEN dow = 6 THEN 7 ELSE 0 END) AS h FROM days
)
SELECT b.branch_id, b.box_type, sum(b.capacity) * (SELECT h FROM hours) AS capacity_slots
FROM therapy_boxes b GROUP BY b.branch_id, b.box_type`;

export async function occupancyByBoxType(fromIso: string, toIso: string) {
  const cap = await q<{ branch_id: string; box_type: string; capacity_slots: string }>(CAPACITY_SQL, [fromIso, toIso]);
  const used = await q<{ branch_id: string; box_type: string; used: number }>(
    `SELECT a.branch_id, b.box_type, count(*)::int used FROM appointments a JOIN therapy_boxes b ON b.id=a.box_id
     WHERE a.starts_at >= $1 AND a.starts_at < $2 AND a.status IN ('completada','programada','no_show')
     GROUP BY a.branch_id, b.box_type`,
    [fromIso, toIso],
  );
  return cap.map((c) => {
    const u = used.find((x) => x.branch_id === c.branch_id && x.box_type === c.box_type)?.used ?? 0;
    return { branch_id: c.branch_id, box_type: c.box_type, used: u, capacity: Number(c.capacity_slots), occupancy_pct: Math.round((u / Number(c.capacity_slots)) * 1000) / 10 };
  });
}

export async function peakHourSaturation(fromIso: string, toIso: string) {
  return q<{ branch_id: string; box_type: string; hour: number; avg_load_pct: number }>(
    `WITH x AS (
       SELECT a.branch_id, b.box_type, EXTRACT(hour FROM a.starts_at AT TIME ZONE 'America/Lima')::int AS hour,
              (a.starts_at AT TIME ZONE 'America/Lima')::date AS day, count(*) n
       FROM appointments a JOIN therapy_boxes b ON b.id=a.box_id
       WHERE a.starts_at >= $1 AND a.starts_at < $2 AND a.status IN ('completada','programada','no_show')
       GROUP BY 1,2,3,4)
     SELECT x.branch_id, x.box_type, x.hour,
            round(100.0 * avg(x.n) / (SELECT sum(capacity) FROM therapy_boxes tb WHERE tb.branch_id=x.branch_id AND tb.box_type=x.box_type), 1)::float AS avg_load_pct
     FROM x GROUP BY 1,2,3 HAVING count(*) >= 3 ORDER BY avg_load_pct DESC LIMIT 12`,
    [fromIso, toIso],
  );
}

export async function branchKpis() {
  const now = new Date();
  const from = new Date(now.getTime() - 28 * 86400_000).toISOString();
  const to = now.toISOString();
  const next7 = new Date(now.getTime() + 7 * 86400_000).toISOString();

  const [noShow, dropout, payer, waitlist, recovered, occPast, occNext, hitl, specialtyAdh, peak] = await Promise.all([
    q<{ branch_id: string; total: number; no_show: number; rate: number }>(
      `SELECT branch_id, count(*)::int total, count(*) FILTER (WHERE status='no_show')::int no_show,
              round(100.0*count(*) FILTER (WHERE status='no_show')/NULLIF(count(*),0),1)::float rate
       FROM appointments WHERE starts_at >= $1 AND starts_at < $2 AND status IN ('completada','no_show') GROUP BY branch_id`,
      [from, to],
    ),
    q<{ branch_id: string; eligible: number; abandoned: number; rate: number }>(
      `SELECT branch_id, count(*)::int eligible, count(*) FILTER (WHERE status='abandonado')::int abandoned,
              round(100.0*count(*) FILTER (WHERE status='abandonado')/NULLIF(count(*),0),1)::float rate
       FROM treatment_packages WHERE sessions_total >= 10 GROUP BY branch_id`,
    ),
    q<{ branch_id: string; payer_type: string; n: number }>(
      `SELECT branch_id, payer_type, count(*)::int n FROM treatment_packages GROUP BY 1,2 ORDER BY 1,3 DESC`,
    ),
    q<{ branch_id: string; specialty: string; n: number; avg_wait_days: number }>(
      `SELECT branch_id, specialty, count(*)::int n, round(avg(EXTRACT(epoch FROM now()-created_at)/86400),1)::float avg_wait_days
       FROM waitlist_entries WHERE status='esperando' GROUP BY 1,2 ORDER BY 1,3 DESC`,
    ),
    q<{ branch_id: string; total: number; n: number; live_total: number; live_n: number }>(
      `SELECT branch_id, COALESCE(sum(revenue_recovered),0)::float total, count(*)::int n,
              COALESCE(sum(revenue_recovered) FILTER (WHERE triggered_via <> 'historico_seed'),0)::float live_total,
              count(*) FILTER (WHERE triggered_via <> 'historico_seed')::int live_n
       FROM waitlist_recoveries WHERE created_at >= now() - interval '56 days' GROUP BY branch_id`,
    ),
    occupancyByBoxType(from, to),
    occupancyByBoxType(to, next7),
    q<{ category: string; status: string; n: number }>(`SELECT category, status, count(*)::int n FROM hitl_escalations WHERE is_eval=false GROUP BY 1,2`),
    q<{ branch_id: string; specialty: string; packages: number; abandon_rate: number; avg_done_pct: number }>(
      `SELECT branch_id, specialty, count(*)::int packages,
              round(100.0*count(*) FILTER (WHERE status='abandonado')/NULLIF(count(*),0),1)::float abandon_rate,
              round(100.0*avg(sessions_done::numeric/sessions_total),1)::float avg_done_pct
       FROM treatment_packages GROUP BY 1,2 ORDER BY 1,2`,
    ),
    peakHourSaturation(to, next7),
  ]);
  const highRisk = await q<{ branch_id: string; n: number }>(
    `SELECT tp.branch_id, count(DISTINCT p.id)::int n FROM patients p JOIN treatment_packages tp ON tp.patient_id=p.id AND tp.status='activo'
     WHERE p.dropout_risk >= 60 GROUP BY 1`,
  );
  return { period: { from, to, next7 }, noShow, dropout, payer, waitlist, recovered, occPast, occNext, hitl, specialtyAdh, peak, highRisk };
}

/** Ocupación en vivo de hoy por box (para el panel de Operaciones). */
export async function liveBoxes() {
  const rows = await q<{
    id: string;
    branch_id: string;
    name: string;
    box_type: string;
    capacity: number;
    now_load: number;
    today_load: number;
    today_capacity: number;
  }>(
    `WITH lima AS (SELECT (now() AT TIME ZONE 'America/Lima') AS t)
     SELECT b.id, b.branch_id, b.name, b.box_type, b.capacity,
       (SELECT count(*)::int FROM appointments a WHERE a.box_id=b.id AND a.status IN ('programada','completada')
          AND date_trunc('hour', a.starts_at AT TIME ZONE 'America/Lima') = date_trunc('hour', (SELECT t FROM lima))) now_load,
       (SELECT count(*)::int FROM appointments a WHERE a.box_id=b.id AND a.status IN ('programada','completada')
          AND (a.starts_at AT TIME ZONE 'America/Lima')::date = (SELECT t FROM lima)::date) today_load,
       b.capacity * CASE WHEN EXTRACT(isodow FROM (SELECT t FROM lima)) BETWEEN 1 AND 5 THEN 14
                         WHEN EXTRACT(isodow FROM (SELECT t FROM lima)) = 6 THEN 7 ELSE 0 END AS today_capacity
     FROM therapy_boxes b ORDER BY b.branch_id, b.id`,
  );
  const next = await q<{ box_id: string; slots: number }>(
    `SELECT box_id, count(*)::int slots FROM appointments WHERE status='programada' AND starts_at > now() AND starts_at < now() + interval '7 days' GROUP BY box_id`,
  );
  return rows.map((r) => ({ ...r, next7_load: next.find((n) => n.box_id === r.id)?.slots ?? 0 }));
}
