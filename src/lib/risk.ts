/** Score de Riesgo de Deserción Terapéutica (0-100), explicable por factores. */
export interface RiskInput {
  sessionsTotal: number;
  sessionsDone: number;
  noShows: number;
  firstEva: number | null;
  lastEva: number | null;
  daysSinceLastAttended: number | null;
  payerType: string;
  age: number | null;
  specialty: string;
  livesOutsideBranchZone: boolean;
  lastSurveyAdherence?: number | null; // 0-100 % ejercicios en casa
}

export function computeDropoutRisk(r: RiskInput): { score: number; factors: string[] } {
  let score = 8;
  const factors: string[] = [];
  const remaining = r.sessionsTotal - r.sessionsDone;
  if (r.sessionsTotal >= 8 && r.sessionsDone >= 2 && r.sessionsDone <= 6 && remaining > 0) {
    score += 20;
    factors.push(`Zona crítica de abandono (sesión ${r.sessionsDone}/${r.sessionsTotal})`);
  }
  if (r.noShows > 0) {
    const add = Math.min(45, r.noShows * 15);
    score += add;
    factors.push(`${r.noShows} inasistencia(s) sin aviso`);
  }
  if (r.firstEva !== null && r.lastEva !== null && r.firstEva >= 6 && r.lastEva <= 3) {
    score += 15;
    factors.push(`Mejoría parcial percibida (EVA ${r.firstEva}→${r.lastEva})`);
  }
  if (r.daysSinceLastAttended !== null && r.daysSinceLastAttended > 6 && remaining > 0) {
    score += 18;
    factors.push(`${r.daysSinceLastAttended} días sin asistir`);
  }
  if (r.payerType === "particular") {
    score += 8;
    factors.push("Pago de bolsillo (particular)");
  }
  if (r.age !== null && r.age >= 65 && r.specialty === "neuro") {
    score += 6;
    factors.push("Adulto mayor dependiente de acompañante/transporte");
  }
  if (r.livesOutsideBranchZone) {
    score += 5;
    factors.push("Vive lejos de la sede asignada");
  }
  if (r.lastSurveyAdherence !== null && r.lastSurveyAdherence !== undefined && r.lastSurveyAdherence < 50) {
    score += 10;
    factors.push(`Baja adherencia a ejercicios en casa (${r.lastSurveyAdherence}%)`);
  }
  return { score: Math.min(97, score), factors };
}

export function riskBand(score: number): "alto" | "medio" | "bajo" {
  return score >= 60 ? "alto" : score >= 35 ? "medio" : "bajo";
}
