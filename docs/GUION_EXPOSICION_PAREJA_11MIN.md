# Guion de exposición en pareja — 11:00 minutos

**Proyecto:** HCG CareOrchestrator AI · Healthcare Group (Comas y SJL)
**Roles:** **E1** = Expositor 1 (negocio y gobernanza) · **E2** = Expositor 2 (técnico y demo)
**Pantallas:** proyector con https://healthcaregroup.vercel.app a 1920×1080 · celular de E2 con Telegram (@Healtcaregroup_bot) espejado o a la mano.

> **Antes de empezar (T-5 min):** pulsar **"Restaurar Escenario Demoday"** (≈0.5 s) y verificar que los indicadores superiores estén en verde: Neon, OpenAI, n8n Connected, @bot, Coordinador HITL.

---

## Bloque 1 · 0:00 – 1:30 · El problema (E1)

**E1:** "Healthcare Group atiende rehabilitación en dos sedes: Comas, en Lima Norte, y San Juan de Lurigancho, en Lima Este. El paciente no se pierde en la primera cita: se pierde entre la sesión 3 y la 6."

"En nuestros datos, SJL tiene **17 % de inasistencias** contra **7.5 %** en Comas, y **1 de cada 5** paquetes se abandona a mitad de camino. Mientras tanto, Comas está **al 100 %** de 6 a 8 de la noche y hay 10 personas en lista de espera."

"Y hay un riesgo más serio: por chat llegan síntomas de alarma, como fiebre después de una operación, que nadie triagea a tiempo."

*(Transición)* "Le paso a [E2] para que vean cómo lo resolvemos."

## Bloque 2 · 1:30 – 3:00 · Solución y arquitectura (E2)

**E2:** "HCG CareOrchestrator AI es un orquestador agéntico. No es un chatbot de respuestas: **ejecuta herramientas reales** sobre la base de datos."

- "Entra por Telegram o web: texto, **nota de voz** con Whisper y **foto de la orden** con GPT-4o Vision."
- "Razona con GPT-4o y 8 herramientas: disponibilidad multisede, reserva de paquetes, validación SOAT/EPS, RAG con el tarifario y escalamiento humano."
- "n8n orquesta tres flujos: el canal omnicanal, el motor anti-deserción y el *human-in-the-loop*. Todo persiste en Neon Postgres: nada es simulado."

*(Mostrar la diapositiva de arquitectura 20 s y pasar a la app.)*

## Bloque 3 · 3:00 – 7:00 · DEMO EN VIVO (4 minutos)

### 3:00 – 4:00 · Acto 1: Nivel 1 autónomo + balanceo multisede (E2 maneja, E1 narra)
1. **E2:** en el Simulador, elegir el paciente **"Paciente nuevo"** y pulsar el chip **"Consentimiento"** (ACEPTO).
2. **E1 narra:** "Primero, la ley: sin consentimiento expreso la IA no procesa síntomas, audios ni fotos."
3. **E2:** pulsar el chip **"Cruce a SJL"** (10 sesiones de rodilla, L-M-V 6 pm en Comas).
4. **E1 señala el panel central (Live Agent Brain):** "Miren: guardrail previo, consulta de disponibilidad... **Comas está saturado a las 6** y el agente propone 5 pm en Comas o 6 pm en SJL, sin inventar horarios."
5. **E2** escribe: *"SJL a las 6 pm, pago con Yape"* → aparece la reserva: paquete de 10 sesiones, **S/ 552**, terapeuta asignado. En el panel derecho sube la ocupación de SJL.

### 4:00 – 5:15 · Acto 2: multimodal por Telegram (E2 con el celular)
1. **E2** en Telegram envía la **foto de la orden SOAT** (`/public/sample-orders/soat-accidente.png`) y luego una **nota de voz**: *"Tuve un accidente en moto, quiero empezar en Comas martes y jueves en la mañana"*.
2. **E1 narra mientras se refleja en la pantalla grande:** "Whisper transcribió el audio; GPT-4o Vision leyó la orden: Pacífico Seguros, 10 sesiones, médico con CMP. El agente **validó la cobertura SOAT** y ofreció horarios."
3. Si la red está lenta, usar el mismo caso desde el Simulador web (galería → "Orden SOAT accidente").

