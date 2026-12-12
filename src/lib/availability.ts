/**
 * Motor de agendamiento multisucursal de paquetes seriados.
 * Cruza en tiempo real: sede, terapeuta de la subespecialidad (horario + carga por hora) y box/equipamiento (capacidad).
 */
import { q } from "./db";
import { BOXES, THERAPISTS, THERAPIST_HOURLY_CAP, SPECIALTY_BOXES, BRANCHES } from "./seed";
import { DAY_PATTERNS, WINDOW_HOURS, addDays, limaParts, limaToUtc, limaTodayStart, DAY_NAMES, BRANCH_LABEL, type Specialty } from "./domain";

export interface AvailabilityRequest {
  specialty: Specialty;
  preferred_branch?: string;
  days_pattern?: string;
  window?: string; // manana | tarde | noche
  hour?: number;
  sessions: number;
  start_date?: string; // YYYY-MM-DD (Lima)
}

export interface SlotPlan {
  branch_id: string;
  branch: string;
  hour: number;
  days_pattern: string;
  dates: string[];
  therapist_id: string;
  therapist: string;
  box_type: string;
  feasible: boolean;
  conflicts: number;
}

type Load = { box: Map<string, number>; th: Map<string, number> };

async function loadOccupancy(from: Date, to: Date): Promise<Load> {
  const rows = await q<{ box_id: string; therapist_id: string; starts_at: string; n: number }>(
    `SELECT box_id, therapist_id, starts_at, count(*)::int AS n FROM appointments
     WHERE starts_at >= $1 AND starts_at < $2 AND status IN ('programada','completada')
     GROUP BY box_id, therapist_id, starts_at`,
    [from.toISOString(), to.toISOString()],
  );
  const box = new Map<string, number>();
  const th = new Map<string, number>();
  for (const r of rows) {
    const ts = new Date(r.starts_at).toISOString();
    box.set(r.box_id + ts, (box.get(r.box_id + ts) ?? 0) + r.n);
    th.set(r.therapist_id + ts, (th.get(r.therapist_id + ts) ?? 0) + r.n);
  }
  return { box, th };
}

function sessionDates(startDay: Date, pattern: string, n: number, hour: number): Date[] {
  const days = DAY_PATTERNS[pattern] ?? DAY_PATTERNS.LMV;
  const out: Date[] = [];
  let d = startDay;
  let guard = 0;
  while (out.length < n && guard++ < 200) {
    const lp = limaParts(addDays(d, 0.5));
    if (days.includes(lp.dow) && !(lp.dow === 6 && hour >= 14)) out.push(limaToUtc(lp.y, lp.m, lp.d, hour));
    d = addDays(d, 1);
  }
  return out;
}

function planFor(load: Load, branch: string, specialty: Specialty, hour: number, pattern: string, dates: Date[]): SlotPlan | null {
  const ths = THERAPISTS.filter((t) => t.branch_id === branch && t.specialty === specialty && hour >= t.start_hour && hour < t.end_hour);
  let best: SlotPlan | null = null;
  for (const t of ths) {
    let conflicts = 0;
    let boxType = SPECIALTY_BOXES[specialty][0];
    for (const at of dates) {
      const lp = limaParts(at);
      const ts = at.toISOString();
      const thOk = t.work_days.includes(lp.dow) && (load.th.get(t.id + ts) ?? 0) < THERAPIST_HOURLY_CAP[specialty];
      const box = SPECIALTY_BOXES[specialty]
        .flatMap((type) => BOXES.filter((b) => b.branch_id === branch && b.box_type === type))
        .find((b) => (load.box.get(b.id + ts) ?? 0) < b.capacity);
      if (!thOk || !box) conflicts++;
      else if (box) boxType = box.box_type;
    }
    const plan: SlotPlan = {
      branch_id: branch,
      branch: BRANCH_LABEL[branch],
      hour,
      days_pattern: pattern,
      dates: dates.map((d) => d.toISOString()),
      therapist_id: t.id,
      therapist: `${t.full_name} (${t.subspecialty})`,
      box_type: boxType,
      feasible: conflicts === 0,
      conflicts,
    };
    if (!best || plan.conflicts < best.conflicts) best = plan;
  }
  return best;
}

