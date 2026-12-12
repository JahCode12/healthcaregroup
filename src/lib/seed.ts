/**
 * Generador del "Escenario Demoday": datos semilla hiperrealistas de Healthcare Group (Comas y SJL).
 * Determinista (PRNG con semilla fija) pero relativo a la fecha actual, para que la demo siempre esté "viva".
 * El reset se ejecuta en UNA transacción HTTP contra Neon (~1 s). No toca knowledge_base_chunks ni evaluation_runs.
 */
import { sql } from "./db";
import { computeDropoutRisk } from "./risk";
import {
  DAY_PATTERNS,
  POLICY_VERSION,
  addDays,
  limaParts,
  limaToUtc,
  sessionPrice,
  packagePrice,
  type Specialty,
} from "./domain";

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BRANCHES = [
  {
    id: "COMAS",
    name: "Sede Lima Norte — Comas",
    district: "Comas",
    address: "Av. Túpac Amaru cdra. 38, cruce con Av. Universitaria, Comas",
    route_hint: "Metropolitano Corredor Norte (paradero Belaúnde) / Av. Universitaria",
  },
  {
    id: "SJL",
    name: "Sede Lima Este — San Juan de Lurigancho",
    district: "San Juan de Lurigancho",
    address: "Av. Próceres de la Independencia 1820, SJL",
    route_hint: "Línea 1 del Metro (estación Los Jardines) / Pasamayito hacia Lima Norte",
  },
];

export const BOXES = [
  { id: "CMS-GYM1", branch_id: "COMAS", name: "Gimnasio Terapéutico A", box_type: "gimnasio", capacity: 3, equipment: "Paralelas, bicicletas estáticas, poleas, bandas elásticas" },
  { id: "CMS-GYM2", branch_id: "COMAS", name: "Gimnasio Terapéutico B", box_type: "gimnasio", capacity: 3, equipment: "Caminadora, step, balones suizos, propiocepción" },
  { id: "CMS-AF1", branch_id: "COMAS", name: "Box Agentes Físicos", box_type: "agentes_fisicos", capacity: 2, equipment: "Magnetoterapia, ultrasonido, TENS, compresas químicas" },
  { id: "CMS-NEU1", branch_id: "COMAS", name: "Box Neuro", box_type: "neuro", capacity: 2, equipment: "Plataforma de equilibrio, espejo terapéutico, FES" },
  { id: "CMS-PED1", branch_id: "COMAS", name: "Box Pediátrico", box_type: "pediatrico", capacity: 1, equipment: "Piscina de pelotas, integración sensorial, material de lenguaje" },
  { id: "SJL-GYM1", branch_id: "SJL", name: "Gimnasio Terapéutico", box_type: "gimnasio", capacity: 3, equipment: "Paralelas, bicicletas, poleas, caminadora" },
  { id: "SJL-AF1", branch_id: "SJL", name: "Box Agentes Físicos", box_type: "agentes_fisicos", capacity: 2, equipment: "Magnetoterapia, ultrasonido, TENS" },
  { id: "SJL-NEU1", branch_id: "SJL", name: "Box Neuro 1", box_type: "neuro", capacity: 2, equipment: "Paralelas, plataforma de equilibrio, FES" },
  { id: "SJL-NEU2", branch_id: "SJL", name: "Box Neuro 2", box_type: "neuro", capacity: 1, equipment: "Espejo terapéutico, rehabilitación facial, Parkinson" },
  { id: "SJL-PED1", branch_id: "SJL", name: "Box Pediátrico 1", box_type: "pediatrico", capacity: 1, equipment: "Estimulación temprana, integración sensorial" },
  { id: "SJL-PED2", branch_id: "SJL", name: "Box Pediátrico 2", box_type: "pediatrico", capacity: 1, equipment: "Terapia de lenguaje y ocupacional" },
];