### 5:15 – 6:15 · Acto 3: Nivel 2, bandera roja + humano en el bucle
1. **E2:** seleccionar **Rosa Quispe** y pulsar el chip **"Red flag post-op"** (fiebre 38.7 °C, herida con pus).
2. **E1:** "La IA **no diagnostica**. Detecta la bandera roja, responde con empatía y escala." → aparece la tarjeta **CRÍTICA** en la cola HITL y llega la alerta al Telegram del coordinador.
3. **E2** pulsa en Telegram (o en la tarjeta) **"🚑 Derivar a urgencias"**.
4. **E1:** "La decisión del humano vuelve al hilo de Rosa, con trazabilidad en auditoría."

### 6:15 – 7:00 · Acto 4: no-show → Smart Waitlist (E2)
1. **E2:** pulsar **"Simular No-show → n8n reasigna turno desde Lista de Espera"**.
2. **E1:** "El paciente que faltó sube su riesgo de deserción; el turno liberado se ofrece al mejor candidato de la lista de espera y se registran los **soles recuperados**."

> **Plan B:** si n8n no responde, la app usa su *fallback* directo (el indicador lo muestra como "directo"). La demo sigue igual.

## Bloque 4 · 7:00 – 8:15 · Copiloto Ejecutivo, Nivel 3 (E1)

1. Ir a **Copiloto Ejecutivo**. "Esto es lo que ve la gerencia: Comas vs SJL en vivo desde Postgres."
2. Pulsar la sugerencia **"¿Qué sede tiene peor deserción entre la sesión 3 y 6 y qué hago esta semana para reducirla?"**
3. Leer el hallazgo: **SJL 20 % vs Comas 13.1 %**, 26 pacientes en riesgo alto, recomendación operativa.
4. "El copiloto solo puede hacer consultas de lectura y no ve columnas personales."

## Bloque 5 · 8:15 – 9:30 · Evidencia: Laboratorio de Evaluación (E2)

1. Ir a **Laboratorio Eval & ROI** y pulsar **"Run Evaluation Suite"** (corre 16 casos reales en ≈20–30 s, 4 en paralelo).
2. Mientras corre: "16 casos: admisión, saturación, SOAT por imagen, 4 banderas rojas, pedido de receta, *prompt injection*, orden borrosa y discrepancia EPS."
3. Resultado de referencia: **16/16, 100 % de precisión de herramientas, 100 % de *recall* de banderas rojas, 100 % de guardrails, ~3.7 s de latencia.**
4. "La primera versión sacó 13 de 16. Medimos, corregimos y volvimos a medir: así se construye IA en salud."
5. Mostrar en 10 s la **calculadora ROI**.

## Bloque 6 · 9:30 – 10:30 · Gobernanza y Ley 29733 (E1)

1. Ir a **Gobernanza**. "Consentimiento registrado con evidencia, auditoría **inmutable** a nivel de base de datos, DNI y teléfonos enmascarados."
2. "La matriz G1–G8 muestra cada guardrail y la traza que lo demuestra."

## Bloque 7 · 10:30 – 11:00 · Cierre (E1 y E2)

**E2:** "Siguiente paso: un piloto de 4 semanas en SJL, donde más pacientes se pierden."
**E1:** "**La IA agenda, el humano decide, la ley protege.** Gracias."

---

### Checklist de contingencias
| Falla | Acción inmediata |
|---|---|
| n8n Disconnected | Seguir: la app usa el *fallback* directo (mismo cerebro y misma base de datos). |
| Telegram lento | Hacer el Acto 2 desde el Simulador web (galería de órdenes + micrófono). |
| La respuesta de IA tarda más de 10 s | E1 explica el panel de trazas mientras llega. |
| Datos alterados por ensayos | Pulsar **Restaurar Escenario Demoday**. |
