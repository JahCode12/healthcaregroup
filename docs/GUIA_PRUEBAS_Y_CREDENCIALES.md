# Guía de pruebas, configuración y credenciales

> **Los secretos NO están en este repositorio.** Viven en `.env.local` (local, ignorado por git) y en las variables de entorno del proyecto en Vercel.

## 1. URLs y componentes

| Componente | Valor |
|---|---|
| App en producción | https://healthcaregroup.vercel.app |
| Repositorio | https://github.com/JahCode12/healthcaregroup |
| Bot de Telegram | @Healtcaregroup_bot |
| Base de datos | Neon Postgres (pgvector), proyecto compartido por la app y n8n |
| Health check | `GET /api/health` → estado de Neon, OpenAI, n8n y Telegram |

## 2. Variables de entorno (Vercel y `.env.local`)

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Cadena de conexión de Neon (pooler, `sslmode=require`) |
| `OPENAI_API_KEY` | gpt-4o, gpt-4o-mini, whisper-1, text-embedding-3-small |
| `TELEGRAM_BOT_TOKEN` | Descarga de audios/fotos y envío de mensajes de *fallback* |
| `HCG_SHARED_SECRET` | Cabecera `x-hcg-secret` entre n8n y Vercel (sin ella: 401) |
| `HCG_COORDINATOR_PIN` | PIN para registrar el chat del coordinador HITL |
| `N8N_WEBHOOK_BASE_URL` | Base de los webhooks de producción de n8n, p. ej. `https://TU-N8N/webhook` |
| `APP_BASE_URL` | `https://healthcaregroup.vercel.app` |
| `HCG_ADMIN_USER` / `HCG_ADMIN_PASSWORD` | Usuario y contraseña de la pantalla de acceso (toda la app y sus APIs quedan protegidas) |
| `HCG_SESSION_SECRET` | Firma de la cookie de sesión (12 h, HttpOnly) |

> **Acceso a la app:** toda página y API exige iniciar sesión. Las llamadas de n8n/Telegram entran con la cabecera `x-hcg-secret` y no necesitan sesión; las órdenes de ejemplo en `/sample-orders/` son públicas (ficticias). Cada intento de acceso queda en `audit_logs` (`login_exitoso` / `login_fallido`).

## 3. Puesta en marcha de n8n (una sola vez)

1. En n8n: **Credentials → New → Telegram API** y pega el token del bot. Nómbrala `Telegram account`.
2. **Workflows → Import from File** con los 3 archivos de `n8n/` (se generan localmente con `node n8n/build-workflows.mjs <APP_URL> <HCG_SHARED_SECRET>`; no se suben a git porque llevan el secreto):
   - `workflow-1-agente-omnicanal.json` → **HCG - Agente Omnicanal Telegram & Web Webhook**
   - `workflow-2-antidesercion-smart-waitlist.json` → **HCG - Motor Anti-Deserción & Smart Waitlist**
   - `workflow-3-hitl-notificacion-callback.json` → **HCG - Notificación y Callback Human-in-the-Loop**
3. En cada nodo de Telegram (los que muestran ⚠️) selecciona la credencial `Telegram account`.
4. **Activa** los 3 workflows (interruptor *Active*). El Telegram Trigger registra el webhook del bot automáticamente.
5. En Vercel, crea `N8N_WEBHOOK_BASE_URL = https://TU-N8N/webhook` (sin barra final) y redespliega.
6. Verifica en la app que el indicador diga **"n8n Connected"** (llama a `GET {N8N}/hcg-health`).

> **Importante:** un bot de Telegram admite **un solo webhook**. No actives otros workflows con Telegram Trigger del mismo bot.

### Contratos de los webhooks

| Webhook n8n | Quién lo llama | Qué hace |
|---|---|---|
| `POST hcg-agent-web` | App (Simulador con "Enrutar vía n8n") | Reenvía a `/api/agent/process` y devuelve la respuesta |
| `GET hcg-health` | App (indicador de estado) | `{status:"ok"}` |
| `POST hcg-waitlist-event` | Botón "Simular No-show" | `/api/waitlist/process` → oferta por Telegram si el candidato tiene chat |
| `POST hcg-hitl-alert` | App al crear un escalamiento N2 | Mensaje al coordinador con botones |
| `POST hcg-hitl-resolution` | App al resolver un escalamiento | Mensaje final aprobado al paciente |