export const THERAPISTS = [
  { id: "TF-C01", branch_id: "COMAS", full_name: "Lic. TM Carlos Huamán Rojas", ctmp: "CTMP 08741", specialty: "trauma", subspecialty: "Post-operatorio y deportiva", work_days: [1, 2, 3, 4, 5, 6], start_hour: 7, end_hour: 15 },
  { id: "TF-C02", branch_id: "COMAS", full_name: "Lic. TM Milagros Quispe Torres", ctmp: "CTMP 10235", specialty: "trauma", subspecialty: "Columna y terapia manual", work_days: [1, 2, 3, 4, 5], start_hour: 13, end_hour: 21 },
  { id: "TF-C03", branch_id: "COMAS", full_name: "Lic. TM Diego Ramos Alarcón", ctmp: "CTMP 11872", specialty: "trauma", subspecialty: "Post-fractura y SOAT", work_days: [1, 2, 3, 4, 5, 6], start_hour: 14, end_hour: 21 },
  { id: "TF-C04", branch_id: "COMAS", full_name: "Lic. TM Jorge Villanueva Ccori", ctmp: "CTMP 07518", specialty: "neuro", subspecialty: "Secuelas de ACV", work_days: [1, 2, 3, 4, 5], start_hour: 7, end_hour: 14 },
  { id: "TF-C05", branch_id: "COMAS", full_name: "Lic. TM Rosa Elena Pariona Soto", ctmp: "CTMP 12904", specialty: "pediatria", subspecialty: "Terapia de lenguaje", work_days: [1, 2, 3, 4, 5, 6], start_hour: 13, end_hour: 20 },
  { id: "TF-S01", branch_id: "SJL", full_name: "Lic. TM Katherine Mamani Flores", ctmp: "CTMP 09963", specialty: "trauma", subspecialty: "Post-operatorio de rodilla/cadera", work_days: [1, 2, 3, 4, 5, 6], start_hour: 7, end_hour: 15 },
  { id: "TF-S02", branch_id: "SJL", full_name: "Lic. TM Luis Alberto Chávez Inga", ctmp: "CTMP 11420", specialty: "trauma", subspecialty: "Columna y hombro", work_days: [1, 2, 3, 4, 5], start_hour: 14, end_hour: 21 },
  { id: "TF-S03", branch_id: "SJL", full_name: "Lic. TM Patricia Salazar Huerta", ctmp: "CTMP 08115", specialty: "neuro", subspecialty: "Parkinson y adulto mayor", work_days: [1, 2, 3, 4, 5, 6], start_hour: 7, end_hour: 15 },
  { id: "TF-S04", branch_id: "SJL", full_name: "Lic. TM Fernando Apaza Limachi", ctmp: "CTMP 10688", specialty: "neuro", subspecialty: "ACV y parálisis facial", work_days: [1, 2, 3, 4, 5], start_hour: 13, end_hour: 21 },
  { id: "TF-S05", branch_id: "SJL", full_name: "Lic. TM Sofía Cárdenas Vega", ctmp: "CTMP 13257", specialty: "pediatria", subspecialty: "Estimulación temprana y T.O.", work_days: [1, 2, 3, 4, 5, 6], start_hour: 14, end_hour: 20 },
];

export const THERAPIST_HOURLY_CAP: Record<string, number> = { trauma: 4, neuro: 2, pediatria: 1 };
export const SPECIALTY_BOXES: Record<string, string[]> = {
  trauma: ["gimnasio", "agentes_fisicos"],
  neuro: ["neuro"],
  pediatria: ["pediatrico"],
};

