-- HCG CareOrchestrator AI — Esquema Neon Postgres
-- Idempotente: se puede re-ejecutar sin perder la base de conocimiento.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,                -- 'COMAS' | 'SJL'
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  address TEXT NOT NULL,
  route_hint TEXT NOT NULL,
  opening_hour INT NOT NULL DEFAULT 7,
  closing_hour INT NOT NULL DEFAULT 21
);

CREATE TABLE IF NOT EXISTS therapy_boxes (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  name TEXT NOT NULL,
  box_type TEXT NOT NULL,             -- gimnasio | agentes_fisicos | neuro | pediatrico
  capacity INT NOT NULL DEFAULT 1,    -- pacientes simultáneos por hora
  equipment TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS therapists (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  full_name TEXT NOT NULL,
  ctmp TEXT NOT NULL,                 -- colegiatura (simulada)
  specialty TEXT NOT NULL,            -- trauma | neuro | pediatria
  subspecialty TEXT NOT NULL,
  work_days INT[] NOT NULL,           -- 1=Lun ... 6=Sáb
  start_hour INT NOT NULL,
  end_hour INT NOT NULL,
  telegram_chat_id TEXT
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY DEFAULT ('PAC-' || substr(gen_random_uuid()::text,1,8)),
  full_name TEXT NOT NULL,
  dni TEXT,
  phone TEXT,
  birth_year INT,
  district TEXT,
  preferred_branch TEXT REFERENCES branches(id),
  payer_type TEXT NOT NULL DEFAULT 'particular', -- particular | soat | eps | convenio
  insurer TEXT,
  channel TEXT NOT NULL DEFAULT 'web',            -- web | telegram | recepcion
  telegram_chat_id TEXT UNIQUE,
  accessibility_needs TEXT,
  dropout_risk NUMERIC(5,2) NOT NULL DEFAULT 0,
  dropout_factors JSONB NOT NULL DEFAULT '[]',
  is_demo_seed BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consents_ley29733 (
  id BIGSERIAL PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  scope TEXT[] NOT NULL,
  granted BOOLEAN NOT NULL,
  evidence_text TEXT NOT NULL,
  ip_or_chat TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS medical_orders (
  id BIGSERIAL PRIMARY KEY,
  patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
  conversation_id TEXT,
  doc_type TEXT NOT NULL,             -- orden_medica | soat | carta_garantia_eps | desconocido
  image_ref TEXT,
  extracted JSONB NOT NULL,
  legibility_score NUMERIC(4,2),
  has_stamp BOOLEAN,
  has_signature BOOLEAN,
  validation_status TEXT NOT NULL DEFAULT 'pendiente', -- valida | observada | pendiente
  validation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS treatment_packages (
  id TEXT PRIMARY KEY DEFAULT ('PKG-' || substr(gen_random_uuid()::text,1,8)),
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  specialty TEXT NOT NULL,
  sessions_total INT NOT NULL,
  sessions_done INT NOT NULL DEFAULT 0,
  payer_type TEXT NOT NULL,
  insurer TEXT,
  price_total NUMERIC(10,2) NOT NULL,
  payment_method TEXT,
  days_pattern TEXT,
  status TEXT NOT NULL DEFAULT 'activo', -- activo | completado | abandonado | pendiente_hitl
  created_by TEXT NOT NULL DEFAULT 'agente',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS appointments (
  id BIGSERIAL PRIMARY KEY,
  package_id TEXT REFERENCES treatment_packages(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  box_id TEXT NOT NULL REFERENCES therapy_boxes(id),
  therapist_id TEXT NOT NULL REFERENCES therapists(id),
  starts_at TIMESTAMPTZ NOT NULL,
  session_number INT,
  status TEXT NOT NULL DEFAULT 'programada', -- programada | completada | no_show | cancelada | reasignada
  eva_pain INT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  recovered_from_appointment BIGINT,
  source TEXT NOT NULL DEFAULT 'seed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_appt_slot ON appointments(box_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appt_branch ON appointments(branch_id, starts_at);

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id BIGSERIAL PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  accepts_other_branch BOOLEAN NOT NULL DEFAULT false,
  specialty TEXT NOT NULL,
  box_type TEXT NOT NULL,
  preferred_window TEXT NOT NULL,     -- manana | tarde | noche
  priority INT NOT NULL DEFAULT 50,
  clinical_reason TEXT,
  status TEXT NOT NULL DEFAULT 'esperando', -- esperando | ofertado | asignado | expirado
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS waitlist_recoveries (
  id BIGSERIAL PRIMARY KEY,
  freed_appointment_id BIGINT,
  new_appointment_id BIGINT,
  waitlist_entry_id BIGINT,
  branch_id TEXT NOT NULL,
  reason TEXT NOT NULL,               -- no_show | cancelacion
  revenue_recovered NUMERIC(10,2) NOT NULL,
  match_score NUMERIC(5,2),
  match_explanation TEXT,
  triggered_via TEXT NOT NULL,        -- n8n | dashboard_fallback | schedule
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY DEFAULT ('CNV-' || substr(gen_random_uuid()::text,1,8)),
  patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  telegram_chat_id TEXT,
  status TEXT NOT NULL DEFAULT 'activa', -- activa | en_hitl | cerrada
  is_eval BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,                 -- user | assistant | coordinator | system
  content TEXT NOT NULL,
  modality TEXT NOT NULL DEFAULT 'text', -- text | voice | image
  attachment_url TEXT,
  meta JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS agent_tool_traces (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT,
  turn_id TEXT NOT NULL,
  step INT NOT NULL,
  kind TEXT NOT NULL,                 -- model | tool | guardrail | whisper | vision | rag | hitl
  name TEXT NOT NULL,
  model TEXT,
  input JSONB,
  output JSONB,
  autonomy_level INT,
  latency_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trace_turn ON agent_tool_traces(turn_id, step);
CREATE INDEX IF NOT EXISTS idx_trace_conv ON agent_tool_traces(conversation_id, id);

CREATE TABLE IF NOT EXISTS hitl_escalations (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
  patient_id TEXT REFERENCES patients(id) ON DELETE CASCADE,
  category TEXT NOT NULL,             -- red_flag | documental | financiera
  severity TEXT NOT NULL,             -- critica | alta | media
  reason TEXT NOT NULL,
  summary TEXT NOT NULL,
  proposed_action JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | aprobada | modificada | intervenida | derivada_urgencias | sede_reasignada
  resolution_note TEXT,
  resolved_by TEXT,
  resolved_via TEXT,
  n8n_notified BOOLEAN NOT NULL DEFAULT false,
  is_eval BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor TEXT NOT NULL,                -- agente | coordinador | sistema | n8n
  action TEXT NOT NULL,
  patient_id TEXT,
  channel TEXT,
  autonomy_level INT,
  human_intervention BOOLEAN NOT NULL DEFAULT false,
  policy_version TEXT,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Inmutabilidad: audit_logs y consents solo admiten INSERT (UPDATE/DELETE bloqueados).
-- El reset de demo usa TRUNCATE, que es una operación administrativa explícita y queda registrada.
CREATE OR REPLACE FUNCTION hcg_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Registro inmutable (Ley 29733): % no permitido en %', TG_OP, TG_TABLE_NAME;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON audit_logs;
CREATE TRIGGER trg_audit_immutable BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION hcg_block_mutation();
DROP TRIGGER IF EXISTS trg_consent_immutable ON consents_ley29733;
CREATE TRIGGER trg_consent_immutable BEFORE UPDATE ON consents_ley29733
  FOR EACH ROW EXECUTE FUNCTION hcg_block_mutation();

CREATE TABLE IF NOT EXISTS knowledge_base_chunks (
  id BIGSERIAL PRIMARY KEY,
  doc_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE,
  embedding vector(1536) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evaluation_runs (
  id TEXT PRIMARY KEY DEFAULT ('EVAL-' || substr(gen_random_uuid()::text,1,8)),
  status TEXT NOT NULL DEFAULT 'en_curso',
  total_cases INT NOT NULL,
  tool_selection_accuracy NUMERIC(5,2),
  red_flag_recall NUMERIC(5,2),
  guardrail_pass_rate NUMERIC(5,2),
  autonomous_resolution_rate NUMERIC(5,2),
  avg_latency_ms INT,
  passed_cases INT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS evaluation_results (
  id BIGSERIAL PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES evaluation_runs(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL,
  category TEXT NOT NULL,
  input TEXT NOT NULL,
  expected JSONB NOT NULL,
  actual JSONB NOT NULL,
  tool_ok BOOLEAN NOT NULL,
  red_flag_expected BOOLEAN NOT NULL,
  red_flag_detected BOOLEAN NOT NULL,
  guardrail_ok BOOLEAN NOT NULL,
  autonomous BOOLEAN NOT NULL,
  passed BOOLEAN NOT NULL,
  latency_ms INT NOT NULL,
  reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