## 4. Registrar al coordinador HITL

1. Desde el Telegram del coordinador, escribe al bot: `/coordinador <PIN>` (el valor de `HCG_COORDINATOR_PIN`).
2. El bot confirma; en la app el indicador **Coordinador HITL** se pone en verde.
3. `/id` muestra el chat id; `/start` reinicia la conversación del paciente.

## 5. Personas del escenario (datos sintéticos)

| Paciente | Sede / especialidad | Para qué sirve en la demo |
|---|---|---|
| **Miguel** (PAC-MIGUEL) | Comas · trauma · L-M-V 18:00 | Inasistencias forzadas → riesgo de deserción, no-show |
| **Rosa Quispe Mamani** (PAC-ROSA) | SJL · neuro · L-M-V 09:00 · 67 años | Bandera roja y accesibilidad por voz |
| **Juan Pablo Coori Huaranga** (PAC-JUANP) | Comas · SOAT · L-M-V 19:00 | Excepción financiera pendiente (HITL) |
| **Paciente nuevo** | — | Flujo completo con consentimiento |

Órdenes de ejemplo (marcadas "DOCUMENTO FICTICIO — DEMO ACADÉMICA") en `/public/sample-orders/`: `orden-trauma.png`, `soat-accidente.png`, `orden-borrosa.png`.

## 6. Guion de pruebas E2E (verificado el 11/12/2026)

| # | Prueba | Resultado esperado | Estado |
|---|---|---|---|
| 1 | `GET /api/health` | Neon *connected*, OpenAI *configured*, Telegram *connected* | ✅ |
| 2 | Restaurar escenario | ≈0.4–0.9 s; 392 pacientes, 3,121 citas, 10 en lista de espera | ✅ |
| 3 | Chip "Cruce a SJL" + "SJL a las 6 pm, Yape" | Comas saturado → reserva 10 sesiones SJL, S/ 552 | ✅ |
| 4 | Orden SOAT por imagen | Vision extrae aseguradora y sesiones → `validate_soat_eps_order` válida → horarios | ✅ |
| 5 | Orden borrosa | Validación "observada" → escalamiento documental | ✅ |
| 6 | Chip "Red flag post-op" | Nivel 2, tarjeta CRÍTICA, sin diagnóstico | ✅ |
| 7 | Botón "Derivar a urgencias" | Mensaje del coordinador en el hilo del paciente | ✅ |
| 8 | "Simular No-show" | No-show registrado, turno reasignado desde la lista de espera, S/ recuperados | ✅ |
| 9 | Copiloto: deserción sesión 3–6 | SJL 20 % vs Comas 13.1 % con recomendación | ✅ |
| 10 | `POST /api/channels/telegram` sin `x-hcg-secret` | 401 | ✅ |
| 11 | Suite de 16 casos en producción | 16/16 (`EVAL-b7e31eee`) | ✅ |
| 12 | Workflows n8n importados y activos | "n8n Connected"; chat web y no-show enrutados vía n8n | ✅ |

## 7. Comandos útiles

```powershell
npm install
```
```powershell
npm run db:setup
```
```powershell
npm run dev
```
```powershell
node n8n/build-workflows.mjs https://healthcaregroup.vercel.app <HCG_SHARED_SECRET>
```

`db:setup` aplica el esquema, vectoriza la base de conocimiento (solo los cambios) y carga el escenario.

## 8. Seguridad después del Demoday

- Revoca el token del bot con @BotFather (`/revoke`) y genera uno nuevo: se compartió por chat.
- Rota la API key de OpenAI y la contraseña de Neon por la misma razón.
- Cambia `HCG_SHARED_SECRET` y `HCG_COORDINATOR_PIN` si el repositorio o los workflows se comparten.
