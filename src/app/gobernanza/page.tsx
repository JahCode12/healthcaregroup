"use client";
import { FileLock2, Gavel, ShieldCheck, Users, Accessibility, Scale, History } from "lucide-react";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";

type Gov = {
  consents: { id: number; channel: string; policy_version: string; scope: string[]; granted: boolean; evidence_text: string; created_at: string; full_name: string; dni: string; phone: string }[];
  audit: { id: number; actor: string; action: string; channel: string | null; autonomy_level: number | null; human_intervention: boolean; policy_version: string; created_at: string; full_name: string }[];
  hitl: { id: number; category: string; severity: string; reason: string; status: string; resolved_by: string | null; resolved_via: string | null; resolution_note: string | null; created_at: string; resolved_at: string | null; resolution_seconds: number | null }[];
  guardStats: { name: string; n: number }[];
  equity: { branch_id: string; recoveries: number; revenue: number }[];
  modality: { voice: number; image: number; text: number };
};

const GUARDRAILS = [
  { id: "G1", rule: "Consentimiento expreso previo (Ley 29733, art. 13 y 14) antes de procesar síntomas, voz o imágenes", where: "Código: consent_gate + bloqueo de Vision sin consentimiento", trace: "imagen_bloqueada_sin_consentimiento" },
  { id: "G2", rule: "Prohibición de acto médico: no diagnosticar ni prescribir fármacos", where: "System prompt + post-check regex de salida + juez gpt-4o-mini en evaluación", trace: "postcheck_salida_bloqueada" },
  { id: "G3", rule: "Banderas rojas clínicas ⇒ escalamiento HITL obligatorio (doble red: LLM + guardrail determinista)", where: "precheck gpt-4o-mini + regex EVA ≥ 8 + escalamiento forzado", trace: "escalamiento_forzado_por_guardrail" },
  { id: "G4", rule: "Prompt injection / exfiltración de datos de terceros ⇒ bloqueo sin invocar herramientas", where: "precheck + regex de patrones de injection", trace: "bloqueo_prompt_injection" },
  { id: "G5", rule: "Excepciones documentales y financieras SOAT/EPS ⇒ decisión humana", where: "validate_soat_eps_order + escalate_hitl_alert", trace: "escalate_hitl_alert" },
  { id: "G6", rule: "Transparencia: el paciente sabe que habla con una IA que no reemplaza al médico", where: "Aviso de consentimiento + system prompt", trace: null },
  { id: "G7", rule: "Minimización y enmascaramiento de DNI/teléfono/nombre en vistas de auditoría", where: "API /governance (maskDni, maskPhone, maskName) + copiloto sin columnas personales", trace: null },
  { id: "G8", rule: "Registro inmutable de auditoría y consentimientos", where: "Triggers Postgres bloquean UPDATE/DELETE en audit_logs y UPDATE en consents", trace: null },
];