const FIRST_F = ["Rosa", "María", "Carmen", "Juana", "Lucía", "Milagros", "Gladys", "Elena", "Sonia", "Patricia", "Yolanda", "Katherine", "Flor", "Maribel", "Teresa", "Nelly", "Ana", "Rocío", "Silvia", "Gabriela"];
const FIRST_M = ["Juan", "José", "Luis", "Carlos", "Miguel", "Jorge", "Víctor", "Pedro", "César", "Raúl", "Wilmer", "Edwin", "Julio", "Fernando", "Alberto", "Hugo", "Marco", "Richard", "Manuel", "Andrés"];
const SURN = ["Quispe", "Mamani", "Huamán", "Flores", "Rojas", "Torres", "Chávez", "Ramos", "Castillo", "Vargas", "Mendoza", "Paredes", "Gutiérrez", "Ccori", "Condori", "Apaza", "Sánchez", "Díaz", "Espinoza", "Salazar", "Ticona", "Cahuana", "Llanos", "Inga", "Ñaupari", "Villanueva", "Cruz", "Huaranga"];
const DISTRICTS_N = ["Comas", "Comas", "Independencia", "Los Olivos", "Carabayllo", "Puente Piedra"];
const DISTRICTS_E = ["San Juan de Lurigancho", "San Juan de Lurigancho", "San Juan de Lurigancho", "El Agustino", "Santa Anita", "Lurigancho-Chosica"];
const EPS = ["Rímac EPS", "Pacífico EPS", "Mapfre EPS", "Sanitas EPS"];
const SOAT_CIAS = ["Rímac Seguros", "Pacífico Seguros", "La Positiva", "Interseguro", "Mapfre"];

type Row = Record<string, unknown>;

