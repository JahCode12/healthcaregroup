"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BrainCircuit, Loader2, Send, Sparkles, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";

const C = { COMAS: "#257de0", SJL: "#f47230" };
const PAYER_COLORS: Record<string, string> = { particular: "#257de0", soat: "#f47230", eps: "#00b894", convenio: "#f2a600" };
const BOX: Record<string, string> = { gimnasio: "Gimnasio", agentes_fisicos: "Agentes físicos", neuro: "Box Neuro", pediatrico: "Pediátrico" };
const SPEC: Record<string, string> = { trauma: "Traumatología", neuro: "Neurología", pediatria: "Pediatría" };

type K = {
  noShow: { branch_id: string; rate: number; total: number; no_show: number }[];
  dropout: { branch_id: string; rate: number; eligible: number; abandoned: number }[];
  payer: { branch_id: string; payer_type: string; n: number }[];
  waitlist: { branch_id: string; specialty: string; n: number; avg_wait_days: number }[];
  recovered: { branch_id: string; total: number; n: number; live_total: number }[];
  occPast: { branch_id: string; box_type: string; occupancy_pct: number }[];
  occNext: { branch_id: string; box_type: string; occupancy_pct: number }[];
  specialtyAdh: { branch_id: string; specialty: string; packages: number; abandon_rate: number; avg_done_pct: number }[];
  peak: { branch_id: string; box_type: string; hour: number; avg_load_pct: number }[];
  highRisk: { branch_id: string; n: number }[];
};

const SUGGESTIONS = [
  "¿Qué sede tiene peor deserción entre la sesión 3 y 6 y qué hago esta semana para reducirla?",
  "¿Debo reasignar horas de terapeutas neuro entre Comas y SJL? Dame una propuesta concreta.",
  "¿Dónde están los cuellos de botella de equipamiento la próxima semana y cómo reforzar el turno SOAT?",
  "¿Cuánto ingreso recuperó la Smart Waitlist por sede y cuánta demanda sigue insatisfecha?",
];