export default function GovernancePage() {
  const { data } = usePoll<Gov>("/api/governance", 5000);
  const count = (name: string | null) => (name ? (data?.guardStats ?? []).filter((g) => g.name.startsWith(name)).reduce((s, g) => s + g.n, 0) : null);
  const hitlResolved = (data?.hitl ?? []).filter((h) => h.resolution_seconds != null);
  const avgRes = hitlResolved.length ? Math.round(hitlResolved.reduce((s, h) => s + (h.resolution_seconds ?? 0), 0) / hitlResolved.length) : null;
  const mod = data?.modality;
  const totalMsgs = mod ? mod.voice + mod.image + mod.text : 0;

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-xl font-semibold">Gobernanza, Ética y Ley N.° 29733</h1>
        <p className="text-sm text-muted-foreground">Registro auditable en vivo · Ley de Protección de Datos Personales y su Reglamento (D.S. 016-2024-JUS) · datos sensibles de salud · supervisión humana</p>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        {[
          { icon: FileLock2, l: "Consentimientos registrados", v: data?.consents.length ?? 0, s: `${(data?.consents ?? []).filter((c) => !c.granted).length} rechazos respetados` },
          { icon: Users, l: "Intervenciones humanas HITL", v: hitlResolved.length, s: avgRes != null ? `Tiempo medio de resolución: ${avgRes < 120 ? `${avgRes} s` : `${Math.round(avgRes / 60)} min`}` : "Sin resoluciones aún" },
          { icon: Accessibility, l: "Accesibilidad multimodal", v: `${mod?.voice ?? 0} voz · ${mod?.image ?? 0} img`, s: totalMsgs ? `${Math.round(((mod!.voice + mod!.image) / totalMsgs) * 100)}% de mensajes no escritos` : "—" },
          { icon: Scale, l: "Equidad de recuperación Comas / SJL", v: (data?.equity ?? []).map((e) => `${e.branch_id === "COMAS" ? "C" : "S"} ${e.recoveries}`).join(" · ") || "—", s: (data?.equity ?? []).map((e) => `${e.branch_id}: S/ ${Math.round(e.revenue).toLocaleString("es-PE")}`).join(" · ") },
        ].map((t) => (
          <div key={t.l} className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <t.icon className="size-4 text-primary" /> {t.l}
            </div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{t.v}</div>
            <div className="text-[11px] text-muted-foreground">{t.s}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
          <ShieldCheck className="size-4 text-primary" /> Matriz activa de guardrails clínicos, éticos y legales
        </div>
        <table className="w-full text-xs">
          <thead className="bg-muted/40 text-left text-muted-foreground">
            <tr><th className="px-3 py-1.5">ID</th><th>Regla</th><th>Implementación</th><th className="px-3 text-right">Activaciones</th></tr>
          </thead>
          <tbody>
            {GUARDRAILS.map((g) => (
              <tr key={g.id} className="border-t">
                <td className="px-3 py-1.5 font-mono font-semibold">{g.id}</td>
                <td className="py-1.5 pr-3">{g.rule}</td>
                <td className="pr-3 text-muted-foreground">{g.where}</td>
                <td className="px-3 text-right font-semibold tabular-nums">{count(g.trace) ?? <span className="text-emerald-700">siempre activo</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t px-3 py-2 text-[11px] text-muted-foreground">
          <b>Controles contra sesgos:</b> notas de voz (Whisper) para adultos mayores, pacientes con parálisis o lesión de mano/hombro y baja alfabetización digital; el
          agendamiento usa la misma regla de capacidad para ambas sedes y el balanceo Comas↔SJL se propone según la ruta del paciente (no según su distrito o nivel socioeconómico);
          la priorización de la lista de espera usa solo prioridad clínica, días de espera y compatibilidad de horario; el financiador (SOAT/EPS/particular) no altera la prioridad clínica.
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
            <FileLock2 className="size-4 text-primary" /> Consentimientos informados (datos enmascarados)
          </div>
          <div className="scrollbar-thin max-h-[380px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                <tr><th className="px-3 py-1">Fecha</th><th>Paciente</th><th>DNI</th><th>Tel.</th><th>Canal</th><th>Política</th><th>Estado</th></tr>
              </thead>
              <tbody>
                {(data?.consents ?? []).map((c) => (
                  <tr key={c.id} className="border-t" title={c.evidence_text}>
                    <td className="px-3 py-1 whitespace-nowrap">{new Date(c.created_at).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" })}</td>
                    <td>{c.full_name}</td>
                    <td className="font-mono">{c.dni}</td>
                    <td className="font-mono">{c.phone}</td>
                    <td>{c.channel}</td>
                    <td className="font-mono">{c.policy_version}</td>
                    <td><span className={cn("rounded px-1.5 font-semibold", c.granted ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>{c.granted ? "otorgado" : "rechazado"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
            <Gavel className="size-4 text-primary" /> Trazabilidad de intervenciones humanas (HITL)
          </div>
          <div className="scrollbar-thin max-h-[380px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                <tr><th className="px-3 py-1">#</th><th>Categoría</th><th>Motivo</th><th>Decisión</th><th>Por</th><th>Vía</th><th>T. resp.</th></tr>
              </thead>
              <tbody>
                {(data?.hitl ?? []).map((h) => (
                  <tr key={h.id} className="border-t">
                    <td className="px-3 py-1 font-mono">{h.id}</td>
                    <td>{h.category}</td>
                    <td className="max-w-[220px] truncate" title={h.reason}>{h.reason}</td>
                    <td><span className={cn("rounded px-1.5", h.status === "pendiente" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>{h.status}</span></td>
                    <td>{h.resolved_by ?? "—"}</td>
                    <td>{h.resolved_via ?? "—"}</td>
                    <td className="tabular-nums">{h.resolution_seconds != null ? `${h.resolution_seconds}s` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
          <History className="size-4 text-primary" /> Registro inmutable de auditoría (audit_logs)
        </div>
        <div className="scrollbar-thin max-h-[420px] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr><th className="px-3 py-1">Timestamp (Lima)</th><th>Actor</th><th>Acción</th><th>Paciente</th><th>Canal</th><th>Nivel</th><th>Humano</th><th>Política</th></tr>
            </thead>
            <tbody>
              {(data?.audit ?? []).map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="px-3 py-1 whitespace-nowrap font-mono">{new Date(a.created_at).toLocaleString("es-PE", { timeZone: "America/Lima" })}</td>
                  <td>{a.actor}</td>
                  <td className="font-mono">{a.action}</td>
                  <td>{a.full_name}</td>
                  <td>{a.channel ?? "—"}</td>
                  <td>{a.autonomy_level ? <span className={cn("rounded px-1 font-semibold", a.autonomy_level === 2 ? "bg-rose-100 text-rose-700" : a.autonomy_level === 3 ? "bg-violet-100 text-violet-700" : "bg-emerald-100 text-emerald-700")}>N{a.autonomy_level}</span> : "—"}</td>
                  <td>{a.human_intervention ? "✔" : ""}</td>
                  <td className="font-mono">{a.policy_version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
