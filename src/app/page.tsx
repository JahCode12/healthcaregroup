"use client";
import { useEffect, useRef, useState } from "react";
import { PatientSimulator, type Conv, type Msg } from "@/components/arena/patient-simulator";
import { AgentBrain, type Trace } from "@/components/arena/agent-brain";
import { OpsPanel } from "@/components/arena/ops-panel";
import { usePoll } from "@/hooks/use-poll";

type Live = { conversations: Conv[]; messages: Msg[]; traces: Trace[] };

export default function ArenaPage() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const { data, refresh } = usePoll<Live>(`/api/live${conversationId ? `?conversation_id=${conversationId}` : ""}`, 1500);

  // Sigue automáticamente el hilo de Telegram más reciente (cuando el expositor escribe desde su celular)
  const stateRef = useRef({ data, follow, conversationId });
  useEffect(() => {
    stateRef.current = { data, follow, conversationId };
  }, [data, follow, conversationId]);
  useEffect(() => {
    const t = setInterval(() => {
      const { data: d, follow: f, conversationId: cur } = stateRef.current;
      const latest = d?.conversations?.[0];
      if (f && latest && latest.id !== cur && latest.channel === "telegram" && Date.now() - new Date(latest.updated_at).getTime() < 20_000) setConversationId(latest.id);
    }, 1500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const h = () => setConversationId(null);
    window.addEventListener("hcg:reset", h);
    return () => window.removeEventListener("hcg:reset", h);
  }, []);

  return (
    <div className="flex h-[calc(100vh-58px)] flex-col gap-2 p-3">
      <div className="flex items-center gap-3 px-1">
        <h1 className="text-lg font-semibold tracking-tight">Demoday Live Arena</h1>
        <span className="text-xs text-muted-foreground">Paciente (Web + espejo Telegram) → Cerebro agéntico (OpenAI) → Operaciones & HITL (Neon + n8n)</span>
        <label className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Seguir automáticamente Telegram
        </label>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(340px,1fr)_minmax(380px,1.15fr)_minmax(360px,1.05fr)]">
        <PatientSimulator
          conversations={data?.conversations ?? []}
          conversationId={conversationId}
          setConversationId={setConversationId}
          messages={conversationId ? (data?.messages ?? []) : []}
          onTurn={() => refresh()}
          refresh={refresh}
        />
        <AgentBrain traces={conversationId ? (data?.traces ?? []) : []} />
        <OpsPanel />
      </div>
    </div>
  );
}
