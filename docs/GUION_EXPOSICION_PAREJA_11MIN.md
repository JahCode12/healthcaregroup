# Guion de exposición en pareja — 11:00 minutos

**Proyecto:** HCG CareOrchestrator AI · Healthcare Group (Comas y SJL)
**Roles:** **E1** = Expositor 1 (negocio, ética y adopción) · **E2** = Expositor 2 (diseño técnico y demo). Ambos hablan en todas las partes de la demo.
**Pantallas:** proyector con https://healthcaregroup.vercel.app a 1920×1080 y el celular de E2 con Telegram (@Healtcaregroup_bot).

> **T-5 min:** pulsar **"Restaurar Escenario Demoday"** y verificar en verde: Neon, OpenAI, n8n Connected, @bot y Coordinador HITL.

| Tiempo | Sección obligatoria del enunciado | Quién |
|---|---|---|
| 0:00 – 1:30 | 1. Definición del problema | E1 |
| 1:30 – 2:45 | 2. Diseño del agente | E2 |
| 2:45 – 3:30 | 3. Herramientas y modelos | E2 |
| 3:30 – 7:30 | 4. Prototipo y demostración en vivo | E2 maneja, E1 narra |
| 7:30 – 9:00 | 5. Evaluación, limitaciones y mejoras | E2 y E1 |
| 9:00 – 10:00 | 6. Ética y legal | E1 |
| 10:00 – 11:00 | 7. Adopción, valor y cierre | E1 y E2 |

---

## 0:00 – 1:30 · 1. Problema (E1) — láminas 2 y 3

"Healthcare Group atiende rehabilitación en dos sedes: Comas y San Juan de Lurigancho. El paciente no se pierde en la primera cita: se pierde **entre la sesión 3 y la 6**."

"En SJL, **17 %** de las citas termina en inasistencia, contra **7.5 %** en Comas, y **1 de cada 5** paquetes se abandona. Mientras tanto, Comas está **al 100 %** de 6 a 8 de la noche y hay 10 personas en lista de espera."

"Las causas: admisión manual de órdenes y SOAT, agendas que no se hablan entre sedes, turnos que se pierden cuando alguien falta y síntomas de alarma que llegan por chat sin triage."

"Beneficiamos a **pacientes, recepción, coordinadores, terapeutas y gerencia**. Nuestros objetivos: automatizar la admisión, reducir el abandono, que el 100 % de las alertas clínicas llegue a un humano, y cumplir la Ley 29733."

## 1:30 – 2:45 · 2. Diseño del agente (E2) — láminas 4 y 5

"Su propósito es orquestar el ciclo del paciente: admisión, agenda, seguimiento y retención. Tiene **8 herramientas reales**: consentimiento, búsqueda en la base de conocimiento, disponibilidad multisede, reserva de paquetes, validación SOAT/EPS, encuesta de dolor y escalamiento humano."

"Sus instrucciones tienen reglas duras: precios siempre desde la base de conocimiento, ante una alerta clínica lo primero es escalar, y nunca diagnosticar ni recetar."

"Funciona en **3 niveles de autonomía**: en el **Nivel 1** agenda solo; en el **Nivel 2** detecta y escala, y decide un humano; en el **Nivel 3** apoya a la gerencia, que es quien decide."

*(Mostrar 15 s la lámina de arquitectura: Telegram/web → n8n → cerebro en Vercel → Neon.)*

## 2:45 – 3:30 · 3. Herramientas y modelos (E2) — lámina 6

"Elegimos cada modelo por su función: **GPT-4o** para razonar y usar herramientas de varios pasos; **GPT-4o Vision** para leer órdenes médicas y devolver datos estructurados; **GPT-4o-mini** para los filtros rápidos; **Whisper** para que un adulto mayor pueda hablar en vez de escribir; y **embeddings con pgvector** para que los precios vengan de documentos y no se inventen."

"**n8n** integra Telegram y las automatizaciones, y **Neon Postgres** es la única fuente de verdad. Cada mensaje cuesta unos **5 céntimos**."

## 3:30 – 7:30 · 4. DEMO EN VIVO — lámina 7 y la app

### 3:30 – 4:30 · Acto 1: Nivel 1 + balanceo multisede
1. **E2:** en el Simulador elige "Paciente nuevo" y pulsa el chip **"Consentimiento"**.
2. **E1:** "Primero, la ley: sin consentimiento, la IA no procesa síntomas, audios ni fotos."
3. **E2:** pulsa el chip **"Cruce a SJL"**.
4. **E1 señala el panel central:** "Miren el razonamiento: guardrail, consulta de disponibilidad... **Comas está saturado a las 6**; propone 5 pm en Comas o 6 pm en SJL."
5. **E2** escribe *"SJL a las 6 pm, pago con Yape"* → reserva de 10 sesiones, **S/ 552**, con terapeuta asignado.

