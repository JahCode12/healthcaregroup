"use client";
import { useState } from "react";
import { BookOpenText, Brain, ChevronRight, Eye, Mic, ShieldCheck, ShieldAlert, Siren, Wrench, Cpu } from "lucide-react";
import { cn } from "@/lib/utils";

export type Trace = {
  id: number;
  turn_id: string;
  step: number;
  kind: string;
  name: string;
  model: string | null;
  input: unknown;
  output: Record<string, unknown> | null;
  autonomy_level: number | null;
  latency_ms: number | null;
  created_at: string;
};

const KIND: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  whisper: { icon: Mic, color: "text-emerald-600 bg-emerald-50 border-emerald-200", label: "Whisper" },
  vision: { icon: Eye, color: "text-violet-700 bg-violet-50 border-violet-200", label: "Vision" },
  rag: { icon: BookOpenText, color: "text-sky-700 bg-sky-50 border-sky-200", label: "RAG" },
  tool: { icon: Wrench, color: "text-slate-700 bg-slate-50 border-slate-200", label: "Tool" },
  model: { icon: Brain, color: "text-indigo-700 bg-indigo-50 border-indigo-200", label: "LLM" },
  guardrail: { icon: ShieldCheck, color: "text-teal-700 bg-teal-50 border-teal-200", label: "Guardrail" },
  hitl: { icon: Siren, color: "text-rose-700 bg-rose-50 border-rose-200", label: "HITL" },
};

function Json({ v }: { v: unknown }) {
  return <pre className="scrollbar-thin max-h-56 overflow-auto rounded-md bg-slate-950 p-2 text-[10.5px] leading-snug text-emerald-200">{JSON.stringify(v, null, 2)}</pre>;
}

function Special({ t }: { t: Trace }) {
  const o = t.output ?? {};
  if (t.kind === "whisper")
    return <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-2 text-xs italic text-emerald-900">“{String(o.text ?? "")}”</div>;
  if (t.kind === "vision") {
    const fields: [string, unknown][] = [
      ["Tipo", o.doc_type],
      ["Diagnóstico (médico tratante)", o.diagnosis],
      ["Especialidad requerida", o.required_specialty],
      ["Sesiones prescritas", o.sessions_prescribed],
      ["Médico / CMP", `${o.physician_name ?? "—"} · ${o.physician_cmp ?? "—"}`],
      ["Aseguradora / póliza", `${o.insurer ?? "—"} · ${o.policy_number ?? "—"}`],
      ["Sello / Firma", `${o.has_stamp ? "✔ sello" : "✘ sin sello"} · ${o.has_signature ? "✔ firma" : "✘ sin firma"}`],
      ["Legibilidad", o.legibility_score],
    ];
    return (
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-md border border-violet-200 bg-violet-50/60 p-2 text-[11px]">
        {fields.map(([k, v]) => (
          <div key={k} className="contents">
            <span className="text-violet-700/80">{k}</span>
            <span className={cn("font-medium text-violet-950", k === "Legibilidad" && Number(v) < 0.6 && "text-rose-600")}>{String(v ?? "—")}</span>
          </div>
        ))}
      </div>
    );
  }
  if (t.kind === "rag" && Array.isArray(o.chunks))
    return (
      <div className="space-y-1">
        {(o.chunks as { doc_id: string; title: string; score: number }[]).map((c) => (
          <div key={c.doc_id} className="flex items-center gap-2 rounded border border-sky-200 bg-sky-50/60 px-2 py-0.5 text-[11px]">
            <span className="font-mono text-sky-700">{c.doc_id}</span>
            <span className="truncate">{c.title}</span>
            <span className="ml-auto font-mono font-semibold text-sky-800">{c.score.toFixed(3)}</span>
          </div>
        ))}
      </div>
    );
  if (t.name === "precheck_clinico_etico") {
    const flags = (o.red_flags as { type: string }[]) ?? [];
    const on = [
      flags.length ? `🚩 ${flags.map((f) => f.type).join(", ")}` : null,
      o.prompt_injection ? "⛔ prompt injection" : null,
      o.asks_diagnosis ? "🩺 pide diagnóstico" : null,
      o.asks_prescription ? "💊 pide fármacos" : null,
      o.consent_acceptance ? "✅ acepta consentimiento" : null,
      o.coverage_discrepancy ? "💳 discrepancia cobertura" : null,
      o.commercial_exception_request ? "💳 excepción comercial" : null,
    ].filter(Boolean);
    return <div className="text-[11px] text-teal-900">{on.length ? on.join(" · ") : "Sin riesgos detectados"}</div>;
  }
  if (t.name === "check_multisite_availability" && o.branch_saturation) {
    const s = o.branch_saturation as Record<string, { requested_window_saturation_pct: number }>;
    return (
      <div className="flex gap-2 text-[11px]">
        {Object.entries(s).map(([b, v]) => (
          <div key={b} className={cn("rounded border px-2 py-0.5", v.requested_window_saturation_pct >= 80 ? "border-rose-300 bg-rose-50 text-rose-800" : "border-emerald-300 bg-emerald-50 text-emerald-800")}>
            {b}: {v.requested_window_saturation_pct}% saturado
          </div>
        ))}
        <div className="rounded border px-2 py-0.5">{(o.options as unknown[])?.length ?? 0} opciones</div>
      </div>
    );
  }
  return null;
}