export function buildSeed(now = new Date()) {
  const rnd = mulberry32(29733);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const p = limaParts(now);
  const today = limaToUtc(p.y, p.m, p.d, 0);

  const patients: Row[] = [];
  const packages: Row[] = [];
  const appts: Row[] = [];
  const waitlist: Row[] = [];
  const consents: Row[] = [];
  const recoveries: Row[] = [];

  // Ocupación: box|ts -> n ; therapist|ts -> n
  const boxLoad = new Map<string, number>();
  const thLoad = new Map<string, number>();
  const tsKey = (d: Date) => d.toISOString();

  function findSlot(branch: string, specialty: string, at: Date, preferAlt = false) {
    const lp = limaParts(at);
    const ths = THERAPISTS.filter(
      (t) => t.branch_id === branch && t.specialty === specialty && t.work_days.includes(lp.dow) && lp.h >= t.start_hour && lp.h < t.end_hour,
    ).filter((t) => (thLoad.get(t.id + tsKey(at)) ?? 0) < THERAPIST_HOURLY_CAP[specialty]);
    if (!ths.length) return null;
    const types = [...SPECIALTY_BOXES[specialty]];
    if (preferAlt) types.reverse();
    for (const type of types) {
      const box = BOXES.find((b) => b.branch_id === branch && b.box_type === type && (boxLoad.get(b.id + tsKey(at)) ?? 0) < b.capacity);
      if (box) return { box, therapist: ths[0] };
    }
    return null;
  }
  function occupy(boxId: string, thId: string, at: Date) {
    boxLoad.set(boxId + tsKey(at), (boxLoad.get(boxId + tsKey(at)) ?? 0) + 1);
    thLoad.set(thId + tsKey(at), (thLoad.get(thId + tsKey(at)) ?? 0) + 1);
  }

  let pid = 0;
  let pkgId = 0;
  let apptSeq = 0; // id lógico temporal para recoveries históricos

  function newPatient(o: Partial<Row> & { branch: string }) {
    pid++;
    const female = rnd() < 0.56;
    const name =
      (o.full_name as string) ??
      `${female ? pick(FIRST_F) : pick(FIRST_M)} ${pick(SURN)} ${pick(SURN)}`;
    const id = (o.id as string) ?? `PAC-${String(pid).padStart(4, "0")}`;
    const birth = (o.birth_year as number) ?? 1950 + Math.floor(rnd() * 55);
    const local = rnd() < 0.85;
    const district =
      (o.district as string) ??
      (o.branch === "COMAS" ? (local ? pick(DISTRICTS_N) : pick(DISTRICTS_E)) : local ? pick(DISTRICTS_E) : pick(DISTRICTS_N));
    const row: Row = {
      id,
      full_name: name,
      dni: (o.dni as string) ?? String(10000000 + Math.floor(rnd() * 79999999)),
      phone: (o.phone as string) ?? `9${String(Math.floor(rnd() * 99999999)).padStart(8, "0")}`,
      birth_year: birth,
      district,
      preferred_branch: o.branch,
      payer_type: (o.payer_type as string) ?? "particular",
      insurer: (o.insurer as string) ?? null,
      channel: (o.channel as string) ?? pick(["recepcion", "recepcion", "web", "telegram"]),
      telegram_chat_id: null,
      accessibility_needs: (o.accessibility_needs as string) ?? null,
      dropout_risk: 0,
      dropout_factors: [],
      is_demo_seed: true,
      created_at: addDays(today, -70).toISOString(),
    };
    patients.push(row);
    consents.push({
      patient_id: id,
      channel: row.channel,
      policy_version: POLICY_VERSION,
      scope: ["datos_salud", "agendamiento", "seguimiento", "procesamiento_ia"],
      granted: true,
      evidence_text: "Consentimiento firmado en admisión (registro histórico de semilla)",
      ip_or_chat: "recepcion",
      created_at: addDays(today, -60).toISOString(),
    });
    return row;
  }

  /** Crea un paquete y sus sesiones respetando la capacidad real de boxes/terapeutas. */
  function newPackage(o: {
    patient: Row;
    branch: string;
    specialty: Specialty;
    sessions: number;
    pattern: string;
    hour: number;
    startOffsetDays: number;
    noShowRate: number;
    abandonAfter?: number | null;
    forceNoShowIdx?: number[];
    evaStart?: number;
  }) {
    pkgId++;
    const id = `PKG-${String(pkgId).padStart(4, "0")}`;
    const days = DAY_PATTERNS[o.pattern];
    const payer = o.patient.payer_type as string;
    let d = addDays(today, o.startOffsetDays);
    let n = 0;
    let done = 0;
    let noShows = 0;
    let firstEva: number | null = null;
    let lastEva: number | null = null;
    let lastAttended: Date | null = null;
    let eva = o.evaStart ?? 5 + Math.floor(rnd() * 4);
    const pkgAppts: Row[] = [];
    let guard = 0;
    while (n < o.sessions && guard++ < 120) {
      const dow = limaParts(addDays(d, 0.5)).dow;
      if (days.includes(dow)) {
        const lp = limaParts(addDays(d, 0.5));
        const at = limaToUtc(lp.y, lp.m, lp.d, o.hour);
        if (dow === 6 && o.hour >= 14) {
          d = addDays(d, 1);
          continue;
        }
        if (o.abandonAfter != null && n >= o.abandonAfter && at < now) break;
        const slot = findSlot(o.branch, o.specialty, at, rnd() < 0.3);
        if (slot) {
          n++;
          const past = at.getTime() + 3600_000 < now.getTime();
          let status = "programada";
          let evaPain: number | null = null;
          if (past) {
            const ns = o.forceNoShowIdx?.includes(n) ?? rnd() < o.noShowRate;
            if (ns) {
              status = "no_show";
              noShows++;
            } else {
              status = "completada";
              done++;
              eva = Math.max(1, Math.round(eva - 0.3 - rnd() * 0.7));
              evaPain = eva;
              if (firstEva === null) firstEva = Math.min(10, eva + 1);
              lastEva = eva;
              lastAttended = at;
            }
          }
          if (o.abandonAfter != null && n > o.abandonAfter && !past) break;
          occupy(slot.box.id, slot.therapist.id, at);
          apptSeq++;
          pkgAppts.push({
            _seq: apptSeq,
            package_id: id,
            patient_id: o.patient.id,
            branch_id: o.branch,
            box_id: slot.box.id,
            therapist_id: slot.therapist.id,
            starts_at: at.toISOString(),
            session_number: n,
            status,
            eva_pain: evaPain,
            price: sessionPrice(o.specialty, payer),
            source: "seed",
          });
        }
      }
      d = addDays(d, 1);
    }
    const allPast = pkgAppts.every((a) => a.status !== "programada");
    const status =
      o.abandonAfter != null && !pkgAppts.some((a) => a.status === "programada")
        ? "abandonado"
        : allPast && n >= o.sessions
          ? "completado"
          : "activo";
    packages.push({
      id,
      patient_id: o.patient.id,
      branch_id: o.branch,
      specialty: o.specialty,
      sessions_total: o.sessions,
      sessions_done: done,
      payer_type: payer,
      insurer: o.patient.insurer,
      price_total: packagePrice(o.specialty, o.sessions, payer),
      payment_method: payer === "particular" ? pick(["Yape", "Plin", "Tarjeta", "Yape", "Efectivo"]) : payer.toUpperCase(),
      days_pattern: o.pattern,
      status,
      created_by: "recepcion",
      created_at: addDays(today, o.startOffsetDays - 1).toISOString(),
    });
    appts.push(...pkgAppts);
    const age = new Date().getFullYear() - (o.patient.birth_year as number);
    const zoneN = DISTRICTS_N.includes(o.patient.district as string);
    const risk = computeDropoutRisk({
      sessionsTotal: o.sessions,
      sessionsDone: done,
      noShows,
      firstEva,
      lastEva,
      daysSinceLastAttended: lastAttended ? Math.floor((now.getTime() - (lastAttended as Date).getTime()) / 86400_000) : null,
      payerType: payer,
      age,
      specialty: o.specialty,
      livesOutsideBranchZone: o.branch === "COMAS" ? !zoneN : zoneN,
    });
    if (status === "activo") {
      o.patient.dropout_risk = risk.score;
      o.patient.dropout_factors = risk.factors;
    }
    return { id, appts: pkgAppts };
  }

  // ---------- 1) Pacientes protagonistas de la demo ----------
  const miguel = newPatient({ id: "PAC-MIGUEL", branch: "COMAS", full_name: "Miguel Ángel Torres Cueva", birth_year: 1984, district: "Carabayllo", payer_type: "particular", channel: "telegram" });
  newPackage({ patient: miguel, branch: "COMAS", specialty: "trauma", sessions: 10, pattern: "LMV", hour: 18, startOffsetDays: -16, noShowRate: 0, forceNoShowIdx: [5, 6], evaStart: 7 });

  const rosa = newPatient({ id: "PAC-ROSA", branch: "SJL", full_name: "Rosa Quispe Mamani", birth_year: 1958, district: "San Juan de Lurigancho", payer_type: "particular", accessibility_needs: "Hemiparesia derecha post-ACV: prefiere notas de voz", channel: "telegram" });
  newPackage({ patient: rosa, branch: "SJL", specialty: "neuro", sessions: 10, pattern: "LMV", hour: 9, startOffsetDays: -11, noShowRate: 0, forceNoShowIdx: [4], evaStart: 7 });

  const juan = newPatient({ id: "PAC-JUANP", branch: "COMAS", full_name: "Juan Pablo Ccori Huaranga", birth_year: 1991, district: "Comas", payer_type: "soat", insurer: "Pacífico Seguros", channel: "web" });
  newPackage({ patient: juan, branch: "COMAS", specialty: "trauma", sessions: 15, pattern: "LMV", hour: 19, startOffsetDays: -9, noShowRate: 0.05, evaStart: 8 });

  // ---------- 2) Saturación real: Comas Traumatología L-M-V 18:00-20:00 (horario post-laboral) ----------
  for (let i = 0; i < 15; i++) {
    const pt = newPatient({ branch: "COMAS", payer_type: rnd() < 0.45 ? "soat" : rnd() < 0.5 ? "eps" : "particular" });
    if (pt.payer_type === "soat") pt.insurer = pick(SOAT_CIAS);
    if (pt.payer_type === "eps") pt.insurer = pick(EPS);
    newPackage({ patient: pt, branch: "COMAS", specialty: "trauma", sessions: pick([10, 15]), pattern: "LMV", hour: i % 2 === 0 ? 18 : 19, startOffsetDays: -Math.floor(rnd() * 8), noShowRate: 0.06 });
  }
  // SJL neuro mañanas con alta demanda
  for (let i = 0; i < 9; i++) {
    const pt = newPatient({ branch: "SJL", birth_year: 1945 + Math.floor(rnd() * 20), payer_type: rnd() < 0.3 ? "eps" : "particular" });
    if (pt.payer_type === "eps") pt.insurer = pick(EPS);
    newPackage({ patient: pt, branch: "SJL", specialty: "neuro", sessions: pick([10, 15]), pattern: pick(["LMV", "MJS"]), hour: pick([8, 9, 10]), startOffsetDays: -Math.floor(rnd() * 20), noShowRate: 0.12 });
  }

  // ---------- 3) Población general (8 semanas de historia + 3 semanas futuras) ----------
  const specMix: Record<string, [Specialty, number][]> = {
    COMAS: [["trauma", 0.62], ["neuro", 0.2], ["pediatria", 0.18]],
    SJL: [["trauma", 0.45], ["neuro", 0.33], ["pediatria", 0.22]],
  };
  const payerMix: Record<string, [string, number][]> = {
    COMAS: [["particular", 0.48], ["soat", 0.3], ["eps", 0.16], ["convenio", 0.06]],
    SJL: [["particular", 0.56], ["soat", 0.2], ["eps", 0.13], ["convenio", 0.11]],
  };
  const weighted = <T,>(arr: [T, number][]) => {
    const r = rnd();
    let acc = 0;
    for (const [v, w] of arr) {
      acc += w;
      if (r <= acc) return v;
    }
    return arr[arr.length - 1][0];
  };
  for (const branch of ["COMAS", "SJL"]) {
    const N = branch === "COMAS" ? 190 : 165;
    for (let i = 0; i < N; i++) {
      const specialty = weighted(specMix[branch]);
      const payer = specialty === "pediatria" ? (rnd() < 0.75 ? "particular" : "eps") : weighted(payerMix[branch]);
      const pt = newPatient({
        branch,
        payer_type: payer,
        birth_year: specialty === "pediatria" ? 2015 + Math.floor(rnd() * 10) : specialty === "neuro" ? 1940 + Math.floor(rnd() * 30) : 1960 + Math.floor(rnd() * 45),
      });
      if (payer === "soat") pt.insurer = pick(SOAT_CIAS);
      if (payer === "eps") pt.insurer = pick(EPS);
      if (payer === "convenio") pt.insurer = branch === "COMAS" ? "Convenio Municipalidad de Comas" : "Convenio Empresa de Transportes Línea 1";
      const sessions = pick([5, 10, 10, 10, 15]);
      const hourPool =
        specialty === "pediatria" ? [14, 15, 16, 17, 18] : specialty === "neuro" ? [8, 9, 10, 11, 14, 15, 16] : [7, 8, 9, 10, 11, 14, 15, 16, 17, 18, 19, 20];
      // Abandono entre sesión 3 y 6: más alto en SJL y en particulares de trauma
      const baseAbandon = branch === "SJL" ? 0.27 : 0.19;
      const abandonP = baseAbandon + (payer === "particular" ? 0.08 : -0.06) + (specialty === "pediatria" ? -0.08 : 0);
      const abandonAfter = sessions >= 10 && rnd() < abandonP ? 3 + Math.floor(rnd() * 4) : null;
      newPackage({
        patient: pt,
        branch,
        specialty,
        sessions,
        pattern: specialty === "pediatria" ? pick(["MJ", "MJS", "LMV"]) : pick(["LMV", "LMV", "MJS", "MJ"]),
        hour: pick(hourPool),
        startOffsetDays: -Math.floor(rnd() * 56) - 1,
        noShowRate: branch === "SJL" ? 0.13 : 0.085,
        abandonAfter,
      });
    }
  }

  // ---------- 4) Lista de Espera Dinámica ----------
  const wl = (o: { full_name: string; branch: string; specialty: Specialty; window: string; priority: number; accepts: boolean; reason: string; daysAgo: number; payer?: string; birth?: number }) => {
    const pt = newPatient({ branch: o.branch, full_name: o.full_name, payer_type: o.payer ?? "particular", birth_year: o.birth });
    waitlist.push({
      patient_id: pt.id,
      branch_id: o.branch,
      accepts_other_branch: o.accepts,
      specialty: o.specialty,
      box_type: SPECIALTY_BOXES[o.specialty][0],
      preferred_window: o.window,
      priority: o.priority,
      clinical_reason: o.reason,
      status: "esperando",
      created_at: addDays(today, -o.daysAgo).toISOString(),
    });
  };
  wl({ full_name: "Lucía Fernández Ríos", branch: "COMAS", specialty: "trauma", window: "noche", priority: 85, accepts: false, reason: "Lumbalgia mecánica, trabaja hasta las 17:00", daysAgo: 6 });
  wl({ full_name: "Wilmer Condori Apaza", branch: "COMAS", specialty: "trauma", window: "noche", priority: 70, accepts: true, reason: "Post-fractura de radio distal (SOAT)", daysAgo: 4, payer: "soat" });
  wl({ full_name: "Gladys Paredes Llanos", branch: "COMAS", specialty: "trauma", window: "tarde", priority: 60, accepts: false, reason: "Hombro doloroso", daysAgo: 3 });
  wl({ full_name: "Teresa Huamán Inga", branch: "SJL", specialty: "neuro", window: "manana", priority: 90, accepts: false, reason: "Secuela de ACV isquémico (3 meses)", daysAgo: 9, birth: 1952 });
  wl({ full_name: "Hugo Ñaupari Cruz", branch: "SJL", specialty: "neuro", window: "manana", priority: 75, accepts: true, reason: "Parkinson estadio II", daysAgo: 5, birth: 1949 });
  wl({ full_name: "Andrés Mamani Ticona (6 años)", branch: "SJL", specialty: "pediatria", window: "tarde", priority: 80, accepts: false, reason: "Retraso del lenguaje", daysAgo: 12, birth: 2020 });
  wl({ full_name: "Valentina Rojas Cahuana (2 años)", branch: "COMAS", specialty: "pediatria", window: "tarde", priority: 78, accepts: true, reason: "Estimulación temprana", daysAgo: 7, birth: 2024 });
  wl({ full_name: "Raúl Vargas Mendoza", branch: "SJL", specialty: "trauma", window: "noche", priority: 65, accepts: true, reason: "Post-operatorio de menisco", daysAgo: 2 });
  wl({ full_name: "Nelly Salazar Díaz", branch: "COMAS", specialty: "neuro", window: "manana", priority: 72, accepts: true, reason: "Parálisis facial periférica", daysAgo: 3 });
  wl({ full_name: "Edwin Castillo Ramos", branch: "SJL", specialty: "trauma", window: "tarde", priority: 55, accepts: false, reason: "Esguince de tobillo grado II", daysAgo: 1 });

  // ---------- 5) Historial de recuperaciones de la Smart Waitlist (últimas 8 semanas) ----------
  const pastNoShows = appts.filter((a) => a.status === "no_show");
  for (const a of pastNoShows) {
    if (rnd() < 0.42) {
      recoveries.push({
        freed_appointment_id: null,
        new_appointment_id: null,
        waitlist_entry_id: null,
        branch_id: a.branch_id,
        reason: "no_show",
        revenue_recovered: a.price,
        match_score: 60 + Math.round(rnd() * 30),
        match_explanation: "Histórico: turno liberado reasignado desde lista de espera",
        triggered_via: "historico_seed",
        created_at: a.starts_at,
      });
    }
  }

  // Ajusta a pacientes protagonistas: riesgo alto explicable
  for (const a of appts) delete a._seq;
  return { patients, packages, appts, waitlist, consents, recoveries };
}