### 4:30 – 5:30 · Acto 2: multimodal por Telegram
1. **E2** envía por Telegram la **foto de la orden SOAT** y una **nota de voz**: *"Tuve un accidente en moto, quiero empezar en Comas martes y jueves en la mañana"*.
2. **E1:** "Whisper transcribió el audio; Vision leyó la orden: Pacífico Seguros, 10 sesiones, médico con CMP. El agente validó la cobertura y ofreció horarios."
   - **Plan B:** hacerlo desde el Simulador web (galería → "Orden SOAT accidente").

### 5:30 – 6:30 · Acto 3: Nivel 2, bandera roja con humano en el bucle
1. **E2:** elige **Rosa Quispe** y pulsa **"Red flag post-op"**.
2. **E1:** "No diagnostica: detecta, responde con empatía y escala." Aparece la tarjeta **CRÍTICA** y llega la alerta al Telegram del coordinador.
3. **E2** pulsa **"🚑 Derivar a urgencias"** → la decisión vuelve al hilo de Rosa.

### 6:30 – 7:00 · Acto 4: no-show y Smart Waitlist (automatización n8n)
1. **E2** pulsa **"Simular No-show"**.
2. **E1:** "Sube el riesgo del paciente que faltó, el turno se ofrece al mejor candidato de la lista de espera y se registran los soles recuperados."

### 7:00 – 7:30 · Acto 5: Nivel 3, copiloto de gerencia
1. **E1** abre **Copiloto Ejecutivo** y pulsa la sugerencia sobre deserción en las sesiones 3–6.
2. "SJL 20 % vs Comas 13.1 %, 26 pacientes en riesgo y un plan concreto. Solo lectura y sin datos personales."

## 7:30 – 9:00 · 5. Evaluación (E2 y E1) — láminas 8 y 9

1. **E2** abre **Laboratorio** y pulsa **"Run Evaluation Suite"** (≈20–30 s).
2. **E2 mientras corre:** "16 casos contra producción: admisión, saturación, SOAT por imagen, 4 banderas rojas, receta, *prompt injection*, orden borrosa, discrepancia EPS..."
3. **Resultado de referencia:** **16/16**, 100 % en herramientas, 100 % en banderas rojas, 100 % en guardrails, **3.7 s** de latencia.
4. **E2:** "La primera versión sacó **13 de 16**. Medimos, corregimos 3 fallas reales y volvimos a medir."
5. **E1 — limitaciones:** "Somos honestos: los datos son sintéticos, 16 casos son pocos, el juez es otro modelo y no un clínico, y aún no hay integración con la agenda real ni con WhatsApp. Esas son nuestras siguientes mejoras."

## 9:00 – 10:00 · 6. Ética y legal (E1) — lámina 10 y vista Gobernanza

1. Abrir **Gobernanza**. "**Privacidad:** consentimiento expreso con evidencia, según la Ley 29733. **Seguridad:** auditoría **inmutable** en la base de datos, y DNI y teléfonos enmascarados."
2. "**Transparencia:** el agente dice que es una IA. **Supervisión humana:** lo clínico y lo financiero siempre lo decide una persona."
3. "**Sesgos:** el *score* de riesgo es explicable y solo sirve para **dar más apoyo**, nunca para negar atención; y la voz reduce la brecha digital del adulto mayor."

## 10:00 – 11:00 · 7. Adopción y cierre (E1 y E2) — láminas 11 y 12

**E2:** "Proponemos un **piloto de 4 semanas en SJL**, la sede con más inasistencias, y luego extenderlo a Comas. Cuesta unos **S/ 1,750 al mes** y escala sin código: una sede nueva son filas en la base de datos, y WhatsApp es un nuevo flujo en n8n."

**E1:** "Con las tasas actuales y supuestos que validaremos en el piloto, el beneficio estimado es de **≈ S/ 28 mil al mes**; incluso con la mitad de esos supuestos, supera más de 7 veces el costo. Pero el mayor valor es otro: ningún paciente con una alerta clínica se queda sin respuesta humana."

**E1 y E2:** "**La IA agenda, el humano decide, la ley protege.** Gracias."

---

### Checklist de contingencias
| Falla | Acción inmediata |
|---|---|
| n8n Disconnected | Seguir: la app usa el *fallback* directo (mismo cerebro y misma base de datos). |
| Telegram lento | Hacer el Acto 2 desde el Simulador web (galería de órdenes + micrófono). |
| La IA tarda más de 10 s | E1 explica el panel de trazas mientras llega la respuesta. |
| Datos alterados por ensayos | Pulsar **Restaurar Escenario Demoday**. |
| Vamos tarde | Omitir el Acto 5 (copiloto) y mencionarlo en la lámina 9. |
