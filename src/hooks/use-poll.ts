"use client";
import { useCallback, useEffect, useState } from "react";

/** Polling ligero contra las APIs (fuente de verdad: Neon Postgres). */
export function usePoll<T>(url: string | null, intervalMs = 2000) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(url, { cache: "no-store" });
        if (r.status === 401) {
          // Sesión vencida: volver a la pantalla de acceso.
          window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        const j = await r.json();
        if (!alive) return;
        setState((s) => (r.ok ? { url, data: j, error: null } : { url, data: s.url === url ? s.data : null, error: j.error ?? `HTTP ${r.status}` }));
      } catch (e) {
        if (alive) setState((s) => ({ ...s, error: (e as Error).message }));
      }
    };
    load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, intervalMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [url, intervalMs, tick]);

  const data = url && state.url === url ? state.data : null;
  return { data, error: state.error, refresh };
}
