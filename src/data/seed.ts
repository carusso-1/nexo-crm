import type { CRMDatabase } from '../types/models';

/**
 * Datos ficticios de demostración.
 *
 * SOLO se cargan la primera vez que se abre la aplicación (ver services/storage.ts).
 * Correos con dominios de ejemplo (.ejemplo) y nombres/empresas inventados.
 * 12 contactos · 10 conversaciones · 8 oportunidades, todos relacionados por id.
 */
export function crearDatosDemo(): CRMDatabase {
  return {
    version: 1,
    contactos: [
      { id: 'c1', nombreCompleto: 'María Fernanda López Vega', correo: 'maria.lopez@claridaddigital.ejemplo', telefono: '55 1234 5678', empresa: 'Claridad Digital', canalOrigen: 'WhatsApp', etiquetas: ['pyme', 'marketing'], notas: 'Dueña de una agencia pequeña. Pidió una tienda en línea sencilla para vender cursos.', fechaRegistro: '2026-11-02T09:00:00' },
      { id: 'c2', nombreCompleto: 'Carlos Hernández Ruiz', correo: 'carlos.h@autopartesrh.ejemplo', telefono: '33 2345 6789', empresa: 'Autopartes RH', canalOrigen: 'Referido', etiquetas: ['mayorista'], notas: 'Lo refirió un cliente anterior. Le interesa controlar mejor su inventario.', fechaRegistro: '2026-11-05T11:30:00' },
      { id: 'c3', nombreCompleto: 'Ana Lucía Torres Méndez', correo: 'ana.torres@cafebruma.ejemplo', telefono: '222 345 6789', empresa: 'Café Bruma', canalOrigen: 'Instagram', etiquetas: ['restaurante'], notas: 'Cafetería en Puebla. Activa en redes, responde rápido por mensajes.', fechaRegistro: '2026-11-08T10:15:00' },
      { id: 'c4', nombreCompleto: 'Jorge Medina Soto', correo: 'jorge.medina@medinaservicios.ejemplo', empresa: 'Medina Servicios', canalOrigen: 'Correo electrónico', etiquetas: ['servicios', 'recurrente'], notas: 'Empresa de limpieza industrial. Factura mensual, prefiere correo.', fechaRegistro: '2026-11-10T08:45:00' },
      { id: 'c5', nombreCompleto: 'Valeria Ríos Cámara', correo: 'valeria@riosinteriores.ejemplo', telefono: '81 4567 8901', empresa: 'Ríos Interiores', canalOrigen: 'Facebook', etiquetas: ['diseño'], notas: 'Diseñadora de interiores en Monterrey. Trabaja por proyectos.', fechaRegistro: '2026-11-12T16:20:00' },
      { id: 'c6', nombreCompleto: 'Diego Fuentes Arenas', correo: 'diego.fuentes@logisticadfa.ejemplo', telefono: '33 5678 9012', empresa: 'Logística DFA', canalOrigen: 'WhatsApp', etiquetas: ['logística'], notas: 'Coordina rutas de entrega en el Bajío. Necesita seguimiento de envíos.', fechaRegistro: '2026-11-15T12:00:00' },
      { id: 'c7', nombreCompleto: 'Sofía Navarro León', correo: 'sofia.navarro@sanlucasclinic.ejemplo', telefono: '55 6789 0123', empresa: 'Clínica San Lucas', canalOrigen: 'Correo electrónico', etiquetas: ['salud'], notas: 'Administradora de la clínica. Busca equipamiento para un consultorio nuevo.', fechaRegistro: '2026-11-18T09:40:00' },
      { id: 'c8', nombreCompleto: 'Roberto Aguilar Peña', correo: 'roberto@distribuidoraaguilar.ejemplo', telefono: '222 789 0123', empresa: 'Distribuidora Aguilar', canalOrigen: 'Telegram', etiquetas: ['mayorista'], notas: 'Distribuidor de abarrotes. Usa Telegram para pedidos rápidos.', fechaRegistro: '2026-11-21T14:10:00' },
      { id: 'c9', nombreCompleto: 'Fernanda Ortiz Gil', correo: 'fernanda@ortizropa.ejemplo', telefono: '55 8901 2345', empresa: 'Ortiz Ropa', canalOrigen: 'Instagram', etiquetas: ['retail'], notas: 'Tienda de ropa en línea. Pregunta seguido por tallas y envíos.', fechaRegistro: '2026-11-25T17:30:00' },
      { id: 'c10', nombreCompleto: 'Miguel Ángel Castro Bravo', correo: 'miguel.castro@castromuebles.ejemplo', empresa: 'Castro Muebles', canalOrigen: 'Sitio web', etiquetas: ['muebles'], notas: 'Llegó desde el formulario de la página. Aún sin conversación registrada.', fechaRegistro: '2026-11-28T10:05:00' },
      { id: 'c11', nombreCompleto: 'Laura Jiménez Vera', correo: 'laura.jimenez@jimenezasesores.ejemplo', telefono: '81 9012 3456', empresa: 'Jiménez Asesores', canalOrigen: 'Facebook', etiquetas: ['asesoría'], notas: 'Despacho contable. Pidió renovar su paquete de asesoría anual.', fechaRegistro: '2026-12-01T11:50:00' },
      { id: 'c12', nombreCompleto: 'Andrés Salazar Mora', correo: 'andres.salazar@salazartours.ejemplo', telefono: '998 123 4567', empresa: 'Salazar Tours', canalOrigen: 'WhatsApp', etiquetas: ['turismo'], notas: 'Opera tours familiares en Cancún. Planea la temporada 2027.', fechaRegistro: '2026-12-03T09:25:00' },
    ],
    conversaciones: [
      {
        id: 'cv1', contactoId: 'c1', canal: 'WhatsApp', prioridad: 'alta', estado: 'abierta',
        etiquetas: ['cotización', 'tienda en línea'], fechaUltimoMensaje: '2026-12-20T09:15:00',
        mensajes: [
          { id: 'm1-1', remitente: 'contacto', texto: 'Hola, buen día. Me interesa una tienda en línea sencilla para vender mis cursos. ¿Me pueden cotizar?', fechaHora: '2026-12-19T10:02:00' },
          { id: 'm1-2', remitente: 'agente', texto: 'Hola, María Fernanda. Claro que sí, le enviamos una propuesta esta semana. ¿Prefiere pago único o mensual?', fechaHora: '2026-12-19T10:20:00' },
          { id: 'm1-3', remitente: 'contacto', texto: 'Prefiero pago único. ¿Podemos hablar mañana a las 11:00?', fechaHora: '2026-12-20T09:15:00' },
        ],
      },
      {
        id: 'cv2', contactoId: 'c2', canal: 'WhatsApp', prioridad: 'media', estado: 'pendiente',
        etiquetas: ['inventario'], fechaUltimoMensaje: '2026-12-19T18:40:00',
        mensajes: [
          { id: 'm2-1', remitente: 'contacto', texto: 'Buenas tardes, quiero saber si pueden ayudarme a llevar el inventario de refacciones por código.', fechaHora: '2026-12-19T17:05:00' },
          { id: 'm2-2', remitente: 'agente', texto: 'Sí, Carlos. Le compartimos ejemplos y costos hoy mismo. Queda pendiente de confirmar su correo.', fechaHora: '2026-12-19T18:40:00' },
        ],
      },
      {
        id: 'cv3', contactoId: 'c3', canal: 'Instagram', prioridad: 'media', estado: 'abierta',
        etiquetas: ['redes sociales'], fechaUltimoMensaje: '2026-12-20T08:05:00',
        mensajes: [
          { id: 'm3-1', remitente: 'contacto', texto: '¡Hola! ¿Abren hoy domingo? Queremos reservar para 6 personas.', fechaHora: '2026-12-20T07:48:00' },
          { id: 'm3-2', remitente: 'agente', texto: 'Hola, Ana Lucía. Sí abrimos de 8:00 a 14:00. Le apartamos mesa, ¿a qué hora llegan?', fechaHora: '2026-12-20T08:05:00' },
        ],
      },
      {
        id: 'cv4', contactoId: 'c4', canal: 'Correo electrónico', prioridad: 'baja', estado: 'pendiente',
        etiquetas: ['facturación'], fechaUltimoMensaje: '2026-12-18T13:30:00',
        mensajes: [
          { id: 'm4-1', remitente: 'contacto', texto: 'Favor de reenviar la factura de noviembre en PDF por este medio.', fechaHora: '2026-12-18T12:10:00' },
          { id: 'm4-2', remitente: 'agente', texto: 'Con gusto, Jorge. Se la reenviamos antes de las 17:00 de hoy.', fechaHora: '2026-12-18T13:30:00' },
        ],
      },
      {
        id: 'cv5', contactoId: 'c5', canal: 'Facebook', prioridad: 'media', estado: 'resuelta',
        etiquetas: ['proyecto terminado'], fechaUltimoMensaje: '2026-12-17T16:45:00',
        mensajes: [
          { id: 'm5-1', remitente: 'contacto', texto: 'El comedor quedó hermoso, muchas gracias. ¿Cuándo instalamos la iluminación?', fechaHora: '2026-12-16T11:00:00' },
          { id: 'm5-2', remitente: 'agente', texto: 'Qué bueno, Valeria. La iluminación se instala el viernes a las 10:00. Quedamos atentos.', fechaHora: '2026-12-16T11:35:00' },
          { id: 'm5-3', remitente: 'contacto', texto: 'Perfecto, confirmado. Gracias por el seguimiento.', fechaHora: '2026-12-17T16:45:00' },
        ],
      },
      {
        id: 'cv6', contactoId: 'c6', canal: 'WhatsApp', prioridad: 'alta', estado: 'abierta',
        etiquetas: ['ruta', 'cotización'], fechaUltimoMensaje: '2026-12-20T10:30:00',
        mensajes: [
          { id: 'm6-1', remitente: 'contacto', texto: 'Necesitamos cotización urgente para una ruta nueva Querétaro–León, salida entre semana.', fechaHora: '2026-12-20T09:50:00' },
          { id: 'm6-2', remitente: 'agente', texto: 'Entendido, Diego. En dos horas le enviamos la cotización con horarios.', fechaHora: '2026-12-20T10:30:00' },
        ],
      },
      {
        id: 'cv7', contactoId: 'c8', canal: 'Telegram', prioridad: 'media', estado: 'pendiente',
        etiquetas: ['pedido'], fechaUltimoMensaje: '2026-12-19T15:20:00',
        mensajes: [
          { id: 'm7-1', remitente: 'contacto', texto: 'Quiero confirmar el pedido de esta semana: 20 cajas mixtas para entrega el jueves.', fechaHora: '2026-12-19T14:55:00' },
          { id: 'm7-2', remitente: 'agente', texto: 'Roberto, pedido anotado. Le confirmamos existencias mañana a primera hora.', fechaHora: '2026-12-19T15:20:00' },
        ],
      },
      {
        id: 'cv8', contactoId: 'c9', canal: 'Instagram', prioridad: 'baja', estado: 'abierta',
        etiquetas: ['producto'], fechaUltimoMensaje: '2026-12-20T07:30:00',
        mensajes: [
          { id: 'm8-1', remitente: 'contacto', texto: 'Hola, ¿tienen la chamarra café en talla mediana? La vi en sus historias.', fechaHora: '2026-12-20T07:30:00' },
        ],
      },
      {
        id: 'cv9', contactoId: 'c11', canal: 'Correo electrónico', prioridad: 'baja', estado: 'resuelta',
        etiquetas: ['renovación'], fechaUltimoMensaje: '2026-12-16T12:15:00',
        mensajes: [
          { id: 'm9-1', remitente: 'contacto', texto: 'Confirmo la renovación del paquete anual. Quedo atenta a la nueva factura.', fechaHora: '2026-12-15T10:00:00' },
          { id: 'm9-2', remitente: 'agente', texto: 'Gracias, Laura. Factura enviada y renovación registrada. ¡Seguimos en contacto!', fechaHora: '2026-12-16T12:15:00' },
        ],
      },
      {
        id: 'cv10', contactoId: 'c12', canal: 'WhatsApp', prioridad: 'alta', estado: 'pendiente',
        etiquetas: ['temporada 2027'], fechaUltimoMensaje: '2026-12-19T20:10:00',
        mensajes: [
          { id: 'm10-1', remitente: 'contacto', texto: 'Buenas noches. Para un grupo familiar de 12 personas en enero, ¿qué precio por persona?', fechaHora: '2026-12-19T19:40:00' },
          { id: 'm10-2', remitente: 'agente', texto: 'Hola, Andrés. Para 12 personas aplica tarifa de grupo. Se la enviamos mañana con detalle.', fechaHora: '2026-12-19T20:10:00' },
        ],
      },
    ],
    oportunidades: [
      { id: 'o1', nombre: 'Desarrollo de tienda en línea', contactoId: 'c1', valorEstimado: 65000, etapa: 'negociacion', notas: 'Propuesta enviada. Esperando respuesta sobre pago único.', fechaCreacion: '2026-12-05T10:00:00' },
      { id: 'o2', nombre: 'Control de inventario por código', contactoId: 'c2', valorEstimado: 48000, etapa: 'contactado', notas: 'Primera llamada realizada. Pendiente demo.', fechaCreacion: '2026-12-08T11:00:00' },
      { id: 'o3', nombre: 'Campaña de Instagram navideña', contactoId: 'c3', valorEstimado: 18000, etapa: 'nuevo', notas: 'Recién registrada desde Instagram.', fechaCreacion: '2026-12-18T09:00:00' },
      { id: 'o4', nombre: 'Servicios de limpieza anual', contactoId: 'c4', valorEstimado: 96000, etapa: 'ganado', notas: 'Contrato anual firmado en noviembre.', fechaCreacion: '2026-11-20T09:00:00' },
      { id: 'o5', nombre: 'Paquete de interiores para oficina', contactoId: 'c5', valorEstimado: 120000, etapa: 'negociacion', notas: 'Cotización entregada, en revisión con su socio.', fechaCreacion: '2026-12-01T12:00:00' },
      { id: 'o6', nombre: 'Sistema de seguimiento de envíos', contactoId: 'c6', valorEstimado: 85000, etapa: 'contactado', notas: 'Interesado tras la llamada de descubrimiento.', fechaCreacion: '2026-12-10T10:30:00' },
      { id: 'o7', nombre: 'Equipamiento de consultorio nuevo', contactoId: 'c7', valorEstimado: 210000, etapa: 'nuevo', notas: 'Prospecto nuevo referido por correo.', fechaCreacion: '2026-12-19T08:00:00' },
      { id: 'o8', nombre: 'Temporada de tours 2027', contactoId: 'c12', valorEstimado: 54000, etapa: 'perdido', notas: 'El cliente decidió posponer la temporada.', fechaCreacion: '2026-12-02T15:00:00' },
    ],
  };
}
