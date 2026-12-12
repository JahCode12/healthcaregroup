/**
 * Base de conocimiento institucional de Healthcare Group (contenido de demostración).
 * Se vectoriza con text-embedding-3-small y se guarda en knowledge_base_chunks.
 */
export interface KbDoc {
  doc_id: string;
  title: string;
  category: string;
  content: string;
}

export const KB_DOCS: KbDoc[] = [
  {
    doc_id: "SEDES-01",
    title: "Sedes y rutas de acceso",
    category: "sedes",
    content:
      "Healthcare Group opera 2 sedes. Sede Lima Norte — Comas: Av. Túpac Amaru cruce con Av. Universitaria, a 2 cuadras del paradero Belaúnde del Metropolitano (Corredor Norte). Sede Lima Este — San Juan de Lurigancho (SJL): Av. Próceres de la Independencia, a 3 minutos a pie de la estación Los Jardines de la Línea 1 del Metro. Ambas sedes se conectan por la vía Pasamayito (aprox. 25-35 min en auto/colectivo fuera de hora punta). Horario de atención: lunes a viernes 7:00 a 21:00 y sábados 7:00 a 14:00. Ambas sedes cuentan con rampa de acceso, ascensor y estacionamiento para personas con discapacidad.",
  },
  {
    doc_id: "ESP-01",
    title: "Especialidad: Fisioterapia Traumatológica",
    category: "especialidades",
    content:
      "Fisioterapia Traumatológica atiende lesiones de columna (lumbalgia, cervicalgia, hernia discal), articulaciones (hombro doloroso, rodilla, tobillo), rehabilitación post-operatoria (prótesis de rodilla/cadera, ligamento cruzado, manguito rotador) y post-fractura. Se usa el Gimnasio Terapéutico y el Box de Agentes Físicos (magnetoterapia, ultrasonido, TENS, compresas). Frecuencia típica: 3 sesiones por semana (Lunes-Miércoles-Viernes o Martes-Jueves-Sábado). Cada sesión dura 45 a 60 minutos.",
  },
  {
    doc_id: "ESP-02",
    title: "Especialidad: Rehabilitación Neurológica y Adulto Mayor",
    category: "especialidades",
    content:
      "Rehabilitación Neurológica atiende secuelas de ACV (derrame/infarto cerebral), parálisis facial periférica, enfermedad de Parkinson, neuropatías y programas de prevención de caídas para adultos mayores. Se realiza en el Box Neuro (paralelas, plataforma de equilibrio, espejo terapéutico, electroestimulación funcional). La demanda en SJL es alta en horario de mañana. Se recomienda que el paciente acuda con un acompañante. Los pacientes con dificultad para escribir pueden enviar notas de voz al asistente.",
  },
  {
    doc_id: "ESP-03",
    title: "Especialidad: Terapia Pediátrica",
    category: "especialidades",
    content:
      "Terapia Pediátrica incluye estimulación temprana (0 a 3 años), terapia de lenguaje, terapia ocupacional e integración sensorial, y fisioterapia pediátrica (pie plano, tortícolis congénita, retraso motor). Se realiza en el Box Pediátrico. El niño debe acudir siempre con su padre, madre o apoderado, quien firma el consentimiento. Horario pediátrico preferente: tardes de 15:00 a 19:00 y sábados por la mañana.",
  },
  {
    doc_id: "PRECIOS-01",
    title: "Tarifario particular 2026 (Soles)",
    category: "precios",
    content:
      "Tarifas para pacientes particulares en Soles (S/). Evaluación fisioterapéutica inicial: S/ 60. Sesión individual Traumatología: S/ 60; Neurología: S/ 70; Pediatría: S/ 65. Paquete de 5 sesiones: precio sin descuento. Paquete de 10 sesiones: 8% de descuento (Traumatología S/ 552, Neurología S/ 644, Pediatría S/ 598). Paquete de 15 sesiones: 13% de descuento (Traumatología S/ 783, Neurología S/ 914, Pediatría S/ 848). Medios de pago: Yape, Plin, tarjeta de débito/crédito (Visa, Mastercard) y efectivo en caja. El paquete se puede pagar en 2 cuotas (50% al inicio y 50% en la sesión 5).",
  },
  {
    doc_id: "SOAT-01",
    title: "Cobertura SOAT por accidente de tránsito",
    category: "coberturas",
    content:
      "El SOAT cubre la rehabilitación de víctimas de accidentes de tránsito sin costo para el paciente hasta el tope de gastos médicos de la póliza (hasta 5 UIT por persona). Requisitos para atender por SOAT: (1) número de póliza SOAT y aseguradora, (2) denuncia policial o constancia de atención de emergencia, (3) orden médica con diagnóstico, número de sesiones prescritas, firma y sello del médico tratante con número de CMP. Si falta algún requisito o el nombre del paciente no coincide entre documentos, el caso pasa a validación humana del área de Admisión/Seguros. Tarifa SOAT facturada a la aseguradora: S/ 85 por sesión.",
  },
  {
    doc_id: "EPS-01",
    title: "Cobertura EPS y carta de garantía",
    category: "coberturas",
    content:
      "Healthcare Group tiene convenio con las EPS Rímac, Pacífico, Mapfre y Sanitas. El paciente asegurado debe presentar la carta de garantía emitida por su EPS que indique el número de sesiones autorizadas, vigencia y el copago (generalmente 10% a 20%). La tarifa EPS por sesión es S/ 75. Si la carta de garantía autoriza menos sesiones que la orden médica, las sesiones adicionales pueden pagarse como particular o solicitar ampliación a la EPS. Discrepancias de cobertura se revisan con un coordinador humano.",
  },
  {
    doc_id: "CONTRA-01",
    title: "Contraindicaciones de agentes físicos",
    category: "clinico",
    content:
      "Contraindicaciones generales informativas (la decisión final la toma el fisioterapeuta en la evaluación): Magnetoterapia está contraindicada en portadores de marcapasos o desfibrilador implantado, embarazo, tumores activos y hemorragias. Ultrasonido terapéutico no se aplica sobre útero gestante, ojos, zonas con tumores ni placas de crecimiento en niños. Electroterapia (TENS/EMS) se evita en zona cardíaca en pacientes con marcapasos, piel lesionada y epilepsia no controlada. El paciente debe informar en la evaluación si tiene alguno de estos antecedentes.",
  },
  {
    doc_id: "REPRO-01",
    title: "Política de reprogramación, cancelación e inasistencia",
    category: "politicas",
    content:
      "Las sesiones se pueden reprogramar sin costo avisando con al menos 6 horas de anticipación por el asistente virtual, Telegram o teléfono. La inasistencia sin aviso (no-show) se registra y libera el box para la Lista de Espera Dinámica. Tres inasistencias consecutivas sin aviso suspenden temporalmente el paquete hasta contactar a un coordinador. Las sesiones de paquetes particulares tienen vigencia de 60 días desde la primera sesión. Las excepciones comerciales (extender vigencia, descuentos adicionales, devolución) requieren aprobación de un coordinador humano.",
  },
  {
    doc_id: "ADH-01",
    title: "Adherencia terapéutica y riesgo de abandono",
    category: "clinico",
    content:
      "Es común que el paciente sienta mejoría parcial entre la sesión 3 y 4 y abandone el tratamiento. Abandonar antes de completar el paquete prescrito aumenta el riesgo de recaída y cronificación del dolor. Healthcare Group realiza seguimiento post-sesión con la escala EVA de dolor (0 = sin dolor, 10 = el peor dolor imaginable) y preguntas de adherencia a ejercicios en casa. Si el dolor EVA es 8 o más, o aparece un síntoma nuevo, un fisioterapeuta humano contacta al paciente de manera prioritaria.",
  },
  {
    doc_id: "RED-01",
    title: "Protocolo de banderas rojas (Red Flags)",
    category: "clinico",
    content:
      "Banderas rojas que requieren revisión humana inmediata y, si corresponde, derivación a emergencia médica: dolor agudo súbito con EVA 8 o más; fiebre, enrojecimiento, calor, secreción o mal olor en herida post-operatoria (posible infección); pérdida brusca de fuerza o de sensibilidad, adormecimiento de un lado del cuerpo, dificultad para hablar o desviación de la boca (posible ACV); mareos severos, desmayo o dolor de pecho; pérdida de control de esfínteres con dolor lumbar; traumatismo agudo reciente (caída, accidente) sin evaluación médica previa. Ante signos de ACV o dolor de pecho, llamar al SAMU 106 o acudir a la emergencia más cercana.",
  },
  {
    doc_id: "LEY-01",
    title: "Protección de datos personales — Ley N.° 29733",
    category: "legal",
    content:
      "Healthcare Group trata los datos personales conforme a la Ley N.° 29733 de Protección de Datos Personales y su Reglamento (D.S. 016-2024-JUS). Los datos de salud son datos sensibles y solo se procesan con consentimiento previo, informado, expreso e inequívoco del titular. Finalidades: admisión, agendamiento, validación de coberturas SOAT/EPS, seguimiento terapéutico y mejora del servicio. El titular puede ejercer sus derechos ARCO (acceso, rectificación, cancelación y oposición) escribiendo a protecciondedatos@healthcaregroup.pe. Los audios e imágenes de órdenes médicas se procesan con proveedores de IA bajo acuerdos de confidencialidad y no se usan para entrenar modelos.",
  },
  {
    doc_id: "IA-01",
    title: "Transparencia del asistente de IA",
    category: "legal",
    content:
      "HCG CareOrchestrator AI es el asistente de inteligencia artificial de Healthcare Group. No es un profesional de la salud, no realiza diagnósticos, no prescribe medicamentos ni reemplaza la evaluación del fisioterapeuta o del médico. Puede orientar sobre servicios, precios, coberturas, requisitos, agendar paquetes de sesiones y escalar casos a personal humano. Toda decisión clínica o excepción la toma un profesional humano. El paciente puede pedir hablar con una persona en cualquier momento.",
  },
  {
    doc_id: "EVAL-01",
    title: "Qué esperar de la primera evaluación",
    category: "operaciones",
    content:
      "La evaluación inicial dura 45 minutos: anamnesis, revisión de la orden médica y exámenes (radiografías, resonancia), pruebas de movilidad y fuerza, y definición del plan de tratamiento y número de sesiones. Traer ropa cómoda (short o buzo), DNI, orden médica y exámenes de imagen. Llegar 10 minutos antes. Si el paciente ya tiene orden médica con sesiones prescritas, la evaluación se realiza en la primera sesión del paquete.",
  },
  {
    doc_id: "OPS-01",
    title: "Boxes y equipamiento por sede",
    category: "operaciones",
    content:
      "Sede Comas: 2 gimnasios terapéuticos (capacidad 3 pacientes por hora cada uno), 1 box de agentes físicos con 2 camillas, 1 box neuro (2 pacientes por hora) y 1 box pediátrico. Sede SJL: 1 gimnasio terapéutico (3 por hora), 1 box de agentes físicos con 2 camillas, 2 boxes neuro (2 y 1 pacientes por hora) y 2 boxes pediátricos. El horario de 18:00 a 20:00 es el de mayor demanda en ambas sedes por pacientes que trabajan.",
  },
  {
    doc_id: "ACC-01",
    title: "Accesibilidad e inclusión",
    category: "operaciones",
    content:
      "Para pacientes adultos mayores, con parálisis, lesión de mano u hombro, o baja alfabetización digital, el asistente acepta notas de voz por Telegram y por el simulador web, que se transcriben automáticamente. También se puede pedir que un familiar o apoderado gestione la cita. Las sedes priorizan horarios de mañana para adultos mayores y facilitan silla de ruedas en recepción.",
  },
  {
    doc_id: "CONV-01",
    title: "Convenios empresariales y municipales",
    category: "coberturas",
    content:
      "Healthcare Group mantiene convenios con empresas de transporte y municipalidades distritales de Comas y SJL con tarifa preferencial de S/ 55 por sesión para trabajadores afiliados, presentando carnet o constancia de trabajo vigente.",
  },
];