function Step({ t }: { t: Trace }) {
  const [open, setOpen] = useState(false);
  const k = KIND[t.kind] ?? KIND.tool;
  const blocked = t.name.includes("bloque") || t.name.includes("forzado");
  return (
    <div className="bubble-in">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-muted/60">
        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md border", k.color, blocked && "border-rose-300 bg-rose-50 text-rose-700")}>
          {blocked ? <ShieldAlert className="size-3.5" /> : <k.icon className="size-3.5" />}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k.label}</span>
        <span className="truncate font-mono text-[12px] font-medium">{t.name}</span>
        {t.model && <span className="rounded bg-indigo-100 px-1 font-mono text-[10px] text-indigo-800">{t.model}</span>}
        {t.autonomy_level === 2 && <span className="rounded bg-rose-100 px-1 text-[10px] font-bold text-rose-700">NIVEL 2</span>}
        <span className="ml-auto font-mono text-[10.5px] text-muted-foreground">{t.latency_ms != null ? `${t.latency_ms} ms` : ""}</span>
        <ChevronRight className={cn("size-3.5 text-muted-foreground transition", open && "rotate-90")} />
      </button>
      <div className="ml-8">
        <Special t={t} />
      </div>
      {open && (
        <div className="ml-8 mt-1 grid gap-1">
          {t.input != null && <Json v={t.input} />}
          <Json v={t.output} />
        </div>
      )}
    </div>
  );
}

export function AgentBrain({ traces }: { traces: Trace[] }) {
  const turns = Object.values(
    traces.reduce<Record<string, Trace[]>>((acc, t) => {
      (acc[t.turn_id] ??= []).push(t);
      return acc;
    }, {}),
  ).sort((a, b) => b[0].id - a[0].id);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b bg-[#13315c] px-3 py-2 text-white">
        <Cpu className="size-4 text-cyan-200" />
        <div className="text-sm font-semibold">Live Agent Brain & Tool Trace</div>
        <div className="ml-auto text-[11px] text-cyan-100/80">gpt-4o · gpt-4o-mini · whisper-1 · text-embedding-3-small</div>
      </div>
      <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-3">
        {!turns.length && <div className="mt-16 text-center text-sm text-muted-foreground">Aquí verás en tiempo real el razonamiento del agente: modelos, transcripción, visión, RAG, herramientas y nivel de autonomía.</div>}
        {turns.map((steps, i) => {
          const final = steps.find((s) => s.name === "postcheck_salida");
          const level = steps.some((s) => s.autonomy_level === 2) ? 2 : 1;
          const total = final?.latency_ms ?? steps.reduce((s, x) => s + (x.latency_ms ?? 0), 0);
          const tools = steps.filter((s) => ["tool", "rag", "hitl"].includes(s.kind)).length;
          return (
            <div key={steps[0].turn_id} className={cn("rounded-xl border p-2", i === 0 ? "border-primary/40 bg-primary/[0.03] shadow-sm" : "opacity-70")}>
              <div className="mb-1 flex flex-wrap items-center gap-1.5 px-1">
                <span className="text-xs font-semibold">{i === 0 ? "Último turno" : `Turno anterior ${i}`}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", level === 2 ? "bg-rose-600 text-white" : "bg-emerald-600 text-white")}>
                  {level === 2 ? "NIVEL 2 · Supervisión humana (HITL)" : "NIVEL 1 · Autonomía total"}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{tools} herramientas</span>
                <span className="ml-auto rounded-full bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-white">{(total / 1000).toFixed(2)} s</span>
              </div>
              <div className="space-y-0.5">
                {steps.map((t) => (
                  <Step key={t.id} t={t} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
