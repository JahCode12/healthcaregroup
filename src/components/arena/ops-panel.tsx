"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Building2, CheckCircle2, Hospital, Loader2, RefreshCcw, Shuffle, UserRoundCog, Zap, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";

type Box = { id: string; branch_id: string; name: string; box_type: string; capacity: number; now_load: number; today_load: number; today_capacity: number; next7_load: number };
type Hitl = { id: number; category: string; severity: string; reason: string; summary: string; proposed_action: Record<string, unknown>; status: string; created_at: string; full_name: string | null; channel: string | null; n8n_notified: boolean };
type Ops = {
  boxes: Box[];
  hitl: Hitl[];
  recoveries: { id: number; branch_id: string; revenue_recovered: string; match_score: string; triggered_via: string; full_name: string | null; created_at: string }[];
  waitlist: { branch_id: string; specialty: string; n: number }[];
  totals: { live_total: number; live_n: number; hist_total: number };
};

const BOX_ICON: Record<string, string> = { gimnasio: "🏋️", agentes_fisicos: "⚡", neuro: "🧠", pediatrico: "🧸" };
const CAT: Record<string, string> = { red_flag: "Bandera roja clínica", documental: "Excepción documental", financiera: "Excepción financiera" };

function BranchCard({ id, title, boxes, wl }: { id: string; title: string; boxes: Box[]; wl: number }) {
  const today = boxes.reduce((s, b) => s + b.today_load, 0);
  const cap = boxes.reduce((s, b) => s + b.today_capacity, 0) || 1;
  const pct = Math.round((today / cap) * 100);
  return (
    <div className="rounded-xl border bg-background p-2.5">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Building2 className="size-4 text-primary" />
        <span className="text-sm font-semibold">{title}</span>
        <span className="ml-auto rounded-full bg-primary/10 px-2 text-[11px] font-semibold text-primary">Hoy {pct}%</span>
      </div>
      <div className="space-y-1">
        {boxes.map((b) => {
          const p = b.today_capacity ? Math.min(100, Math.round((b.today_load / b.today_capacity) * 100)) : 0;
          const nowFull = b.now_load >= b.capacity;
          return (
            <div key={b.id} className="grid grid-cols-[1fr_auto] items-center gap-x-2 text-[11px]">
              <div className="flex items-center gap-1 truncate">
                <span>{BOX_ICON[b.box_type]}</span>
                <span className="truncate">{b.name}</span>
                <span className={cn("ml-1 rounded px-1 font-mono text-[10px]", nowFull ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700")}>
                  ahora {b.now_load}/{b.capacity}
                </span>
              </div>
              <span className="font-mono text-muted-foreground">{p}%</span>
              <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full transition-all", p > 80 ? "bg-rose-500" : p > 55 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${p}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 text-[11px] text-muted-foreground">Lista de espera activa: <b>{wl}</b> pacientes · {id}</div>
    </div>
  );
}

function HitlCard({ h, onDone }: { h: Hitl; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const pending = h.status === "pendiente";
  const isBooking = h.proposed_action?.type === "book_package";

  async function act(action: string) {
    setBusy(action);
    const r = await fetch(`/api/hitl/${h.id}/resolve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, note: note || null }) });
    const j = await r.json();
    setResult(r.ok ? `✓ ${j.status ?? "resuelto"} · notificado vía ${j.delivered?.via ?? "web"}` : `Error: ${j.error}`);
    setBusy(null);
    setEditing(false);
    onDone();
  }

  return (
    <div className={cn("rounded-xl border-l-4 border bg-background p-2.5 shadow-sm", h.category === "red_flag" ? "border-l-rose-600" : h.category === "documental" ? "border-l-violet-500" : "border-l-amber-500", !pending && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <AlertTriangle className={cn("size-4", h.category === "red_flag" ? "text-rose-600" : "text-amber-600")} />
        <span className="text-xs font-bold">#{h.id} · {CAT[h.category] ?? h.category}</span>
        <span className={cn("rounded px-1.5 text-[10px] font-bold uppercase", h.severity === "critica" ? "bg-rose-600 text-white" : h.severity === "alta" ? "bg-orange-500 text-white" : "bg-amber-200 text-amber-900")}>{h.severity}</span>
        {h.channel && <span className="rounded bg-muted px-1 text-[10px]">{h.channel}</span>}
        {h.n8n_notified && <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-800">alerta n8n ✓</span>}
        {!pending && <span className="ml-auto rounded bg-emerald-100 px-1.5 text-[10px] font-semibold text-emerald-800">{h.status}</span>}
      </div>
      <div className="mt-1 text-[12px] font-medium">{h.full_name ?? "Paciente"} — {h.reason}</div>
      <div className="mt-0.5 line-clamp-3 text-[11.5px] text-muted-foreground">{h.summary}</div>
      {pending && (
        <>
          {editing && (
            <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Indicación del coordinador para el paciente…" className="mt-1.5 h-7 w-full rounded-md border px-2 text-xs" />
          )}
          <div className="mt-2 flex flex-wrap gap-1">
            {h.category === "red_flag" ? (
              <>
                <Button size="xs" variant="destructive" className="bg-rose-600 text-white hover:bg-rose-700" onClick={() => act("derivar_urgencias")} disabled={!!busy}>
                  {busy === "derivar_urgencias" ? <Loader2 className="animate-spin" /> : <Hospital />} Derivar a Urgencias (Red Flag)
                </Button>
                <Button size="xs" variant="outline" onClick={() => act("intervenir")} disabled={!!busy}>
                  <UserRoundCog /> Intervenir
                </Button>
              </>
            ) : (
              <>
                <Button size="xs" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => act("aprobar")} disabled={!!busy}>
                  {busy === "aprobar" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {isBooking ? "Aprobar Paquete SOAT/EPS" : "Aprobar"}
                </Button>
                {isBooking && (
                  <Button size="xs" variant="outline" onClick={() => act("reasignar_sede")} disabled={!!busy}>
                    <Shuffle /> Reasignar Sede
                  </Button>
                )}
                <Button size="xs" variant="outline" onClick={() => act("intervenir")} disabled={!!busy}>
                  <UserRoundCog /> Intervenir
                </Button>
              </>
            )}
            <Button size="xs" variant="ghost" onClick={() => (editing && note ? act("modificar") : setEditing(true))} disabled={!!busy}>
              <Pencil /> {editing && note ? "Enviar modificación" : "Modificar"}
            </Button>
          </div>
        </>
      )}
      {result && <div className="mt-1 text-[11px] font-semibold text-emerald-700">{result}</div>}
    </div>
  );
}

export function OpsPanel() {
  const { data, refresh } = usePoll<Ops>("/api/ops", 3000);
  const [wl, setWl] = useState<Record<string, unknown> | null>(null);
  const [wlBusy, setWlBusy] = useState(false);
  useEffect(() => {
    const h = () => {
      setWl(null);
      refresh();
    };
    window.addEventListener("hcg:reset", h);
    return () => window.removeEventListener("hcg:reset", h);
  }, [refresh]);

  async function triggerWaitlist() {
    setWlBusy(true);
    const r = await fetch("/api/waitlist/trigger", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "no_show" }) });
    setWl(await r.json());
    setWlBusy(false);
    refresh();
  }

  const boxes = data?.boxes ?? [];
  const pending = (data?.hitl ?? []).filter((h) => h.status === "pendiente");
  const wlCount = (b: string) => (data?.waitlist ?? []).filter((w) => w.branch_id === b).reduce((s, w) => s + w.n, 0);
  const rec = wl?.recovered as Record<string, unknown> | undefined;
  const freed = wl?.freed as Record<string, unknown> | undefined;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 border-b bg-[#0e4d64] px-3 py-2 text-white">
        <Building2 className="size-4 text-cyan-200" />
        <div className="text-sm font-semibold">Operaciones Comas vs. SJL & Bandeja HITL</div>
        <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold", pending.length ? "bg-rose-500 text-white" : "bg-white/15")}>{pending.length} HITL pendientes</span>
      </div>
      <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-3">
        <div className="grid grid-cols-1 gap-2 2xl:grid-cols-2">
          <BranchCard id="COMAS" title="Lima Norte · Comas" boxes={boxes.filter((b) => b.branch_id === "COMAS")} wl={wlCount("COMAS")} />
          <BranchCard id="SJL" title="Lima Este · SJL" boxes={boxes.filter((b) => b.branch_id === "SJL")} wl={wlCount("SJL")} />
        </div>

        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
            <AlertTriangle className="size-4 text-rose-600" /> Cola prioritaria Human-in-the-Loop
          </div>
          <div className="space-y-2">
            {!(data?.hitl ?? []).length && <div className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">Sin escalamientos. El agente opera en Nivel 1.</div>}
            {(data?.hitl ?? []).map((h) => (
              <HitlCard key={h.id} h={h} onDone={refresh} />
            ))}
          </div>
        </div>

        <div className="rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 p-2.5">
          <div className="flex items-center gap-1.5">
            <Zap className="size-4 text-emerald-600" />
            <span className="text-sm font-semibold">Motor Anti-Deserción & Smart Waitlist</span>
            <span className="ml-auto text-right text-[11px] leading-tight">
              Recuperado hoy
              <br />
              <b className="text-base text-emerald-700">S/ {(data?.totals.live_total ?? 0).toFixed(0)}</b> <span className="text-muted-foreground">({data?.totals.live_n ?? 0} turnos)</span>
            </span>
          </div>
          <Button className="mt-2 w-full bg-emerald-600 text-white hover:bg-emerald-700" onClick={triggerWaitlist} disabled={wlBusy}>
            {wlBusy ? <Loader2 className="animate-spin" /> : <RefreshCcw />} Simular No-show → n8n reasigna turno desde Lista de Espera
          </Button>
          {wl && (
            <div className="bubble-in mt-2 space-y-1 rounded-lg bg-white p-2 text-[11.5px] shadow-sm">
              {"error" in wl && !wl.ok ? (
                <div className="text-rose-600">{String(wl.error)}</div>
              ) : (
                <>
                  <div className="flex items-center gap-1">
                    <span className="rounded bg-slate-900 px-1.5 font-mono text-[10px] text-white">{String(wl.routed_via)}</span>
                    {typeof wl.n8n_ms === "number" && <span className="text-[10px] text-muted-foreground">{String(wl.n8n_ms)} ms</span>}
                  </div>
                  <div>
                    ❌ <b>No-show:</b> {String(freed?.patient)} · {String(freed?.when)} · {String(freed?.branch)} · {String(freed?.box)} → riesgo de deserción {String(freed?.patient_risk_after)}%
                  </div>
                  {rec ? (
                    <>
                      <div>
                        ✅ <b>Reasignado a:</b> {String(rec.candidate)} (score {String(rec.match_score)}) — {(rec.match_explanation as string[]).join(" · ")}
                      </div>
                      <div className="text-sm font-bold text-emerald-700">+ S/ {Number(rec.revenue_recovered).toFixed(0)} recuperados al instante</div>
                    </>
                  ) : (
                    <div className="text-amber-700">Sin candidato compatible: turno publicado como cupo libre.</div>
                  )}
                </>
              )}
            </div>
          )}
          {(data?.recoveries ?? []).length > 0 && (
            <div className="mt-2 space-y-0.5">
              {data!.recoveries.slice(0, 4).map((r) => (
                <div key={r.id} className="flex text-[11px] text-muted-foreground">
                  <span>
                    {r.branch_id} · {r.full_name ?? "—"} · vía {r.triggered_via}
                  </span>
                  <span className="ml-auto font-semibold text-emerald-700">S/ {Number(r.revenue_recovered).toFixed(0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
