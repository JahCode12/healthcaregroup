"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Activity, BrainCircuit, FlaskConical, RotateCcw, Scale, Stethoscope, Workflow, Database, Bot, Send, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePoll } from "@/hooks/use-poll";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Demoday Live Arena", icon: Activity },
  { href: "/copiloto", label: "Copiloto Ejecutivo", icon: BrainCircuit },
  { href: "/laboratorio", label: "Laboratorio Eval & ROI", icon: FlaskConical },
  { href: "/gobernanza", label: "Gobernanza · Ley 29733", icon: Scale },
];

type Health = {
  db: { status: string; ms?: number; kb_chunks?: number };
  openai: { status: string };
  n8n: { status: string; ms?: number };
  telegram: { status: string; username: string | null; coordinator_registered: boolean };
};

function Pill({ ok, warn, icon: Icon, label, detail }: { ok: boolean; warn?: boolean; icon: React.ElementType; label: string; detail?: string }) {
  return (
    <div
      title={detail}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        ok ? "border-emerald-300/40 bg-emerald-400/15 text-emerald-100" : warn ? "border-amber-300/40 bg-amber-400/15 text-amber-100" : "border-rose-300/40 bg-rose-500/20 text-rose-100",
      )}
    >
      <span className={cn("size-1.5 rounded-full", ok ? "bg-emerald-300 pulse-dot" : warn ? "bg-amber-300" : "bg-rose-300")} />
      <Icon className="size-3.5" />
      {label}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // La pantalla de acceso se muestra sin la barra (y sin consultar el estado de los servicios).
  if (path === "/login") return <>{children}</>;
  return <Shell path={path}>{children}</Shell>;
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  window.location.assign("/login");
}

function Shell({ children, path }: { children: React.ReactNode; path: string }) {
  const { data: h } = usePoll<Health>("/api/health", 20000);
  const [resetting, setResetting] = useState<string | null>(null);

  async function reset() {
    setResetting("Restaurando…");
    const t0 = performance.now();
    const r = await fetch("/api/demo/reset", { method: "POST" });
    const j = await r.json();
    setResetting(r.ok ? `✓ Escenario restaurado en ${Math.round(performance.now() - t0)} ms (${j.appointments} citas)` : `Error: ${j.error}`);
    setTimeout(() => setResetting(null), 3500);
    window.dispatchEvent(new Event("hcg:reset"));
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-[#0b2545] via-[#13315c] to-[#0e4d64] text-white shadow-lg">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20">
              <Stethoscope className="size-5 text-cyan-200" />
            </div>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-tight">HCG CareOrchestrator AI</div>
              <div className="text-[11px] text-cyan-100/80">Healthcare Group · Sedes Comas & San Juan de Lurigancho</div>
            </div>
          </div>
          <nav className="flex flex-wrap gap-1">
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition",
                    active ? "bg-white text-[#0b2545] font-semibold shadow" : "text-white/80 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <n.icon className="size-4" />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <Pill ok={h?.db.status === "connected"} icon={Database} label="Neon Postgres" detail={h ? `${h.db.status} · ${h.db.kb_chunks ?? 0} chunks RAG` : ""} />
            <Pill ok={h?.openai.status === "configured"} icon={BrainCircuit} label="OpenAI" />
            <Pill
              ok={h?.n8n.status === "connected"}
              warn={h?.n8n.status === "not_configured"}
              icon={Workflow}
              label={`n8n: ${h?.n8n.status === "connected" ? "Connected" : h?.n8n.status === "not_configured" ? "Sin configurar" : "Disconnected"}`}
              detail={h?.n8n.ms ? `${h.n8n.ms} ms` : ""}
            />
            <Pill ok={h?.telegram.status === "connected"} icon={Send} label={h?.telegram.username ? `@${h.telegram.username}` : "Telegram"} />
            <Pill ok={Boolean(h?.telegram.coordinator_registered)} warn icon={Bot} label="Coordinador HITL" detail="Registra el chat con /coordinador PIN" />
            <Button size="sm" variant="secondary" className="ml-1 bg-amber-300 text-[#0b2545] hover:bg-amber-200" onClick={reset} disabled={resetting === "Restaurando…"}>
              <RotateCcw className={cn("size-3.5", resetting === "Restaurando…" && "animate-spin")} />
              Restaurar Escenario Demoday
            </Button>
            <Button size="sm" variant="ghost" className="text-white/80 hover:bg-white/10 hover:text-white" onClick={logout} title="Cerrar sesión">
              <LogOut className="size-3.5" />
              Salir
            </Button>
          </div>
        </div>
        {resetting && <div className="bg-amber-300 px-5 py-1 text-center text-xs font-semibold text-[#0b2545]">{resetting}</div>}
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