function Tile({ label, comas, sjl, unit = "%", better = "low" }: { label: string; comas: number; sjl: number; unit?: string; better?: "low" | "high" }) {
  const worse = better === "low" ? (comas > sjl ? "COMAS" : "SJL") : comas < sjl ? "COMAS" : "SJL";
  const fmt = (v: number) => (unit === "S/" ? `S/ ${Math.round(v).toLocaleString("es-PE")}` : `${v.toLocaleString("es-PE", { maximumFractionDigits: 1 })}${unit}`);
  return (
    <div className="rounded-xl border bg-card p-3 shadow-sm">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 grid grid-cols-2 gap-2">
        {(["COMAS", "SJL"] as const).map((b) => (
          <div key={b}>
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <span className="size-2 rounded-full" style={{ background: C[b] }} />
              {b === "COMAS" ? "Comas" : "SJL"}
            </div>
            <div className={cn("text-2xl font-semibold tabular-nums", worse === b && comas !== sjl && "text-rose-700")}>{fmt(b === "COMAS" ? comas : sjl)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Md({ text }: { text: string }) {
  const html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/^### (.*)$/gm, "<div class='mt-2 font-semibold'>$1</div>")
    .replace(/^\s*[-•] (.*)$/gm, "<div class='pl-3'>• $1</div>")
    .replace(/\n/g, "<br/>");
  return <div className="text-[13.5px] leading-relaxed" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function CopilotPage() {
  const { data: k } = usePoll<K>("/api/metrics", 15000);
  const [chat, setChat] = useState<{ role: "user" | "assistant"; content: string; tools?: { name: string; ms: number }[]; ms?: number }[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  const by = <T extends { branch_id: string }>(arr: T[] | undefined, b: string) => arr?.find((x) => x.branch_id === b);
  const occ = Object.keys(BOX).map((bt) => ({
    box: BOX[bt],
    Comas: k?.occPast.find((o) => o.branch_id === "COMAS" && o.box_type === bt)?.occupancy_pct ?? 0,
    SJL: k?.occPast.find((o) => o.branch_id === "SJL" && o.box_type === bt)?.occupancy_pct ?? 0,
  }));
  const occNext = Object.keys(BOX).map((bt) => ({
    box: BOX[bt],
    Comas: k?.occNext.find((o) => o.branch_id === "COMAS" && o.box_type === bt)?.occupancy_pct ?? 0,
    SJL: k?.occNext.find((o) => o.branch_id === "SJL" && o.box_type === bt)?.occupancy_pct ?? 0,
  }));
  const payer = ["COMAS", "SJL"].map((b) => {
    const rows = k?.payer.filter((p) => p.branch_id === b) ?? [];
    const tot = rows.reduce((s, r) => s + r.n, 0) || 1;
    return { sede: b === "COMAS" ? "Comas" : "SJL", ...Object.fromEntries(rows.map((r) => [r.payer_type, Math.round((r.n / tot) * 1000) / 10])) };
  });
  const adh = ["trauma", "neuro", "pediatria"].map((s) => ({
    esp: SPEC[s],
    Comas: k?.specialtyAdh.find((a) => a.branch_id === "COMAS" && a.specialty === s)?.abandon_rate ?? 0,
    SJL: k?.specialtyAdh.find((a) => a.branch_id === "SJL" && a.specialty === s)?.abandon_rate ?? 0,
  }));
  const wl = (b: string) => (k?.waitlist ?? []).filter((w) => w.branch_id === b).reduce((s, w) => s + w.n, 0);

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    const history = chat.map(({ role, content }) => ({ role, content }));
    setChat((c) => [...c, { role: "user", content: question }]);
    setQ("");
    setBusy(true);
    try {
      const r = await fetch("/api/copilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, history }) });
      const j = await r.json();
      setChat((c) => [...c, { role: "assistant", content: r.ok ? j.answer : `Error: ${j.error}`, tools: j.traces, ms: j.ms }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 p-4 xl:grid-cols-[1.35fr_1fr]">
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">Copiloto Ejecutivo Multisucursal <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Nivel 3 · Apoyo a la decisión</span></h1>
          <p className="text-sm text-muted-foreground">Datos reales en vivo desde Neon Postgres · últimas 4 semanas y próxima semana · Comas (Lima Norte) vs. San Juan de Lurigancho (Lima Este)</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Tile label="Tasa de no-show (28 días)" comas={by(k?.noShow, "COMAS")?.rate ?? 0} sjl={by(k?.noShow, "SJL")?.rate ?? 0} />
          <Tile label="Deserción en paquetes ≥10 sesiones" comas={by(k?.dropout, "COMAS")?.rate ?? 0} sjl={by(k?.dropout, "SJL")?.rate ?? 0} />
          <Tile label="Pacientes activos en riesgo alto" comas={by(k?.highRisk, "COMAS")?.n ?? 0} sjl={by(k?.highRisk, "SJL")?.n ?? 0} unit="" />
          <Tile label="Lista de espera (demanda insatisfecha)" comas={wl("COMAS")} sjl={wl("SJL")} unit="" />
          <Tile label="Ingresos recuperados Smart Waitlist (8 sem.)" comas={by(k?.recovered, "COMAS")?.total ?? 0} sjl={by(k?.recovered, "SJL")?.total ?? 0} unit="S/" better="high" />
          <Tile label="Turnos recuperados (8 sem.)" comas={by(k?.recovered, "COMAS")?.n ?? 0} sjl={by(k?.recovered, "SJL")?.n ?? 0} unit="" better="high" />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="text-sm font-semibold">Ocupación por tipo de box — últimas 4 semanas (%)</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={occ} barGap={2} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="box" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="Comas" fill={C.COMAS} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="Comas" position="top" fontSize={10} fill="#334155" formatter={(v) => `${v}`} />
                </Bar>
                <Bar isAnimationActive={false} dataKey="SJL" fill={C.SJL} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="SJL" position="top" fontSize={10} fill="#334155" formatter={(v) => `${v}`} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="text-sm font-semibold">Ocupación reservada — próximos 7 días (%)</div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={occNext} barGap={2} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="box" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="Comas" fill={C.COMAS} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="Comas" position="top" fontSize={10} fill="#334155" />
                </Bar>
                <Bar isAnimationActive={false} dataKey="SJL" fill={C.SJL} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="SJL" position="top" fontSize={10} fill="#334155" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="text-sm font-semibold">Abandono de paquete por especialidad (%)</div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={adh} barGap={2} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="esp" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="Comas" fill={C.COMAS} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="Comas" position="top" fontSize={10} fill="#334155" />
                </Bar>
                <Bar isAnimationActive={false} dataKey="SJL" fill={C.SJL} radius={[4, 4, 0, 0]} maxBarSize={28}>
                  <LabelList dataKey="SJL" position="top" fontSize={10} fill="#334155" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="text-sm font-semibold">Mix de financiadores (% de paquetes)</div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={payer} layout="vertical" margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <YAxis type="category" dataKey="sede" tick={{ fontSize: 12 }} width={52} />
                <Tooltip formatter={(v) => `${v}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {["particular", "soat", "eps", "convenio"].map((p) => (
                  <Bar isAnimationActive={false} key={p} dataKey={p} name={p.toUpperCase()} stackId="a" fill={PAYER_COLORS[p]} stroke="#fff" strokeWidth={2}>
                    <LabelList dataKey={p} position="center" fontSize={10} fill="#0f172a" formatter={(v) => (Number(v) >= 8 ? `${v}%` : "")} />
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3 shadow-sm">
          <div className="mb-1 text-sm font-semibold">Cuellos de botella próximos 7 días (carga promedio por franja)</div>
          <table className="w-full text-xs">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th>Sede</th>
                <th>Box</th>
                <th>Franja</th>
                <th className="text-right">Carga</th>
              </tr>
            </thead>
            <tbody>
              {(k?.peak ?? []).slice(0, 6).map((p, i) => (
                <tr key={i} className="border-t">
                  <td className="py-1">{p.branch_id}</td>
                  <td>{BOX[p.box_type]}</td>
                  <td>{String(p.hour).padStart(2, "0")}:00</td>
                  <td className={cn("text-right font-semibold tabular-nums", p.avg_load_pct >= 90 && "text-rose-700")}>{p.avg_load_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex h-[calc(100vh-90px)] flex-col overflow-hidden rounded-2xl border bg-card shadow-sm xl:sticky xl:top-[74px]">
        <div className="flex items-center gap-2 border-b bg-gradient-to-r from-violet-700 to-indigo-700 px-4 py-2.5 text-white">
          <BrainCircuit className="size-5" />
          <div>
            <div className="text-sm font-semibold">Agente Copiloto Gerencial</div>
            <div className="text-[11px] text-violet-100">gpt-4o + herramientas SQL de solo lectura sobre Neon Postgres</div>
          </div>
        </div>
        <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-4">
          {!chat.length && (
            <div className="space-y-2">
              <div className="text-sm text-muted-foreground">Pregúntale a tus datos. Sugerencias para la demo:</div>
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => ask(s)} className="flex w-full items-start gap-2 rounded-lg border p-2 text-left text-sm hover:bg-muted">
                  <Sparkles className="mt-0.5 size-4 shrink-0 text-violet-600" />
                  {s}
                </button>
              ))}
            </div>
          )}
          {chat.map((m, i) => (
            <div key={i} className={cn("rounded-xl p-3", m.role === "user" ? "ml-8 bg-violet-50" : "mr-2 border bg-background")}>
              {m.role === "assistant" ? <Md text={m.content} /> : <div className="text-sm font-medium">{m.content}</div>}
              {m.tools && (
                <div className="mt-2 flex flex-wrap gap-1 border-t pt-2">
                  {m.tools.map((t, j) => (
                    <span key={j} className="flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">
                      <Wrench className="size-3" /> {t.name} · {t.ms} ms
                    </span>
                  ))}
                  {m.ms && <span className="ml-auto text-[10px] text-muted-foreground">{(m.ms / 1000).toFixed(1)} s</span>}
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Consultando Postgres y razonando…
            </div>
          )}
        </div>
        <div className="flex gap-2 border-t p-3">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask(q)}
            placeholder="Ej.: ¿Conviene abrir un turno SOAT nocturno en Comas?"
            className="h-9 flex-1 rounded-lg border px-3 text-sm outline-none focus:ring-2 focus:ring-ring/40"
          />
          <Button onClick={() => ask(q)} disabled={busy} className="h-9">
            <Send />
          </Button>
        </div>
      </div>
    </div>
  );
}
