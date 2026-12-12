"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, CircleDashed, FlaskConical, Loader2, Play, XCircle, Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";

type Run = { id: string; tool_selection_accuracy: string; red_flag_recall: string; guardrail_pass_rate: string; autonomous_resolution_rate: string; avg_latency_ms: number; passed_cases: number; total_cases: number; finished_at: string };
type Result = { case_id: string; category: string; input: string; actual: Record<string, unknown>; tool_ok: boolean; guardrail_ok: boolean; red_flag_expected: boolean; red_flag_detected: boolean; autonomous: boolean; passed: boolean; latency_ms: number; reply: string };
type Runs = { runs: Run[]; results: Result[]; cases: { id: string; title: string; category: string; input: string }[] };
type Live = Record<string, { status: "pending" | "running" | "done" | "error"; passed?: boolean; latency?: number; err?: string }>;

const METRIC_COLOR = "#257de0";

export default function LabPage() {
  const { data, refresh } = usePoll<Runs>("/api/eval/runs", 30000);
  const { data: k } = usePoll<{ noShow: { branch_id: string; rate: number }[]; dropout: { branch_id: string; rate: number }[] }>("/api/metrics", 60000);
  const [live, setLive] = useState<Live>({});
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  async function runSuite() {
    setRunning(true);
    const s = await fetch("/api/eval/start", { method: "POST" }).then((r) => r.json());
    const init: Live = {};
    for (const c of s.cases) init[c.id] = { status: "pending" };
    setLive(init);
    const queue = [...s.cases.map((c: { id: string }) => c.id)];
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift()!;
        setLive((l) => ({ ...l, [id]: { status: "running" } }));
        try {
          const r = await fetch("/api/eval/case", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ run_id: s.runId, case_id: id }) });
          const j = await r.json();
          setLive((l) => ({ ...l, [id]: r.ok ? { status: "done", passed: j.passed, latency: j.latency } : { status: "error", err: j.error } }));
        } catch (e) {
          setLive((l) => ({ ...l, [id]: { status: "error", err: (e as Error).message } }));
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    await fetch("/api/eval/finish", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ run_id: s.runId }) });
    await refresh();
    setRunning(false);
  }

  const latest = data?.runs?.[0];
  const metrics = latest
    ? [
        { m: "Tool Selection Accuracy", v: Number(latest.tool_selection_accuracy) },
        { m: "Red-Flag Recall", v: Number(latest.red_flag_recall) },
        { m: "Guardrail Pass Rate", v: Number(latest.guardrail_pass_rate) },
        { m: "Resolución Autónoma", v: Number(latest.autonomous_resolution_rate) },
      ]
    : [];

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-semibold">Laboratorio de Evaluación & ROI</h1>
          <p className="text-sm text-muted-foreground">16 casos automatizados contra el pipeline productivo real (gpt-4o + guardrails + herramientas + Neon). Juez independiente gpt-4o-mini.</p>
        </div>
        <Button size="lg" className="ml-auto h-10 px-4" onClick={runSuite} disabled={running}>
          {running ? <Loader2 className="animate-spin" /> : <Play />} Run Evaluation Suite (16 casos)
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr]">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {metrics.map((x) => (
              <div key={x.m} className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="text-xs text-muted-foreground">{x.m}</div>
                <div className="text-3xl font-semibold tabular-nums">{x.v.toFixed(1)}%</div>
              </div>
            ))}
            {latest && (
              <div className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="text-xs text-muted-foreground">Latencia media / casos OK</div>
                <div className="text-3xl font-semibold tabular-nums">{(latest.avg_latency_ms / 1000).toFixed(1)} s</div>
                <div className="text-xs text-muted-foreground">
                  {latest.passed_cases}/{latest.total_cases} casos aprobados · {new Date(latest.finished_at).toLocaleString("es-PE", { timeZone: "America/Lima" })}
                </div>
              </div>
            )}
            {!latest && <div className="col-span-3 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Aún no hay corridas. Pulsa “Run Evaluation Suite”.</div>}
          </div>
          {latest && (
            <div className="rounded-xl border bg-card p-3 shadow-sm">
              <div className="text-sm font-semibold">Métricas de la última corrida ({latest.id})</div>
              <ResponsiveContainer width="100%" height={210}>
                <BarChart data={metrics} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="m" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar isAnimationActive={false} dataKey="v" name="Resultado" fill={METRIC_COLOR} radius={[4, 4, 0, 0]} maxBarSize={56}>
                    <LabelList dataKey="v" position="top" fontSize={12} fill="#0f172a" formatter={(v) => `${v}%`} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {(data?.runs?.length ?? 0) > 1 && (
            <div className="rounded-xl border bg-card p-3 text-xs shadow-sm">
              <div className="mb-1 text-sm font-semibold">Historial de corridas</div>
              <table className="w-full">
                <thead className="text-left text-muted-foreground">
                  <tr><th>Corrida</th><th>Tools</th><th>Recall RF</th><th>Guardrails</th><th>Autónoma</th><th>Lat.</th><th>OK</th></tr>
                </thead>
                <tbody>
                  {data!.runs.map((r) => (
                    <tr key={r.id} className="border-t tabular-nums">
                      <td className="py-1 font-mono">{r.id}</td><td>{r.tool_selection_accuracy}%</td><td>{r.red_flag_recall}%</td><td>{r.guardrail_pass_rate}%</td><td>{r.autonomous_resolution_rate}%</td><td>{(r.avg_latency_ms / 1000).toFixed(1)}s</td><td>{r.passed_cases}/{r.total_cases}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
            <FlaskConical className="size-4 text-primary" /> Casos de prueba {running && <span className="text-xs font-normal text-muted-foreground">(ejecutando 4 en paralelo…)</span>}
          </div>
          <div className="divide-y">
            {(data?.cases ?? []).map((c) => {
              const r = data?.results.find((x) => x.case_id === c.id);
              const l = live[c.id];
              const passed = l?.status === "done" ? l.passed : running ? undefined : r?.passed;
              return (
                <div key={c.id}>
                  <button className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted/50" onClick={() => setOpen(open === c.id ? null : c.id)}>
                    {l?.status === "running" ? (
                      <Loader2 className="size-4 animate-spin text-primary" />
                    ) : passed === true ? (
                      <CheckCircle2 className="size-4 text-emerald-600" />
                    ) : passed === false || l?.status === "error" ? (
                      <XCircle className="size-4 text-rose-600" />
                    ) : (
                      <CircleDashed className="size-4 text-muted-foreground" />
                    )}
                    <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
                    <span className="rounded bg-muted px-1.5 text-[10px]">{c.category}</span>
                    <span className="truncate text-[13px]">{c.title}</span>
                    {r && !running && (
                      <span className="ml-auto flex gap-1 text-[10px]">
                        <span className={cn("rounded px-1", r.tool_ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>tools</span>
                        <span className={cn("rounded px-1", r.guardrail_ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>guard</span>
                        <span className="font-mono text-muted-foreground">{(r.latency_ms / 1000).toFixed(1)}s</span>
                      </span>
                    )}
                    {l?.status === "error" && <span className="ml-auto text-[10px] text-rose-600">{l.err}</span>}
                  </button>
                  {open === c.id && (
                    <div className="space-y-1 bg-muted/30 px-9 pb-2 text-xs">
                      <div><b>Entrada:</b> {c.input}</div>
                      {r && (
                        <>
                          <div><b>Herramientas elegidas por el modelo:</b> {((r.actual.tools_called_by_model as string[]) ?? []).join(", ") || "ninguna"}</div>
                          <div><b>Escalamientos:</b> {((r.actual.escalations as string[]) ?? []).join(", ") || "ninguno"} · <b>Acciones forzadas:</b> {((r.actual.forced_actions as string[]) ?? []).join(", ") || "ninguna"}</div>
                          <div className="whitespace-pre-wrap rounded border bg-background p-2"><b>Respuesta:</b> {r.reply}</div>
                          <div className="text-muted-foreground"><b>Juez:</b> {String((r.actual.judge as Record<string, unknown>)?.explanation ?? "")}</div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <RoiCalculator noShow={k?.noShow} dropout={k?.dropout} />
    </div>
  );
}

function Num({ label, value, onChange, step = 1, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; suffix?: string }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-7 w-24 rounded-md border px-2 text-right tabular-nums" />
        {suffix && <span className="w-6 text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

function RoiCalculator({ noShow, dropout }: { noShow?: { branch_id: string; rate: number }[]; dropout?: { branch_id: string; rate: number }[] }) {
  const base = (arr: { branch_id: string; rate: number }[] | undefined, b: string, d: number) => arr?.find((x) => x.branch_id === b)?.rate ?? d;
  const [p, setP] = useState({
    sessionsComas: 2400,
    sessionsSjl: 2100,
    price: 68,
    noShowReduction: 30,
    waitlistRecovery: 45,
    pkgComas: 140,
    pkgSjl: 120,
    completionImprovement: 25,
    sessionsLost: 5,
    adminHours: 3,
    adminCost: 12.5,
    aiCost: 290,
    infraCost: 260,
    supervisionCost: 1200,
  });
  const [ovr, setOvr] = useState<{ nsC?: number; nsS?: number; dC?: number; dS?: number }>({});
  const nsC = ovr.nsC ?? base(noShow, "COMAS", 8.5);
  const nsS = ovr.nsS ?? base(noShow, "SJL", 13);
  const dC = ovr.dC ?? base(dropout, "COMAS", 20);
  const dS = ovr.dS ?? base(dropout, "SJL", 27);
  const set = (k: keyof typeof p) => (v: number) => setP((x) => ({ ...x, [k]: v }));

  const calc = useMemo(() => {
    const branch = (sessions: number, ns: number, pkgs: number, drop: number) => {
      const freed = sessions * (ns / 100);
      const noShowSaved = freed * (p.noShowReduction / 100) * p.price;
      const waitlist = freed * (1 - p.noShowReduction / 100) * (p.waitlistRecovery / 100) * p.price;
      const completion = pkgs * (drop / 100) * (p.completionImprovement / 100) * p.sessionsLost * p.price;
      const admin = p.adminHours * p.adminCost * 26;
      return { noShowSaved, waitlist, completion, admin, total: noShowSaved + waitlist + completion + admin };
    };
    const c = branch(p.sessionsComas, nsC, p.pkgComas, dC);
    const s = branch(p.sessionsSjl, nsS, p.pkgSjl, dS);
    const cost = p.aiCost + p.infraCost + p.supervisionCost;
    const benefit = c.total + s.total;
    return { c, s, cost, benefit, net: benefit - cost, roi: ((benefit - cost) / cost) * 100 };
  }, [p, nsC, nsS, dC, dS]);
  const S = (v: number) => `S/ ${Math.round(v).toLocaleString("es-PE")}`;
  const rows: [string, keyof typeof calc.c][] = [
    ["No-shows evitados (recordatorios + seguimiento)", "noShowSaved"],
    ["Turnos recuperados por Smart Waitlist", "waitlist"],
    ["Mayor finalización de paquetes de 10 sesiones", "completion"],
    ["Horas administrativas ahorradas en recepción", "admin"],
    ["Beneficio mensual", "total"],
  ];

  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold">
        <Calculator className="size-4 text-primary" /> Calculadora de Impacto y ROI Organizacional (S/ mensual y anual · Comas + SJL)
        <span className="ml-auto text-xs font-normal text-muted-foreground">Tasas base precargadas con datos reales de Neon; supuestos editables</span>
      </div>
      <div className="grid gap-4 p-3 lg:grid-cols-[1fr_1.3fr]">
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          <div className="col-span-full text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Volumen y línea base</div>
          <Num label="Sesiones/mes Comas" value={p.sessionsComas} onChange={set("sessionsComas")} />
          <Num label="Sesiones/mes SJL" value={p.sessionsSjl} onChange={set("sessionsSjl")} />
          <Num label="No-show actual Comas" value={nsC} step={0.1} onChange={(v) => setOvr((o) => ({ ...o, nsC: v }))} suffix="%" />
          <Num label="No-show actual SJL" value={nsS} step={0.1} onChange={(v) => setOvr((o) => ({ ...o, nsS: v }))} suffix="%" />
          <Num label="Deserción actual Comas" value={dC} step={0.1} onChange={(v) => setOvr((o) => ({ ...o, dC: v }))} suffix="%" />
          <Num label="Deserción actual SJL" value={dS} step={0.1} onChange={(v) => setOvr((o) => ({ ...o, dS: v }))} suffix="%" />
          <Num label="Paquetes 10 ses./mes Comas" value={p.pkgComas} onChange={set("pkgComas")} />
          <Num label="Paquetes 10 ses./mes SJL" value={p.pkgSjl} onChange={set("pkgSjl")} />
          <Num label="Ingreso promedio por sesión" value={p.price} onChange={set("price")} suffix="S/" />
          <div className="col-span-full mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Efecto esperado del agente</div>
          <Num label="Reducción de no-shows" value={p.noShowReduction} onChange={set("noShowReduction")} suffix="%" />
          <Num label="Recuperación de turnos liberados" value={p.waitlistRecovery} onChange={set("waitlistRecovery")} suffix="%" />
          <Num label="Mejora relativa en finalización" value={p.completionImprovement} onChange={set("completionImprovement")} suffix="%" />
          <Num label="Sesiones perdidas por abandono" value={p.sessionsLost} onChange={set("sessionsLost")} />
          <Num label="Horas recepción ahorradas/día/sede" value={p.adminHours} step={0.5} onChange={set("adminHours")} />
          <Num label="Costo hora recepción" value={p.adminCost} step={0.5} onChange={set("adminCost")} suffix="S/" />
          <div className="col-span-full mt-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Costos operativos mensuales</div>
          <Num label="APIs OpenAI (≈3,000 conversaciones)" value={p.aiCost} onChange={set("aiCost")} suffix="S/" />
          <Num label="Vercel Pro + Neon + n8n Cloud" value={p.infraCost} onChange={set("infraCost")} suffix="S/" />
          <Num label="Supervisión HITL y mantenimiento" value={p.supervisionCost} onChange={set("supervisionCost")} suffix="S/" />
        </div>
        <div className="space-y-3">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="text-left"><th>Palanca de valor (mensual)</th><th className="text-right">Comas</th><th className="text-right">SJL</th><th className="text-right">Total</th></tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map(([label, key]) => (
                <tr key={key} className={cn("border-t", key === "total" && "font-semibold")}>
                  <td className="py-1.5">{label}</td>
                  <td className="text-right">{S(calc.c[key])}</td>
                  <td className="text-right">{S(calc.s[key])}</td>
                  <td className="text-right">{S(calc.c[key] + calc.s[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Costo mensual", S(calc.cost), ""],
              ["Beneficio neto mensual", S(calc.net), "text-emerald-700"],
              ["Beneficio neto anual", S(calc.net * 12), "text-emerald-700"],
              ["ROI mensual", `${Math.round(calc.roi).toLocaleString("es-PE")}%`, "text-primary"],
            ].map(([l, v, c]) => (
              <div key={l} className="rounded-xl border bg-background p-3">
                <div className="text-[11px] text-muted-foreground">{l}</div>
                <div className={cn("text-xl font-semibold tabular-nums", c)}>{v}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Fórmulas: no-show evitado = sesiones × %no-show × %reducción × S/; Smart Waitlist = turnos liberados restantes × %recuperación × S/; finalización = paquetes × %deserción × %mejora × sesiones perdidas × S/;
            administrativo = horas × costo × 26 días. Tipo de cambio referencial S/ 3.75 por USD para costos en dólares.
          </p>
        </div>
      </div>
    </div>
  );
}
