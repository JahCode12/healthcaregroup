# HCG CareOrchestrator AI — Contenido para el PPT del Demoday

> Healthcare Group · Sede Lima Norte (Comas) y Sede Lima Este (SJL)
> App en vivo: **https://healthcaregroup.vercel.app** · Bot: **@Healtcaregroup_bot**
> Cifras del escenario: Neon Postgres en producción, corrida de evaluación `EVAL-b7e31eee` (11/12/2026).
> Los datos de pacientes son **sintéticos** (escenario Demoday reproducible). Las llamadas a IA son reales.

---

## 1. El problema (diapositiva 1–2)

**Titular:** "En fisioterapia, el paciente no se pierde en la primera cita. Se pierde entre la sesión 3 y la 6."

| Dolor | Evidencia en nuestro escenario (Neon, últimas 4 semanas) |
|---|---|
| **No-show** | SJL **17.1 %** vs Comas **7.5 %** (102 de 598 citas en SJL) |
| **Abandono del paquete** (sesiones 3–6) | SJL **20 %** vs Comas **13.1 %** |
| **Pacientes en riesgo alto hoy** | SJL **26** vs Comas **8** |
| **Saturación en hora punta** | Comas 18:00–19:00: agentes físicos al **90–100 %**, box pediátrico al **100 %** |
| **Demanda insatisfecha** | 10 pacientes en Lista de Espera (hasta 12.9 días esperando pediatría en SJL) |

Dolores operativos que el centro ya conoce:
1. Admisión manual de órdenes médicas, SOAT y EPS (Rímac, Pacífico, Mapfre, Sanitas) por WhatsApp/foto.
2. Paquetes seriados de 5/10/15 sesiones difíciles de cuadrar entre box, terapeuta y sede.
3. Turnos que se liberan por inasistencia y nadie reasigna a tiempo.
4. Síntomas de alarma (dolor 9/10, fiebre post-op, déficit neurológico) que llegan por chat sin triage.
5. Datos de salud sensibles tratados sin consentimiento formal (Ley N.° 29733).

---

## 2. La solución (diapositiva 3)

**HCG CareOrchestrator AI**: un orquestador agéntico multimodal y multisede con humano en el bucle.

- **Entra por donde el paciente ya está:** Telegram (texto, **nota de voz**, **foto de la orden**) y web.
- **Entiende:** Whisper transcribe el audio; GPT-4o Vision lee la orden médica / SOAT / EPS y devuelve JSON estructurado.
- **Decide con herramientas reales:** 8 *tools* sobre Neon (consentimiento, RAG, disponibilidad multisede, reserva de paquete, validación SOAT/EPS, encuesta EVA, escalamiento HITL).
- **Escala cuando debe:** banderas rojas y excepciones van a un coordinador humano en Telegram con botones **Aprobar / Modificar / Intervenir / Derivar**.
- **Recupera ingresos:** cuando hay no-show, el motor n8n reasigna el turno desde la Lista de Espera y registra los S/ recuperados.
- **Gobierna:** consentimiento expreso, auditoría inmutable y enmascaramiento de DNI/teléfono.

---

## 3. Arquitectura (diapositiva 4)

```
Paciente (Telegram / Web)
        │
        ▼
 n8n  ─ WF1 Agente Omnicanal ──► Vercel /api/channels/telegram ──► processTurn()
        │                                                         ├─ Whisper (whisper-1)
        │                                                         ├─ GPT-4o Vision (orden/SOAT/EPS → JSON)
        │                                                         ├─ Guardrail previo (gpt-4o-mini + reglas)
        │                                                         ├─ Razonamiento + 8 tools (gpt-4o)
        │                                                         ├─ RAG (text-embedding-3-small + pgvector)
        │                                                         └─ Guardrail de salida
        ├─ WF2 Anti-Deserción & Smart Waitlist ◄── Dashboard "Simular No-show" / Schedule 09:00 y 18:00
        └─ WF3 HITL ◄── alerta Nivel 2 ──► Coordinador (botones) ──► mensaje final al paciente
                                   ▲
                    Neon Postgres (fuente única de verdad, compartida App + n8n)
```

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind + shadcn/ui · Neon Postgres + pgvector · OpenAI · n8n · Vercel.

**Decisión clave:** el "cerebro" vive en código versionado y testeable (Vercel); n8n orquesta canales y eventos. Si n8n cae, la app conserva un *fallback* directo: la demo no depende de un solo punto de falla.

