"use client";
import { useState } from "react";
import { Lock, Stethoscope, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user, password }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setError(j.error ?? "No se pudo iniciar sesión");
        setBusy(false);
        return;
      }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch {
      setError("Error de conexión");
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-[#0b2545] via-[#13315c] to-[#0e4d64] p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-[#0e4d64] text-cyan-100">
            <Stethoscope className="size-6" />
          </div>
          <div className="leading-tight">
            <div className="text-lg font-semibold text-[#0b2545]">HCG CareOrchestrator AI</div>
            <div className="text-xs text-muted-foreground">Healthcare Group · Acceso restringido</div>
          </div>
        </div>
        <label className="mb-1 block text-sm font-medium text-[#0b2545]" htmlFor="user">Usuario</label>
        <Input id="user" autoComplete="username" autoFocus value={user} onChange={(e) => setUser(e.target.value)} className="mb-4" required />
        <label className="mb-1 block text-sm font-medium text-[#0b2545]" htmlFor="password">Contraseña</label>
        <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mb-4" required />
        {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          <LogIn className="size-4" />
          {busy ? "Verificando…" : "Ingresar"}
        </Button>
        <p className="mt-5 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
          <Lock className="mt-0.5 size-3 shrink-0" />
          Datos de salud protegidos según la Ley N.° 29733. Cada acceso queda registrado en la auditoría.
        </p>
      </form>
    </div>
  );
}