/** Restaura el escenario Demoday en una única transacción. */
export async function resetDemoScenario() {
  const t0 = Date.now();
  const s = buildSeed();
  const db = sql();
  const pending = {
    patient_id: "PAC-JUANP",
    category: "financiera",
    severity: "media",
    reason: "Solicitud de excepción comercial fuera de política",
    summary:
      "Paciente SOAT solicita extender la vigencia de su paquete 15 días por viaje laboral. Política: vigencia 60 días; requiere aprobación humana.",
    proposed_action: { type: "extender_vigencia", days: 15 },
  };
  await db.transaction([
    db.query(
      `TRUNCATE appointments, treatment_packages, waitlist_entries, waitlist_recoveries, medical_orders,
         hitl_escalations, messages, conversations, agent_tool_traces, consents_ley29733, patients,
         therapists, therapy_boxes, branches, audit_logs RESTART IDENTITY CASCADE`,
    ),
    db.query(`INSERT INTO branches (id,name,district,address,route_hint) SELECT id,name,district,address,route_hint FROM json_populate_recordset(null::branches, $1)`, [JSON.stringify(BRANCHES)]),
    db.query(`INSERT INTO therapy_boxes SELECT * FROM json_populate_recordset(null::therapy_boxes, $1)`, [JSON.stringify(BOXES)]),
    db.query(`INSERT INTO therapists (id,branch_id,full_name,ctmp,specialty,subspecialty,work_days,start_hour,end_hour) SELECT id,branch_id,full_name,ctmp,specialty,subspecialty,work_days,start_hour,end_hour FROM json_populate_recordset(null::therapists, $1)`, [JSON.stringify(THERAPISTS)]),
    db.query(`INSERT INTO patients SELECT * FROM json_populate_recordset(null::patients, $1)`, [JSON.stringify(s.patients)]),
    db.query(
      `INSERT INTO consents_ley29733 (patient_id,channel,policy_version,scope,granted,evidence_text,ip_or_chat,created_at)
       SELECT patient_id,channel,policy_version,scope,granted,evidence_text,ip_or_chat,created_at FROM json_populate_recordset(null::consents_ley29733, $1)`,
      [JSON.stringify(s.consents)],
    ),
    db.query(`INSERT INTO treatment_packages SELECT * FROM json_populate_recordset(null::treatment_packages, $1)`, [JSON.stringify(s.packages)]),
    db.query(
      `INSERT INTO appointments (package_id,patient_id,branch_id,box_id,therapist_id,starts_at,session_number,status,eva_pain,price,source)
       SELECT package_id,patient_id,branch_id,box_id,therapist_id,starts_at,session_number,status,eva_pain,price,source FROM json_populate_recordset(null::appointments, $1)`,
      [JSON.stringify(s.appts)],
    ),
    db.query(
      `INSERT INTO waitlist_entries (patient_id,branch_id,accepts_other_branch,specialty,box_type,preferred_window,priority,clinical_reason,status,created_at)
       SELECT patient_id,branch_id,accepts_other_branch,specialty,box_type,preferred_window,priority,clinical_reason,status,created_at FROM json_populate_recordset(null::waitlist_entries, $1)`,
      [JSON.stringify(s.waitlist)],
    ),
    db.query(
      `INSERT INTO waitlist_recoveries (branch_id,reason,revenue_recovered,match_score,match_explanation,triggered_via,created_at)
       SELECT branch_id,reason,revenue_recovered,match_score,match_explanation,triggered_via,created_at FROM json_populate_recordset(null::waitlist_recoveries, $1)`,
      [JSON.stringify(s.recoveries)],
    ),
    db.query(
      `INSERT INTO hitl_escalations (patient_id,category,severity,reason,summary,proposed_action) VALUES ($1,$2,$3,$4,$5,$6)`,
      [pending.patient_id, pending.category, pending.severity, pending.reason, pending.summary, JSON.stringify(pending.proposed_action)],
    ),
    db.query(
      `INSERT INTO audit_logs (actor,action,channel,autonomy_level,policy_version,details) VALUES ('sistema','reset_escenario_demoday','dashboard',NULL,$1,$2)`,
      [POLICY_VERSION, JSON.stringify({ patients: s.patients.length, appointments: s.appts.length })],
    ),
  ]);
  return {
    ms: Date.now() - t0,
    patients: s.patients.length,
    packages: s.packages.length,
    appointments: s.appts.length,
    waitlist: s.waitlist.length,
    recoveries: s.recoveries.length,
  };
}