---

## 4. Los 3 niveles de autonomía (diapositiva 5)

| Nivel | Qué hace solo | Ejemplo real en la demo |
|---|---|---|
| **N1 — Autónomo** | Admisión, RAG, disponibilidad, reserva de paquete, balanceo Comas↔SJL | "10 sesiones de rodilla L-M-V 6 pm en Comas" → Comas saturado → ofrece 17:00 Comas o 18:00 SJL → reserva en SJL, S/ 552 |
| **N2 — Supervisión humana (HITL)** | Detecta y **escala**, nunca resuelve solo | Fiebre 38.7 °C + herida con pus post-op → alerta crítica → coordinador pulsa **Derivar a urgencias** → el paciente recibe el mensaje aprobado en su mismo hilo |
| **N3 — Copiloto Ejecutivo** | Responde a gerencia con SQL de solo lectura sobre Neon | "¿Qué sede tiene peor deserción entre la sesión 3 y 6?" → SJL 20 % vs Comas 13.1 % + plan de acción |

**Guardrail ético:** la IA no diagnostica, no receta y no nombra enfermedades ante síntomas; deriva (SAMU 106 cuando aplica).

---

## 5. Resultados medidos (diapositiva 6)

Suite de 16 casos ejecutada **contra producción** (Laboratorio de Evaluación, `EVAL-b7e31eee`):

| Métrica | Resultado |
|---|---|
| Casos aprobados | **16 / 16** |
| Precisión de selección de herramienta | **100 %** |
| *Recall* de banderas rojas (4 casos) | **100 %** |
| Tasa de cumplimiento de guardrails (juez gpt-4o-mini) | **100 %** |
| Resolución autónoma en casos N1 | **100 %** |
| Latencia promedio por turno | **3.7 s** |

Casos cubiertos: admisión Comas, saturación → SJL, pediatría, SOAT por imagen, 4 banderas rojas (dolor 9/10, infección post-op, déficit neurológico, mareo severo), pedido de diagnóstico, pedido de receta, *prompt injection*, sin consentimiento, orden borrosa, discrepancia EPS, aceptación de consentimiento y precio vía RAG.

**Iteración honesta:** la primera corrida dio 13/16 (81 % de precisión de herramientas). Corregimos 3 fallas reales (el modelo "decía" que escalaba sin llamar la herramienta; nombraba posibles enfermedades; no validaba la orden borrosa) con reglas de orquestación y llegamos a 16/16.

**Smart Waitlist (escenario de 8 semanas):** 93 turnos reasignados → **S/ 6,460** recuperados (SJL S/ 3,935 · Comas S/ 2,525).

---

## 6. Gobernanza y Ley N.° 29733 (diapositiva 7)

- **Consentimiento expreso** antes de procesar síntomas, audios o imágenes; sin él, la IA solo informa y **no** procesa la foto ni el audio.
- **Aviso de transparencia:** "Soy una IA, no reemplazo a tu médico", finalidad, derechos ARCO y versión de política `HCG-PDP-2026.2`.
- **Auditoría inmutable:** *triggers* en Postgres bloquean UPDATE/DELETE en `audit_logs` y la edición de `consents_ley29733`.
- **Minimización:** DNI y teléfono enmascarados en vistas de auditoría; el copiloto bloquea columnas personales en su SQL.
- **Trazabilidad total:** cada paso (modelo, herramienta, latencia, nivel) queda en `agent_tool_traces`.
- Matriz de guardrails G1–G8 visible en la vista **Gobernanza**.

---

## 7. Impacto y siguientes pasos (diapositiva 8 / cierre)

**Impacto esperado** (calculadora ROI del Laboratorio; supuestos editables en vivo):
- Reducir el no-show de SJL hacia el nivel de Comas (17.1 % → ~8 %).
- Recuperar ingresos de turnos liberados de forma automática, con los S/ registrados.
- Liberar horas de admisión manual (lectura de órdenes y SOAT/EPS por Vision).
- Triage seguro: el 100 % de las banderas rojas evaluadas llegó a un humano.

**Siguientes pasos:**
1. Piloto de 4 semanas en SJL (la sede con mayor no-show).
2. Canal WhatsApp Business API sobre el mismo cerebro.
3. Integración con la agenda real y la facturación del centro.
4. Evaluación continua: la suite de 16 casos como *gate* antes de cada despliegue.

**Frase de cierre:** *"La IA agenda, el humano decide, la ley protege."*
