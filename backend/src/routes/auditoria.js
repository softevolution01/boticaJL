// Consulta de auditoría (solo administradora)
import { many } from '../db.js'
import { SOLO_ADMIN } from '../auth.js'
import { rango } from '../util.js'

export const ACCIONES = {
  LOGIN: 'Ingresó al sistema', LOGOUT: 'Salió del sistema', LOGIN_FALLIDO: 'Intento de ingreso fallido', USUARIO_BLOQUEADO: 'Usuario bloqueado',
  CAMBIO_CLAVE: 'Cambió su contraseña',
  VENTA: 'Venta', VENTA_CON_DESCUENTO: 'Venta con descuento', ANULAR_VENTA: 'Anuló una venta',
  CAJA_ABRIR: 'Abrió caja', CAJA_EGRESO: 'Egreso de caja', CAJA_CERRAR: 'Cerró caja',
  COMPRA_INGRESO: 'Ingreso de mercadería', AJUSTE_CONTEO: 'Ajuste por conteo', MERMA: 'Baja de producto',
  TRASLADO_ENVIAR: 'Envió traslado', TRASLADO_RECIBIR: 'Recibió traslado', TRASLADO_RECIBIR_DIFERENCIA: 'Recibió traslado con faltante',
  TRASLADO_RECHAZAR: 'Rechazó traslado', TRASLADO_ANULAR: 'Anuló traslado',
  PRODUCTO_CREAR: 'Creó producto', PRODUCTO_EDITAR: 'Editó producto', CAMBIO_PRECIO: 'Cambió precio',
  GASTO_REGISTRAR: 'Registró gasto', GASTO_ANULAR: 'Anuló gasto',
  COMPROBANTE_EMITIR: 'Emitió comprobante', COMPROBANTE_ENVIAR: 'Envió comprobante a SUNAT',
  CONFIGURACION_CAMBIAR: 'Cambió configuración', LICENCIA_CAMBIAR: 'Cambió licencia',
  USUARIO_CREAR: 'Creó usuario', USUARIO_EDITAR: 'Editó usuario', USUARIO_RESET_CLAVE: 'Restableció contraseña',
  SEDE_CREAR: 'Creó sede', SEDE_EDITAR: 'Editó sede', PROVEEDOR_CREAR: 'Registró proveedor',
}

/** Acciones que la dueña debería revisar */
export const SENSIBLES = ['ANULAR_VENTA', 'VENTA_CON_DESCUENTO', 'AJUSTE_CONTEO', 'MERMA', 'TRASLADO_RECIBIR_DIFERENCIA', 'TRASLADO_RECHAZAR',
  'TRASLADO_ANULAR', 'CAMBIO_PRECIO', 'USUARIO_BLOQUEADO', 'LOGIN_FALLIDO', 'GASTO_ANULAR', 'CAJA_CERRAR']

export default async function auditoriaRoutes(app) {
  app.get('/auditoria', { onRequest: SOLO_ADMIN }, async (req) => {
    const { desde, hasta } = rango(req.query)
    const accion = req.query.accion && ACCIONES[req.query.accion] ? req.query.accion : null
    const usuario = req.query.usuario ? Number(req.query.usuario) : null
    const sensibles = req.query.sensibles === '1'
    const pagina = Math.max(1, Number(req.query.pagina) || 1)
    const filas = await many(
      `SELECT a.id, a.fecha, a.usuario_id, a.usuario_nombre, a.rol, a.accion, a.entidad, a.entidad_id, a.detalle, a.ip, b.nombre AS botica
         FROM auditoria a LEFT JOIN boticas b ON b.id = a.botica_id
        WHERE a.fecha::date BETWEEN $1 AND $2
          AND ($3::text IS NULL OR a.accion = $3)
          AND ($4::int IS NULL OR a.usuario_id = $4)
          AND (NOT $5 OR a.accion = ANY($6))
          AND a.rol IS DISTINCT FROM 'soporte'
        ORDER BY a.fecha DESC, a.id DESC LIMIT 101 OFFSET $7`,
      [desde, hasta, accion, usuario, sensibles, SENSIBLES, (pagina - 1) * 100],
    )
    return {
      pagina,
      hayMas: filas.length > 100,
      acciones: ACCIONES,
      registros: filas.slice(0, 100).map((a) => ({
        id: a.id, fecha: a.fecha, usuarioId: a.usuario_id, usuario: a.usuario_nombre ?? '—', rol: a.rol, accion: a.accion,
        accionTexto: ACCIONES[a.accion] ?? a.accion, sensible: SENSIBLES.includes(a.accion),
        entidad: a.entidad, entidadId: a.entidad_id, detalle: a.detalle, ip: a.ip, botica: a.botica,
      })),
    }
  })
}
