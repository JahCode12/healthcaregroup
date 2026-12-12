export const POLICY_VERSION = "HCG-PDP-2026.2";
export const TZ = "America/Lima";

export const SPECIALTIES = {
  trauma: { label: "Fisioterapia Traumatológica", boxType: "gimnasio", altBox: "agentes_fisicos", basePrice: 60 },
  neuro: { label: "Rehabilitación Neurológica y Adulto Mayor", boxType: "neuro", altBox: "gimnasio", basePrice: 70 },
  pediatria: { label: "Terapia Pediátrica / Lenguaje / Ocupacional", boxType: "pediatrico", altBox: "pediatrico", basePrice: 65 },
} as const;
export type Specialty = keyof typeof SPECIALTIES;

export const BOX_LABEL: Record<string, string> = {
  gimnasio: "Gimnasio terapéutico",
  agentes_fisicos: "Agentes físicos / Magnetoterapia",
  neuro: "Box Neuro",
  pediatrico: "Box Pediátrico",
};

export const BRANCH_LABEL: Record<string, string> = { COMAS: "Sede Lima Norte — Comas", SJL: "Sede Lima Este — SJL" };

/** Tarifas por sesión según financiador (S/). */
export const PAYER_SESSION_PRICE = { soat: 85, eps: 75, convenio: 55 } as const;
export const EVALUATION_PRICE = 60;

export function packagePrice(specialty: Specialty, sessions: number, payer: string): number {
  if (payer === "soat") return PAYER_SESSION_PRICE.soat * sessions;
  if (payer === "eps") return PAYER_SESSION_PRICE.eps * sessions;
  if (payer === "convenio") return PAYER_SESSION_PRICE.convenio * sessions;
  const base = SPECIALTIES[specialty].basePrice;
  const discount = sessions >= 15 ? 0.13 : sessions >= 10 ? 0.08 : 0;
  return Math.round(base * sessions * (1 - discount));
}

export function sessionPrice(specialty: Specialty, payer: string): number {
  if (payer === "soat") return PAYER_SESSION_PRICE.soat;
  if (payer === "eps") return PAYER_SESSION_PRICE.eps;
  if (payer === "convenio") return PAYER_SESSION_PRICE.convenio;
  return SPECIALTIES[specialty].basePrice;
}

export const DAY_PATTERNS: Record<string, number[]> = {
  LMV: [1, 3, 5],
  MJ: [2, 4],
  MJS: [2, 4, 6],
  LV: [1, 2, 3, 4, 5],
  LMVS: [1, 3, 5, 6],
};

export const WINDOW_HOURS: Record<string, number[]> = {
  manana: [7, 8, 9, 10, 11],
  tarde: [12, 13, 14, 15, 16, 17],
  noche: [18, 19, 20],
};

export const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// ---- Fechas en zona Lima (UTC-5, sin horario de verano) ----
export function limaToUtc(y: number, m: number, d: number, h: number, min = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, h + 5, min));
}
export function limaParts(date: Date) {
  const l = new Date(date.getTime() - 5 * 3600_000);
  return { y: l.getUTCFullYear(), m: l.getUTCMonth() + 1, d: l.getUTCDate(), h: l.getUTCHours(), dow: l.getUTCDay() };
}
export function limaTodayStart(now = new Date()): Date {
  const p = limaParts(now);
  return limaToUtc(p.y, p.m, p.d, 0);
}
export function addDays(date: Date, n: number): Date {
  return new Date(date.getTime() + n * 86400_000);
}
export function fmtLima(date: Date | string, withTime = true): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("es-PE", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "short",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  });
}

// ---- Minimización de datos (vistas de auditoría) ----
export function maskDni(dni?: string | null): string {
  if (!dni) return "—";
  return dni.length >= 8 ? `${dni.slice(0, 2)}****${dni.slice(-2)}` : "****";
}
export function maskPhone(p?: string | null): string {
  if (!p) return "—";
  const digits = p.replace(/\D/g, "");
  return digits.length >= 9 ? `${digits.slice(0, 1)}** *** ${digits.slice(-3)}` : "*** ***";
}
export function maskName(n?: string | null): string {
  if (!n) return "—";
  return n
    .split(" ")
    .map((w, i) => (i === 0 ? w : `${w[0]}.`))
    .join(" ");
}