export async function checkMultisiteAvailability(req: AvailabilityRequest) {
  const pattern = req.days_pattern && DAY_PATTERNS[req.days_pattern] ? req.days_pattern : "LMV";
  const sessions = Math.max(1, Math.min(20, req.sessions || 10));
  const startDay = req.start_date
    ? limaToUtc(Number(req.start_date.slice(0, 4)), Number(req.start_date.slice(5, 7)), Number(req.start_date.slice(8, 10)), 0)
    : addDays(limaTodayStart(), 1);
  const load = await loadOccupancy(startDay, addDays(startDay, 70));
  const preferred = req.preferred_branch === "SJL" ? "SJL" : req.preferred_branch === "COMAS" ? "COMAS" : null;
  const branches = preferred ? [preferred, preferred === "COMAS" ? "SJL" : "COMAS"] : ["COMAS", "SJL"];
  const requestedHours = req.hour != null ? [req.hour] : WINDOW_HOURS[req.window ?? ""] ?? [8, 10, 15, 18];

  const options: SlotPlan[] = [];
  const saturation: Record<string, { requested_window_saturation_pct: number; feasible_at_requested: boolean }> = {};
  for (const branch of branches) {
    let tried = 0;
    let blocked = 0;
    for (const hour of requestedHours) {
      const plan = planFor(load, branch, req.specialty, hour, pattern, sessionDates(startDay, pattern, sessions, hour));
      if (!plan) continue;
      tried += plan.dates.length;
      blocked += plan.conflicts;
      if (plan.feasible) options.push(plan);
    }
    saturation[branch] = {
      requested_window_saturation_pct: tried ? Math.round((blocked / tried) * 100) : 100,
      feasible_at_requested: options.some((o) => o.branch_id === branch),
    };
  }
  // Alternativas: misma sede en horas vecinas si la preferida está saturada
  if (preferred && !saturation[preferred].feasible_at_requested) {
    const neighbors = [...new Set(requestedHours.flatMap((h) => [h - 1, h - 2, h + 1]))].filter((h) => h >= 7 && h <= 20 && !requestedHours.includes(h));
    for (const hour of neighbors) {
      const plan = planFor(load, preferred, req.specialty, hour, pattern, sessionDates(startDay, pattern, sessions, hour));
      if (plan?.feasible) options.push(plan);
    }
  }
  const ranked = options
    .sort((a, b) => {
      const pa = (a.branch_id === preferred ? 0 : 2) + (requestedHours.includes(a.hour) ? 0 : 1);
      const pb = (b.branch_id === preferred ? 0 : 2) + (requestedHours.includes(b.hour) ? 0 : 1);
      return pa - pb;
    })
    .slice(0, 4);
  return {
    request: { ...req, days_pattern: pattern, sessions },
    branch_saturation: saturation,
    options: ranked.map((o, i) => ({
      option_id: i + 1,
      branch_id: o.branch_id,
      branch: o.branch,
      route: BRANCHES.find((b) => b.id === o.branch_id)?.route_hint,
      schedule: `${pattern.split("").map((c) => c).join("-")} a las ${String(o.hour).padStart(2, "0")}:00`,
      hour: o.hour,
      days_pattern: o.days_pattern,
      first_session: o.dates[0],
      last_session: o.dates[o.dates.length - 1],
      first_days: o.dates.slice(0, 3).map((d) => {
        const lp = limaParts(new Date(d));
        return `${DAY_NAMES[lp.dow]} ${lp.d}/${lp.m}`;
      }),
      therapist: o.therapist,
      box_type: o.box_type,
    })),
    load_balancing_note:
      preferred && !saturation[preferred].feasible_at_requested
        ? `La sede preferida (${BRANCH_LABEL[preferred]}) está saturada en el horario pedido (${saturation[preferred].requested_window_saturation_pct}% de turnos sin cupo). Ofrecer horario alternativo o la otra sede si la ruta le conviene al paciente.`
        : null,
  };
}

/** Re-verifica y reserva las sesiones concretas (box + terapeuta) para un plan elegido. */
export async function allocateSessions(branch: string, specialty: Specialty, hour: number, pattern: string, sessions: number, startDate?: string) {
  const startDay = startDate
    ? limaToUtc(Number(startDate.slice(0, 4)), Number(startDate.slice(5, 7)), Number(startDate.slice(8, 10)), 0)
    : addDays(limaTodayStart(), 1);
  const dates = sessionDates(startDay, pattern, sessions, hour);
  const load = await loadOccupancy(startDay, addDays(startDay, 70));
  const out: { at: Date; box_id: string; therapist_id: string }[] = [];
  for (const at of dates) {
    const lp = limaParts(at);
    const ts = at.toISOString();
    const th = THERAPISTS.find(
      (t) =>
        t.branch_id === branch &&
        t.specialty === specialty &&
        t.work_days.includes(lp.dow) &&
        hour >= t.start_hour &&
        hour < t.end_hour &&
        (load.th.get(t.id + ts) ?? 0) < THERAPIST_HOURLY_CAP[specialty],
    );
    const box = SPECIALTY_BOXES[specialty]
      .flatMap((type) => BOXES.filter((b) => b.branch_id === branch && b.box_type === type))
      .find((b) => (load.box.get(b.id + ts) ?? 0) < b.capacity);
    if (!th || !box) return { ok: false as const, conflictAt: ts };
    out.push({ at, box_id: box.id, therapist_id: th.id });
  }
  return { ok: true as const, sessions: out };
}
